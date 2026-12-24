var app = angular.module('app', []);

// 1. Module Performance Configuration
app.config(['$compileProvider', '$httpProvider', function($compileProvider, $httpProvider) {
	$compileProvider.debugInfoEnabled(false);
	$compileProvider.commentDirectivesEnabled(false);
	$compileProvider.cssClassDirectivesEnabled(false);
	$httpProvider.useApplyAsync(true);
}]);

// 2. O(1) DOM Position Registry (GPU-Composited Moves Without Digest Cycles)
app.factory('notePositioner', [function() {
	var elementsById = Object.create(null);
	var transitionTimers = Object.create(null);

	function applyPosition(el, x, y) {
		el.style.setProperty('--note-x', x + 'px');
		el.style.setProperty('--note-y', y + 'px');
	}

	return {
		register: function(id, el) {
			elementsById[String(id)] = el;
		},
		unregister: function(id) {
			var key = String(id);
			if (transitionTimers[key]) {
				window.clearTimeout(transitionTimers[key]);
				delete transitionTimers[key];
			}
			delete elementsById[key];
		},
		applyPosition: applyPosition,
		moveRemote: function(id, x, y) {
			var key = String(id);
			var el = elementsById[key];
			if (!el) return;

			el.classList.add('is-remote-moving');
			applyPosition(el, x, y);

			if (transitionTimers[key]) {
				window.clearTimeout(transitionTimers[key]);
			}
			transitionTimers[key] = window.setTimeout(function() {
				el.classList.remove('is-remote-moving');
				delete transitionTimers[key];
			}, 270);
		}
	};
}]);

// 3. Socket Factory with Coalesced Digests, Zero-Digest Raw Listeners & Teardown
app.factory('socket', ['$rootScope', function($rootScope) {
	var socket = io.connect();

	return {
		on: function(eventName, callback) {
			var listener = function() {
				var args = arguments;
				if ($rootScope.$$phase) {
					$rootScope.$evalAsync(function() {
						callback.apply(socket, args);
					});
				} else {
					$rootScope.$applyAsync(function() {
						callback.apply(socket, args);
					});
				}
			};
			socket.on(eventName, listener);

			return function() {
				socket.off(eventName, listener);
			};
		},
		onRaw: function(eventName, callback) {
			socket.on(eventName, callback);
			return function() {
				socket.off(eventName, callback);
			};
		},
		emit: function(eventName, data, callback) {
			if (!callback) {
				socket.emit(eventName, data);
				return;
			}
			socket.emit(eventName, data, function() {
				var args = arguments;
				if ($rootScope.$$phase) {
					$rootScope.$evalAsync(function() {
						callback.apply(socket, args);
					});
				} else {
					$rootScope.$applyAsync(function() {
						callback.apply(socket, args);
					});
				}
			});
		}
	};
}]);

