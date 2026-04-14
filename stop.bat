@echo off
setlocal

set "ROOT=%~dp0"
set "PID_DIR=%ROOT%.scriptly"

if exist "%PID_DIR%\backend.pid" (
    set /p BACKEND_PID=<"%PID_DIR%\backend.pid"
    powershell -NoProfile -Command "Stop-Process -Id %BACKEND_PID% -Force -ErrorAction SilentlyContinue"
    del "%PID_DIR%\backend.pid" >nul 2>&1
)

if exist "%PID_DIR%\frontend.pid" (
    set /p FRONTEND_PID=<"%PID_DIR%\frontend.pid"
    powershell -NoProfile -Command "Stop-Process -Id %FRONTEND_PID% -Force -ErrorAction SilentlyContinue"
    del "%PID_DIR%\frontend.pid" >nul 2>&1
)

echo Scriptly processes stopped.
