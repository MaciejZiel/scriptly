# Scriptly

Scriptly is a local desktop-style web app for fetching, browsing, annotating and exporting YouTube transcripts. It runs a FastAPI backend on `localhost:8000` and a Vite + React frontend on `localhost:5173`.

## Prerequisites

- Python 3.10+
- Node.js 18+
- Windows PowerShell / `cmd`

## Run

1. Copy `backend/.env.example` to `backend/.env` if you want to customize backend settings.
2. Copy `frontend/.env.example` to `frontend/.env` if you want to customize the API URL.
3. Run `start.bat`.
4. Stop both processes with `stop.bat`.

The frontend defaults to `http://localhost:8000` if `frontend/.env` is missing.

## What Works

- Fetch YouTube metadata and transcripts
- Save transcript history in SQLite
- Edit labels and notes
- Translate EN ↔ PL transcripts
- Summarize English transcripts with Hugging Face Inference API
- Export to TXT, PDF, DOCX, Notion and Google Docs
- Theme toggle, onboarding and settings UI

## API Keys and Integrations

### Hugging Face

- Add your Hugging Face API key in the Settings page.
- Summaries are currently enabled only for English transcripts.
- The backend retries model-loading `503` responses and returns a friendly error on `429` rate limits.

### Notion

- Add a Notion integration token in the Settings page.
- The backend splits long transcript content into multiple blocks to stay within Notion limits.

### Google Docs

Google Docs export requires manual Google Cloud setup:

1. Create a Google Cloud project.
2. Enable the Google Docs API.
3. Configure an OAuth consent screen.
4. Create an OAuth client for a desktop app or local application flow.
5. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` into `backend/.env`.

The backend stores only the refresh token in SQLite after the first successful authorization.

## Notes

- `yt-dlp` changes frequently. The project intentionally allows a recent version instead of pinning an old release.
- Newer `yt-dlp` releases may require an external JavaScript runtime for full YouTube support. If transcript or metadata fetching starts failing on YouTube-side changes, verify that runtime support first.
- `backend/scriptly.db` and local `.env` files are intentionally ignored by git.
