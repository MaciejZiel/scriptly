# Desktop Packaging

This repo is now prepared for a desktop wrapper, but it does not yet contain a bundled shell such as Tauri or Electron.

## What is already in place

- `frontend` builds as a production web bundle.
- `backend/desktop_main.py` starts the FastAPI backend in desktop mode.
- Desktop mode stores data outside the repo directory.
- `backend/scriptly_backend.spec` packages the backend as a native sidecar with PyInstaller.
- `frontend/src/lib/api.ts` resolves the backend URL from, in order:
  - `window.__SCRIPTLY_API_URL__` or `window.__SCRIPTLY_DESKTOP_RUNTIME__.apiUrl`, injected by
    the shell; only loopback URLs (`127.0.0.1` / `localhost`) are accepted
  - `VITE_API_URL` at build time, then `http://localhost:8000`

  There is deliberately no `?apiUrl=` or localStorage override: the API stores the Gemini
  key, and a crafted link should not be able to point the app at another host.

## Backend sidecar build

Linux:

```bash
./scripts/build-backend-linux.sh
```

Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-backend-win.ps1
```

The resulting backend binary is produced by PyInstaller in `backend/dist/scriptly-backend/` or as configured by PyInstaller.

## Next step for a full desktop app

Add a desktop shell such as Tauri and make it:

1. start `scriptly-backend`
2. wait for `desktop-runtime.json` in the app data directory
3. inject the `apiUrl` into `window.__SCRIPTLY_API_URL__` before loading the frontend
4. bundle the frontend assets and backend sidecar into one installer

## Default desktop data directory

- Windows: `%LOCALAPPDATA%/Scriptly`
- Linux: `$XDG_DATA_HOME/Scriptly` or `~/.local/share/Scriptly`

In desktop mode the media-storage directory (raw uploaded audio/video files)
is resolved via `bootstrap.resolve_media_storage_path()`. Relative paths set in
`MEDIA_STORAGE_DIR` are rooted under the per-user app-data directory so the
bundled backend never tries to write next to the CLI binary. In dev mode the
legacy behaviour (relative to the current working directory) is preserved.

## Smoke-testing the PyInstaller bundle

```bash
# Linux sidecar
./scripts/build-backend-linux.sh
./backend/dist/scriptly-backend/scriptly-backend --help || true
SCRIPTLY_DESKTOP_MODE=true ./backend/dist/scriptly-backend/scriptly-backend &
curl http://127.0.0.1:8000/health
```

If `/health` responds with `{"status":"ok"}` the sidecar is wired correctly.
Repeat on Windows with `scripts\\build-backend-win.ps1` and invoke
`scriptly-backend.exe` from the PyInstaller output folder. Packaging against a
full Tauri shell is still the user's responsibility.
