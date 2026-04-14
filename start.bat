@echo off
setlocal

set "ROOT=%~dp0"
set "VENV=%ROOT%.venv"
set "BACKEND_PORT=8000"
set "FRONTEND_PORT=5173"
set "PID_DIR=%ROOT%.scriptly"

echo Starting Scriptly...

python --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Python 3.10+ is required but not installed.
    echo Download from https://python.org
    pause
    exit /b 1
)

node --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js 18+ is required but not installed.
    echo Download from https://nodejs.org
    pause
    exit /b 1
)

powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort %BACKEND_PORT% -State Listen -ErrorAction SilentlyContinue) { exit 1 }"
if errorlevel 1 (
    echo ERROR: Port %BACKEND_PORT% is already in use. Stop the existing process before starting Scriptly.
    pause
    exit /b 1
)

powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort %FRONTEND_PORT% -State Listen -ErrorAction SilentlyContinue) { exit 1 }"
if errorlevel 1 (
    echo ERROR: Port %FRONTEND_PORT% is already in use. Stop the existing process before starting Scriptly.
    pause
    exit /b 1
)

if not exist "%VENV%\Scripts\python.exe" (
    echo Creating virtual environment...
    python -m venv "%VENV%"
)

echo Installing backend dependencies...
"%VENV%\Scripts\python.exe" -m pip install -r "%ROOT%backend\requirements.txt"
if errorlevel 1 (
    echo ERROR: Backend dependency installation failed.
    pause
    exit /b 1
)

echo Installing frontend dependencies...
pushd "%ROOT%frontend"
call npm install
if errorlevel 1 (
    popd
    echo ERROR: Frontend dependency installation failed.
    pause
    exit /b 1
)
popd

if not exist "%PID_DIR%" mkdir "%PID_DIR%"

echo Starting backend on http://localhost:%BACKEND_PORT% ...
for /f %%i in ('powershell -NoProfile -Command "$process = Start-Process powershell -ArgumentList ''-NoExit'', ''-Command'', ''Set-Location \"%ROOT%backend\"; & \"%VENV%\Scripts\python.exe\" -m uvicorn main:app --host 127.0.0.1 --port %BACKEND_PORT%'' -PassThru; $process.Id"') do set "BACKEND_PID=%%i"
echo %BACKEND_PID%>"%PID_DIR%\backend.pid"

echo Starting frontend on http://localhost:%FRONTEND_PORT% ...
for /f %%i in ('powershell -NoProfile -Command "$process = Start-Process powershell -ArgumentList ''-NoExit'', ''-Command'', ''Set-Location \"%ROOT%frontend\"; npm run dev -- --host 127.0.0.1 --port %FRONTEND_PORT%'' -PassThru; $process.Id"') do set "FRONTEND_PID=%%i"
echo %FRONTEND_PID%>"%PID_DIR%\frontend.pid"

echo.
echo First backend install may take a while because yt-dlp, reportlab, Google and Notion dependencies are installed here.
echo.
echo Scriptly is starting...
timeout /t 4 /nobreak >nul
start http://localhost:%FRONTEND_PORT%
echo.
echo Frontend PID: %FRONTEND_PID%
echo Backend PID: %BACKEND_PID%
echo Use stop.bat to stop both processes.
pause
