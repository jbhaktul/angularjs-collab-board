#!/usr/bin/env bash

echo "[INFO] Stopping and deleting containers..."

if command -v docker &> /dev/null && docker compose version &> /dev/null; then
    echo "[INFO] Found 'docker compose'. Stopping containers..."
    docker compose down
    if [ $? -ne 0 ]; then
        echo "[ERROR] Failed to stop containers with docker compose."
        exit 1
    fi
elif command -v docker-compose &> /dev/null; then
    echo "[INFO] Found 'docker-compose'. Stopping containers..."
    docker-compose down
    if [ $? -ne 0 ]; then
        echo "[ERROR] Failed to stop containers with docker-compose."
        exit 1
    fi
elif command -v nerdctl &> /dev/null; then
    echo "[INFO] Found 'nerdctl'. Stopping containers via nerdctl compose..."
    nerdctl compose down
    if [ $? -ne 0 ]; then
        echo "[ERROR] Failed to stop containers with nerdctl compose."
        exit 1
    fi
else
    echo "[ERROR] Neither docker compose, docker-compose, nor nerdctl was found in your PATH."
    exit 1
fi

echo ""
echo "========================================================"
echo "[SUCCESS] Collaboration Board containers stopped and deleted!"
echo "========================================================"
echo ""
