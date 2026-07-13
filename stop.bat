@echo off
SETLOCAL EnableDelayedExpansion

echo [INFO] Stopping and deleting containers...

:: Check for docker compose
docker compose version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [INFO] Found 'docker compose'. Stopping containers...
    docker compose down
    if errorlevel 1 (
        echo [ERROR] Failed to stop containers with docker compose.
        exit /b 1
    )
    goto success
)

:: Check for docker-compose (older standalone tool)
docker-compose version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [INFO] Found 'docker-compose'. Stopping containers...
    docker-compose down
    if errorlevel 1 (
        echo [ERROR] Failed to stop containers with docker-compose.
        exit /b 1
    )
    goto success
)

:: Check for nerdctl (Rancher Desktop containerd tool)
nerdctl --version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [INFO] Found 'nerdctl'. Stopping containers via nerdctl compose...
    nerdctl compose down
    if errorlevel 1 (
        echo [ERROR] Failed to stop containers with nerdctl compose.
        exit /b 1
    )
    goto success
)

echo [ERROR] Neither docker compose, docker-compose, nor nerdctl was found in your PATH.
exit /b 1

:success
echo.
echo ========================================================
echo [SUCCESS] Collaboration Board containers stopped and deleted!
echo ========================================================
echo.
ENDLOCAL
