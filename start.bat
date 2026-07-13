@echo off
SETLOCAL EnableDelayedExpansion

echo [INFO] Checking for container orchestrators...

:: Check for docker compose
docker compose version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [INFO] Found 'docker compose'. Starting containers...
    docker compose up --build -d
    if errorlevel 1 (
        echo [ERROR] Failed to start containers with docker compose.
        exit /b 1
    )
    goto success
)

:: Check for docker-compose (older standalone tool)
docker-compose version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [INFO] Found 'docker-compose'. Starting containers...
    docker-compose up --build -d
    if errorlevel 1 (
        echo [ERROR] Failed to start containers with docker-compose.
        exit /b 1
    )
    goto success
)

:: Check for nerdctl (Rancher Desktop containerd tool)
nerdctl --version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [INFO] Found 'nerdctl'. Starting containers via nerdctl compose...
    nerdctl compose up --build -d
    if errorlevel 1 (
        echo [ERROR] Failed to start containers with nerdctl compose.
        exit /b 1
    )
    goto success
)

echo [ERROR] Neither docker compose, docker-compose, nor nerdctl was found in your PATH.
echo Please ensure Docker Desktop or Rancher Desktop is running.
exit /b 1

:success
echo.
echo ========================================================
echo [SUCCESS] Collaboration Board started successfully!
echo Open your browser and go to: http://localhost:3000
echo ========================================================
echo.
ENDLOCAL
