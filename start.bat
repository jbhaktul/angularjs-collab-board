@echo off
SETLOCAL EnableDelayedExpansion

echo [INFO] Checking for container orchestrators...

:: Check for docker compose and active docker daemon
docker compose version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    docker ps >nul 2>&1
    if not errorlevel 1 (
        echo [INFO] Found active 'docker compose'. Starting containers...
        docker compose up --build -d
        if errorlevel 1 (
            echo [ERROR] Failed to start containers with docker compose.
            exit /b 1
        )
        goto success
    )
)

:: Check for docker-compose and active docker daemon (older standalone tool)
docker-compose version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    docker ps >nul 2>&1
    if not errorlevel 1 (
        echo [INFO] Found active 'docker-compose'. Starting containers...
        docker-compose up --build -d
        if errorlevel 1 (
            echo [ERROR] Failed to start containers with docker-compose.
            exit /b 1
        )
        goto success
    )
)

:: Check for nerdctl and active containerd daemon (Rancher Desktop containerd tool)
nerdctl --version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    nerdctl ps >nul 2>&1
    if not errorlevel 1 (
        echo [INFO] Found active 'nerdctl'. Starting containers via nerdctl compose...
        nerdctl compose up --build -d
        if errorlevel 1 (
            echo [ERROR] Failed to start containers with nerdctl compose.
            exit /b 1
        )
        goto success
    )
)

echo [ERROR] No active container orchestrator daemon found (docker or nerdctl).
echo Please ensure Docker Desktop or Rancher Desktop is running and responsive.
exit /b 1

:success
echo.
echo ========================================================
echo [SUCCESS] Collaboration Board started successfully!
echo Open your browser and go to: http://localhost:3000
echo ========================================================
echo.
ENDLOCAL
