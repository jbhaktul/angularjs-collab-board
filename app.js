const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const fsPromises = fs.promises;
const path = require('path');
const mongoose = require('mongoose');
const app = express();
const http = require('http').Server(app);
const io = require('socket.io')(http, {
    perMessageDeflate: {
        threshold: 1024
    }
});

// Configuration
const port = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;
const DB_PATH = path.join(__dirname, 'notes.json');
const parsedMaxNotes = parseInt(process.env.MAX_NOTES, 10);
const MAX_NOTES = Number.isNaN(parsedMaxNotes) ? 1000 : parsedMaxNotes; // 0 = unlimited
const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 10000;
const SAVE_DEBOUNCE_MS = 500;

app.use(express.static(path.join(__dirname, 'public'), {
    maxAge: process.env.NODE_ENV === 'production' ? '1d' : 0
}));

// --- INPUT SANITIZATION ---
const sanitizeId = (val) => {
    if (val === undefined || val === null) return null;
    const str = String(val).trim();
    return str.length > 0 && str.length <= 64 ? str : null;
};

const sanitizeText = (val, maxLen) => {
    if (typeof val !== 'string') return '';
    return val.length > maxLen ? val.slice(0, maxLen) : val;
};

const sanitizeCoord = (val, fallback) => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    return Math.round(val * 100) / 100;
};

const sanitizeNote = (data) => ({
    id: sanitizeId(data && data.id) || crypto.randomUUID(),
    title: sanitizeText(data && data.title, MAX_TITLE_LENGTH),
    body: sanitizeText(data && data.body, MAX_BODY_LENGTH),
    x: sanitizeCoord(data && data.x, 10),
    y: sanitizeCoord(data && data.y, 60)
});

// --- MONGODB SETUP ---
let Note;
let isMongo = false;

if (MONGO_URI) {
    mongoose.connect(MONGO_URI)
        .then(() => {
            console.log('Connected to MongoDB');
            isMongo = true;
        })
        .catch((err) => console.error('MongoDB connection error:', err));

    const noteSchema = new mongoose.Schema({
        id: { type: String, required: true, unique: true, index: true },
        title: { type: String, default: '' },
        body: { type: String, default: '' },
        x: { type: Number, default: 10 },
        y: { type: Number, default: 60 }
    });
    Note = mongoose.model('Note', noteSchema);
}

// --- IN-MEMORY MAP + DEBOUNCED ASYNC JSON FALLBACK ---
const localNotesMap = new Map();
if (!MONGO_URI && fs.existsSync(DB_PATH)) {
    try {
        const rawNotes = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
        if (Array.isArray(rawNotes)) {
            for (const item of rawNotes) {
                const clean = sanitizeNote(item);
                localNotesMap.set(clean.id, clean);
            }
        }
    } catch (err) {
        console.error('Error loading notes.json:', err);
    }
}

let saveTimer = null;
let isDirty = false;
let isWriting = false;

const flushLocalNotes = async () => {
    if (isMongo || !isDirty || isWriting) return;
    isWriting = true;
    isDirty = false;

    const tmpPath = `${DB_PATH}.tmp`;
    try {
        const payload = JSON.stringify(Array.from(localNotesMap.values()));
        await fsPromises.writeFile(tmpPath, payload, 'utf8');
        await fsPromises.rename(tmpPath, DB_PATH);
    } catch (err) {
        console.error('Error saving notes.json:', err);
        isDirty = true;
    } finally {
        isWriting = false;
        if (isDirty) {
            scheduleSave();
        }
    }
};

const scheduleSave = () => {
    if (isMongo) return;
    isDirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
        saveTimer = null;
        flushLocalNotes();
    }, SAVE_DEBOUNCE_MS);
};

