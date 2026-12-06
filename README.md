# Scriptly

Scriptly is a local desktop-style web app for fetching, browsing, annotating,
translating, summarising and exporting YouTube **and** local audio/video
transcripts. It runs a FastAPI backend on `localhost:8000` and a Vite + React
frontend on `localhost:5173`.

## Prerequisites

- Python 3.11+ (`datetime.UTC` and the current FastAPI/yt-dlp releases need it)
- Node.js 18+
- Windows PowerShell / `cmd` (the bundled `start.bat` / `stop.bat`) **or** any
  POSIX shell

## Run (dev)

1. Copy `backend/.env.example` to `backend/.env` if you want to customise the
   backend settings.
2. Copy `frontend/.env.example` to `frontend/.env` if you want to change the
   API URL (the frontend defaults to `http://localhost:8000`).
3. On Windows, run `start.bat`; on macOS/Linux start the backend and frontend
   separately:

   ```bash
   # Terminal 1 — backend
   cd backend
   python -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000

   # Terminal 2 — frontend
   cd frontend
   npm install
   npm run dev
   ```

4. Stop both processes with `stop.bat` (Windows) or `Ctrl+C` in each terminal.

## What Works

- Fetch YouTube metadata and transcripts (via `youtube-transcript-api` with a
  `yt-dlp` fallback, including published date)
- Transcribe local `.mp3` / `.mp4` uploads via bundled `faster-whisper`
- Drag-and-drop uploads and batch URL processing with per-item retry
- Save transcript history in SQLite (per-user app-data directory in desktop
  mode, repo-local otherwise)
- Edit labels, notes, and translated text
- Translate EN ↔ PL transcripts (auto-chunked for very long recordings)
- Summarise English transcripts with Google Gemini (requires an API key)
- Export to TXT, PDF, DOCX (Notion / Google Docs are not implemented)
- Theme toggle, onboarding tour, settings UI with API-key masking

## API Keys and Integrations

### Gemini

- Add your Google AI Studio (Gemini) key in the Settings page.
- Summaries are currently enabled only for English transcripts. Translate first
  if you are working with Polish media.
- The backend recognises and surfaces 401/403 (bad key), 429 (rate limit), and
  network errors with actionable messages.
- The default model is `gemini-2.5-flash-lite`; override via
  `GEMINI_SUMMARIZATION_MODEL` in `backend/.env`.

> Security note: the Gemini API key is stored **in plain text** in the local
> SQLite database (`scriptly.db` or the app-data directory in desktop mode).
> Keep that file private — anyone with filesystem access can read the key.
> Prefer narrowly-scoped, revocable keys, and rotate them if your machine is
> shared.

## Whisper model

The first local upload triggers a download of the `faster-whisper` model
(~500 MB for the default `small` / `int8` combo). The backend will log the
download progress and fall back to a descriptive error if you are offline.
Override the size via `WHISPER_MODEL_SIZE` in `backend/.env` (`tiny`, `base`,
`small`, `medium`, `large-v3`).

## Packaging the desktop backend

Scriptly can be embedded as a sidecar backend inside Tauri / Electron. See
[`DESKTOP.md`](./DESKTOP.md) for the full playbook, plus
`scripts/build-backend-linux.sh` / `scripts/build-backend-win.ps1` for the
PyInstaller wrappers. These scripts produce a single binary that respects
`SCRIPTLY_DESKTOP_MODE=true` to resolve the data and media directories under
the OS-specific app-data location.

## Notes

- `yt-dlp` changes frequently. The project intentionally allows a recent
  version instead of pinning an old release.
- Newer `yt-dlp` releases may require an external JavaScript runtime for full
  YouTube support. If transcript or metadata fetching starts failing on
  YouTube-side changes, verify that runtime support first.
- `backend/scriptly.db` and local `.env` files are intentionally ignored by
  git.
- Development dependencies (pytest, ruff, mypy) live in
  `backend/requirements-dev.txt`.

## Tests and CI

- Backend tests: `cd backend && pytest -q` (after installing
  `requirements-dev.txt`).
- Frontend typecheck + build: `cd frontend && npm run build`.
- GitHub Actions workflow in `.github/workflows/ci.yml` runs both jobs on PRs.
