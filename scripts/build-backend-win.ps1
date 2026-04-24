$ErrorActionPreference = "Stop"

$RootDir = Resolve-Path (Join-Path $PSScriptRoot "..")
$VenvDir = Join-Path $RootDir ".venv"
$PythonExe = Join-Path $VenvDir "Scripts\python.exe"

if (-not (Test-Path $PythonExe)) {
    py -3 -m venv $VenvDir
}

& $PythonExe -m pip install --upgrade pip
& $PythonExe -m pip install -r (Join-Path $RootDir "backend\requirements.txt") pyinstaller

Push-Location (Join-Path $RootDir "backend")
try {
    & $PythonExe -m PyInstaller --noconfirm scriptly_backend.spec
}
finally {
    Pop-Location
}