// Flush any pending in-memory changes synchronously on shutdown
const handleShutdown = () => {
    if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
    }
    if (!isMongo && isDirty) {
        try {
            const payload = JSON.stringify(Array.from(localNotesMap.values()));
            fs.writeFileSync(DB_PATH, payload, 'utf8');
        } catch (err) {
            console.error('Error flushing notes.json on shutdown:', err);
        }
    }
    process.exit(0);
};

process.on('SIGINT', handleShutdown);
process.on('SIGTERM', handleShutdown);

// --- API & SOCKETS ---
const getAllNotes = async () => {
    if (isMongo) {
        return await Note.find({}, '-_id -__v').lean();
    }
    return Array.from(localNotesMap.values());
};

io.on('connection', async (socket) => {
    console.log('A user connected');

    try {
        socket.emit('boardConfig', {
            maxNotes: MAX_NOTES,
            maxTitleLength: MAX_TITLE_LENGTH,
            maxBodyLength: MAX_BODY_LENGTH
        });

        const notes = await getAllNotes();
        socket.emit('allNotes', notes);
    } catch (err) {
        console.error('Error sending initial notes:', err);
        socket.emit('noteError', {
            code: 'LOAD_FAILED',
            message: 'Failed to load existing notes.'
        });
    }

    socket.on('createNote', async (data) => {
        if (!data || typeof data !== 'object') return;
        const note = sanitizeNote(data);

        try {
            if (MAX_NOTES > 0) {
                const currentCount = isMongo
                    ? await Note.countDocuments()
                    : localNotesMap.size;
                if (currentCount >= MAX_NOTES) {
                    socket.emit('noteError', {
                        code: 'MAX_NOTES_REACHED',
                        id: note.id,
                        maxNotes: MAX_NOTES,
                        message: `Maximum limit of ${MAX_NOTES} notes reached.`
                    });
                    return;
                }
            }

            if (isMongo) {
                await Note.create(note);
            } else {
                localNotesMap.set(note.id, note);
                scheduleSave();
            }

            socket.broadcast.emit('onNoteCreated', note);
        } catch (err) {
            console.error('Error creating note:', err);
            socket.emit('noteError', {
                code: 'CREATE_FAILED',
                id: note.id,
                message: 'Failed to save new note.'
            });
        }
    });

    socket.on('updateNote', async (data) => {
        const id = sanitizeId(data && data.id);
        if (!id) return;

        const updates = {
            title: sanitizeText(data.title, MAX_TITLE_LENGTH),
            body: sanitizeText(data.body, MAX_BODY_LENGTH)
        };

        try {
            if (isMongo) {
                await Note.updateOne({ id }, { $set: updates });
            } else {
                const existing = localNotesMap.get(id);
                if (!existing) return;
                existing.title = updates.title;
                existing.body = updates.body;
                scheduleSave();
            }

            socket.broadcast.emit('onNoteUpdated', {
                id,
                title: updates.title,
                body: updates.body
            });
        } catch (err) {
            console.error('Error updating note:', err);
        }
    });

    socket.on('moveNote', async (data) => {
        const id = sanitizeId(data && data.id);
        if (!id) return;

        const x = sanitizeCoord(data.x, 10);
        const y = sanitizeCoord(data.y, 60);

        try {
            if (isMongo) {
                await Note.updateOne({ id }, { $set: { x, y } });
            } else {
                const existing = localNotesMap.get(id);
                if (!existing) return;
                existing.x = x;
                existing.y = y;
                scheduleSave();
            }

            socket.broadcast.emit('onNoteMoved', { id, x, y });
        } catch (err) {
            console.error('Error moving note:', err);
        }
    });

    socket.on('deleteNote', async (data) => {
        const id = sanitizeId(data && data.id);
        if (!id) return;

        try {
            if (isMongo) {
                await Note.deleteOne({ id });
            } else if (localNotesMap.delete(id)) {
                scheduleSave();
            }

            socket.broadcast.emit('onNoteDeleted', { id });
        } catch (err) {
            console.error('Error deleting note:', err);
        }
    });
});

http.listen(port, () => console.log('listening on port ' + port));
