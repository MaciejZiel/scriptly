# Scriptly

I wanted the text of lectures and talks without pasting links into a website
that wants an account. Scriptly is a small local app for that: paste YouTube
links or drop mp3/mp4 files, and you get a timestamped transcript you can read,
search, label, annotate, translate (English ↔ Polish), summarize and export to
TXT, PDF or DOCX. Everything is kept in a SQLite file on your machine.

![Scriptly with a transcript open: library on the left, the transcript with timecodes in the margin, notes on the right](docs/screenshot.png)

The transcripts in the screenshot are made-up demo data.

## How it works

- **YouTube.** The backend asks `youtube-transcript-api` for the video's
  captions (manual ones first, then YouTube's automatic ones) and, at the same
  time, asks `yt-dlp` for the title, channel and thumbnail. If the captions API
  fails, it falls back to the subtitle tracks that `yt-dlp` sees. No audio is
  downloaded, so a link usually takes a few seconds.
- **Files.** mp3 and mp4 uploads are transcribed on your computer with
  `faster-whisper` (the `small` model, int8, on CPU by default).
- **Translation** goes through Google Translate (`deep-translator`), in chunks
  for long transcripts. It is not saved.
- **Summaries** use Google Gemini (`gemini-2.5-flash-lite` by default) with
  your own API key, for English and Polish transcripts. The summary is saved
  with the transcript.

The backend is FastAPI + SQLAlchemy on SQLite. The frontend is React +
TypeScript + Tailwind, built with Vite. The backend can also be packaged as a
single binary and run as a sidecar of a desktop shell (see
[DESKTOP.md](DESKTOP.md)).

## Limitations

- **YouTube blocks some networks.** Requests from VPNs and cloud servers often
  get `RequestBlocked` or a "confirm you're not a bot" page. Scriptly reports
  that instead of pretending the video has no captions, but it cannot get
  around it. From a normal home connection it works.
- **A video without captions has nothing to fetch.** Scriptly does not
  download YouTube audio to run Whisper on it.
- **Whisper on CPU is slow.** The first upload downloads the model (about
  500 MB). After that, a long recording takes minutes, not seconds, depending
  on your CPU. `WHISPER_MODEL_SIZE=tiny` or `base` is faster and less accurate.
- **Two languages for translation and summaries:** English and Polish.
- **The Gemini key is stored in plain text** in the local SQLite file. Anyone
  who can read that file can read the key.
- **One user, one machine.** No accounts, no sync.

## Running it

You need Python 3.11+ and Node.js 20.19+ (Vite 7 needs it).

```bash
# Backend, on http://localhost:8000
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000

# Frontend, on http://localhost:5173 (second terminal)
cd frontend
npm install
npm run dev
```

On Windows, `start.bat` does both (and `stop.bat` stops them).

Settings live in `backend/.env` (copy `backend/.env.example`): the database
path, the Whisper model size, the Gemini model. The frontend reads
`VITE_API_URL` from `frontend/.env` if the backend is not on port 8000. The
backend only answers requests addressed to `localhost` or `127.0.0.1` (a guard
against DNS rebinding), so it is not meant to be opened from another device.

`yt-dlp` changes often and is not pinned to an old release on purpose. If
YouTube fetching suddenly breaks, update it first
(`pip install -U yt-dlp`); newer versions may also want a JavaScript runtime
such as Deno for some YouTube pages.

## Tests

```bash
cd backend && pip install -r requirements-dev.txt && pytest -q && ruff check .
cd frontend && npm test && npm run build
```

The backend tests run against a throwaway SQLite database and block real
network access, so YouTube, Google Translate and Gemini are always mocked. They
cover the API, the YouTube fetching and fallback logic, export filenames and
PDF fonts, the summarizer and translator chunking, and batch concurrency. The
frontend tests cover the queue, request races in the hooks, API timeouts and
the transcript helpers. GitHub Actions runs both on every push to `master` and
on pull requests.