// 4. Lightweight Sticky Note Directive (No Isolate Scope, Native Pointer Drag, rAF)
app.directive('stickyNote', ['socket', 'notePositioner', function(socket, notePositioner) {
	var INTERACTIVE_SELECTOR = 'input, textarea, button, select, option';

	var linker = function(scope, element) {
		var el = element[0];
		var note = scope.note;
		var noteId = String(note.id);
		var initialX = typeof note.x === 'number' ? note.x : 10;
		var initialY = typeof note.y === 'number' ? note.y : 60;

		notePositioner.register(noteId, el);
		notePositioner.applyPosition(el, initialX, initialY);

		// Only animate newly created notes (skip mass fade-in during initial board load)
		if (note._animateIn) {
			delete note._animateIn;
			el.classList.add('is-new');
			el.addEventListener('animationend', function onAnimEnd() {
				el.classList.remove('is-new');
				el.removeEventListener('animationend', onAnimEnd);
			});
		}

		// Native Pointer Events Dragging with requestAnimationFrame + translate3d
		var dragging = false;
		var moved = false;
		var activePointerId = null;
		var startPointerX = 0;
		var startPointerY = 0;
		var originX = initialX;
		var originY = initialY;
		var currentX = initialX;
		var currentY = initialY;
		var rafId = null;

		function flushFrame() {
			rafId = null;
			notePositioner.applyPosition(el, currentX, currentY);
		}

		function onPointerMove(e) {
			if (!dragging || e.pointerId !== activePointerId) return;
			var nextX = Math.max(0, Math.round((originX + (e.clientX - startPointerX)) * 100) / 100);
			var nextY = Math.max(0, Math.round((originY + (e.clientY - startPointerY)) * 100) / 100);

			if (nextX !== currentX || nextY !== currentY) {
				moved = true;
				currentX = nextX;
				currentY = nextY;
				if (!rafId) {
					rafId = window.requestAnimationFrame(flushFrame);
				}
			}
		}

		function finishDrag(e) {
			if (!dragging || (e && e.pointerId !== activePointerId)) return;
			dragging = false;

			if (rafId) {
				window.cancelAnimationFrame(rafId);
				rafId = null;
			}
			notePositioner.applyPosition(el, currentX, currentY);

			el.removeEventListener('pointermove', onPointerMove);
			el.removeEventListener('pointerup', finishDrag);
			el.removeEventListener('pointercancel', finishDrag);
			if (el.releasePointerCapture && activePointerId !== null) {
				try {
					el.releasePointerCapture(activePointerId);
				} catch (err) {
					// Ignore if capture was already released
				}
			}
			activePointerId = null;
			el.classList.remove('is-dragging');

			if (moved) {
				note.x = currentX;
				note.y = currentY;
				socket.emit('moveNote', {
					id: note.id,
					x: currentX,
					y: currentY
				});
			}
		}

		function onPointerDown(e) {
			if (e.button !== 0) return;
			if (e.target && e.target.closest && e.target.closest(INTERACTIVE_SELECTOR)) {
				return;
			}

			dragging = true;
			moved = false;
			activePointerId = e.pointerId;
			startPointerX = e.clientX;
			startPointerY = e.clientY;
			originX = typeof note.x === 'number' ? note.x : 10;
			originY = typeof note.y === 'number' ? note.y : 60;
			currentX = originX;
			currentY = originY;

			el.classList.remove('is-remote-moving');
			el.classList.add('is-dragging');
			if (el.setPointerCapture) {
				try {
					el.setPointerCapture(e.pointerId);
				} catch (err) {
					// Ignore synthetic events without active pointers
				}
			}

			el.addEventListener('pointermove', onPointerMove);
			el.addEventListener('pointerup', finishDrag);
			el.addEventListener('pointercancel', finishDrag);
		}

		el.addEventListener('pointerdown', onPointerDown);

		scope.$on('$destroy', function() {
			if (rafId) {
				window.cancelAnimationFrame(rafId);
				rafId = null;
			}
			el.removeEventListener('pointerdown', onPointerDown);
			el.removeEventListener('pointermove', onPointerMove);
			el.removeEventListener('pointerup', finishDrag);
			el.removeEventListener('pointercancel', finishDrag);
			notePositioner.unregister(noteId);
		});
	};

	return {
		restrict: 'A',
		link: linker
	};
}]);

