#!/usr/bin/env bash

echo "[INFO] Checking for container orchestrators..."

if command -v docker &> /dev/null && docker compose version &> /dev/null && docker ps &> /dev/null; then
    echo "[INFO] Found active 'docker compose'. Starting containers..."
    docker compose up --build -d
    if [ $? -ne 0 ]; then
        echo "[ERROR] Failed to start containers with docker compose."
        exit 1
    fi
elif command -v docker-compose &> /dev/null && docker ps &> /dev/null; then
    echo "[INFO] Found active 'docker-compose'. Starting containers..."
    docker-compose up --build -d
    if [ $? -ne 0 ]; then
        echo "[ERROR] Failed to start containers with docker-compose."
        exit 1
    fi
elif command -v nerdctl &> /dev/null && nerdctl ps &> /dev/null; then
    echo "[INFO] Found active 'nerdctl'. Starting containers via nerdctl compose..."
    nerdctl compose up --build -d
    if [ $? -ne 0 ]; then
        echo "[ERROR] Failed to start containers with nerdctl compose."
        exit 1
    fi
else
    echo "[ERROR] No active container orchestrator daemon found (docker or nerdctl)."
    echo "Please ensure Docker Desktop or Rancher Desktop is running and responsive."
    exit 1
fi

echo ""
echo "========================================================"
echo "[SUCCESS] Collaboration Board started successfully!"
echo "Open your browser and go to: http://localhost:3000"
echo "========================================================"
echo ""