// 5. Controller with Centralized O(1) Event Dispatch & Chunked Initial Rendering
app.controller('MainCtrl', ['$scope', '$timeout', 'socket', 'notePositioner', function($scope, $timeout, socket, notePositioner) {
	var BATCH_THRESHOLD = 50;
	var BATCH_SIZE = 40;

	$scope.notes = [];
	$scope.boardConfig = {
		maxNotes: 1000,
		maxTitleLength: 200,
		maxBodyLength: 10000
	};
	$scope.errorMessage = null;

	var notesById = Object.create(null);
	var chunkTimer = null;

	function generateNoteId() {
		if (window.crypto && typeof window.crypto.randomUUID === 'function') {
			return window.crypto.randomUUID();
		}
		return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
	}

	function cancelChunkLoad() {
		if (chunkTimer) {
			$timeout.cancel(chunkTimer);
			chunkTimer = null;
		}
	}

	function addNoteToState(rawNote, animateIn) {
		var id = String(rawNote.id);
		if (notesById[id]) return;

		var note = {
			id: id,
			title: rawNote.title || '',
			body: rawNote.body || '',
			x: typeof rawNote.x === 'number' ? rawNote.x : 10,
			y: typeof rawNote.y === 'number' ? rawNote.y : 60
		};
		if (animateIn) {
			note._animateIn = true;
		}

		notesById[id] = note;
		$scope.notes.push(note);
	}

	function removeNoteFromState(id) {
		var key = String(id);
		if (!notesById[key]) return;
		delete notesById[key];

		var list = $scope.notes;
		for (var i = 0; i < list.length; i++) {
			if (list[i].id === key) {
				list.splice(i, 1);
				break;
			}
		}
	}

	// Centralized Incoming Listeners (1 per event type for the entire app)
	var unbindConfig = socket.on('boardConfig', function(cfg) {
		if (cfg && typeof cfg === 'object') {
			$scope.boardConfig = cfg;
		}
	});

	var unbindAll = socket.on('allNotes', function(data) {
		cancelChunkLoad();
		$scope.notes = [];
		notesById = Object.create(null);

		if (!Array.isArray(data) || data.length === 0) return;

		if (data.length <= BATCH_THRESHOLD) {
			for (var i = 0; i < data.length; i++) {
				addNoteToState(data[i], false);
			}
			return;
		}

		// Chunked batch rendering for large boards to avoid blocking the main thread
		var index = 0;
		function loadNextBatch() {
			var end = Math.min(index + BATCH_SIZE, data.length);
			for (; index < end; index++) {
				addNoteToState(data[index], false);
			}
			if (index < data.length) {
				chunkTimer = $timeout(loadNextBatch, 0);
			} else {
				chunkTimer = null;
			}
		}
		loadNextBatch();
	});

	var unbindCreated = socket.on('onNoteCreated', function(data) {
		if (!data || data.id === undefined) return;
		addNoteToState(data, true);
	});

	var unbindUpdated = socket.on('onNoteUpdated', function(data) {
		if (!data || data.id === undefined) return;
		var target = notesById[String(data.id)];
		if (target) {
			target.title = data.title;
			target.body = data.body;
		}
	});

	// Zero-digest listener for remote drag/move updates
	var unbindMoved = socket.onRaw('onNoteMoved', function(data) {
		if (!data || data.id === undefined) return;
		var key = String(data.id);
		var target = notesById[key];
		if (target) {
			target.x = data.x;
			target.y = data.y;
		}
		notePositioner.moveRemote(key, data.x, data.y);
	});

	var unbindDeleted = socket.on('onNoteDeleted', function(data) {
		if (!data || data.id === undefined) return;
		removeNoteFromState(data.id);
	});

	var unbindError = socket.on('noteError', function(err) {
		if (!err) return;
		$scope.errorMessage = err.message || 'An error occurred while syncing notes.';
		if ((err.code === 'MAX_NOTES_REACHED' || err.code === 'CREATE_FAILED') && err.id) {
			removeNoteFromState(err.id);
		}
	});

	$scope.$on('$destroy', function() {
		cancelChunkLoad();
		if (unbindConfig) unbindConfig();
		if (unbindAll) unbindAll();
		if (unbindCreated) unbindCreated();
		if (unbindUpdated) unbindUpdated();
		if (unbindMoved) unbindMoved();
		if (unbindDeleted) unbindDeleted();
		if (unbindError) unbindError();
	});

	// Outgoing Actions
	$scope.createNote = function() {
		var maxNotes = $scope.boardConfig.maxNotes;
		if (maxNotes > 0 && $scope.notes.length >= maxNotes) {
			$scope.errorMessage = 'Maximum limit of ' + maxNotes + ' notes reached.';
			return;
		}

		$scope.errorMessage = null;
		var offset = ($scope.notes.length * 15) % 150;
		var notePayload = {
			id: generateNoteId(),
			title: 'New Note',
			body: 'Pending',
			x: 10 + offset,
			y: 60 + offset
		};

		addNoteToState(notePayload, true);
		socket.emit('createNote', notePayload);
	};

	$scope.updateNote = function(note) {
		socket.emit('updateNote', {
			id: note.id,
			title: note.title,
			body: note.body
		});
	};

	$scope.deleteNote = function(id) {
		var key = String(id);
		removeNoteFromState(key);
		socket.emit('deleteNote', { id: key });
	};

	$scope.dismissError = function() {
		$scope.errorMessage = null;
	};
}]);
