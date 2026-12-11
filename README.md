# Scriptly

I wanted the text of lectures and talks without pasting links into a website
that wants an account. Scriptly is a small local app for that: paste YouTube
links or drop mp3/mp4 files, and you get a timestamped transcript you can read,
search, label, annotate, translate (English ↔ Polish), summarize and export to
TXT, PDF or DOCX. Everything is kept in a SQLite file on your machine.

![Scriptly with a seminar transcript open: the library on the left; down the edge of the transcript, a strip whose width is the speech rate, with search matches and the part on screen marked; the summary on the right; a file being transcribed at the top](docs/screenshot.png)

The transcripts in the screenshot are made-up demo data.

## How it works

- **YouTube.** The backend asks `youtube-transcript-api` for the video's
  captions (manual ones first, then YouTube's automatic ones) and, at the same
  time, asks `yt-dlp` for the title, channel and thumbnail. If the captions API
  fails, it falls back to the subtitle tracks that `yt-dlp` sees. No audio is
  downloaded, so a link usually takes a few seconds.
- **Files.** mp3 and mp4 uploads are transcribed on your computer with
  `faster-whisper` (the `small` model, int8, on CPU by default). Each file is
  sent on its own and the backend answers with a job id as soon as it has
  stored and checked it (extension, MIME type and the first bytes of the
  container, up to 1 GB). One worker runs ffmpeg and Whisper; the queue row
  shows which file is waiting, how many seconds of audio are done out of how
  many, and has a Cancel button. Progress comes over Server-Sent Events, with
  polling once a second if the stream is unavailable. Cancel works while a file
  waits, while ffmpeg runs (the process is killed) and between Whisper
  segments.
- **Uploading the same file again** reuses the earlier transcript: results are
  cached by the file's SHA-256 and the Whisper settings, so a re-upload takes a
  database lookup instead of another Whisper run.
- **Translation** goes through Google Translate (`deep-translator`), in chunks
  for long transcripts. It is not saved.
- **The strip down the edge of the reader** is the whole recording. Its width is
  the speech rate, words per second in 10-second windows counted from the
  caption or Whisper segments (not loudness), so pauses show up as a thin
  thread. It marks the search matches, the part on screen and the time at the
  reading line; pressing or dragging on it scrolls the transcript there.
  Transcripts stored without times get no strip.
- **Summaries** use Google Gemini (`gemini-2.5-flash-lite` by default) with
  your own API key, for English and Polish transcripts. The summary is saved
  with the transcript.

The backend is FastAPI + SQLAlchemy on SQLite. The frontend is React +
TypeScript + Tailwind, built with Vite, with Archivo and Martian Mono
self-hosted (SIL Open Font License, texts in `frontend/src/fonts`). The backend can also be packaged as a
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
- **The upload queue lives in memory.** Stopping the backend interrupts running
  and waiting files and deletes their uploads; they have to be uploaded again.
  The backend accepts 10 waiting files (`MAX_PENDING_JOBS`) and answers 429
  after that; the frontend then holds the next file back and sends it again
  when a place frees up, which means sending its bytes a second time.
- **Cancel is not instant during Whisper.** It takes effect once Whisper
  finishes the segment it is on (about a second with the `tiny` model in my
  test, longer with bigger models). faster-whisper also decodes the whole audio
  file before the first segment, and a cancel waits for that.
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
path, the Whisper model size, the Gemini model, the number of transcription
workers (`TRANSCRIBE_WORKERS`, 1 by default because Whisper uses every core),
the queue limit and the ffmpeg timeout. The frontend reads
`VITE_API_URL` from `frontend/.env` if the backend is not on port 8000. The
backend only answers requests addressed to `localhost` or `127.0.0.1` (a guard
against DNS rebinding) and refuses writes from other sites, so it is not meant
to be opened from another device, except as a read-only copy (below). Thumbnail and caption URLs that yt-dlp reads
from a video page are fetched only from YouTube's own hosts.

Progress streams end every 15 seconds and the browser reconnects, so Ctrl+C
waits at most that long for them; `--timeout-graceful-shutdown 3` on the
uvicorn command shortens it. Shutdown then stops the running transcription.

`yt-dlp` changes often and is not pinned to an old release on purpose. If
YouTube fetching suddenly breaks, update it first
(`pip install -U yt-dlp`); newer versions may also want a JavaScript runtime
such as Deno for some YouTube pages.

## A public, read-only copy

The same app can run as a public site that visitors can only read: browse,
search, open and export transcripts. With `SCRIPTLY_PUBLIC=true`, every route
that changes something (uploads, YouTube links, edits, deletes, translation,
summaries, settings) answers 403 unless the request carries the owner token
from `SCRIPTLY_ADMIN_TOKEN`, as a bearer header or the cookie that
`/api/auth/login` sets. The check runs before a request body is read, and routes
are denied unless they are on a short allowlist, so a new route cannot be left
open by accident. The app hides the controls it cannot use. `public_server.py`
serves the built frontend and the API (under `/api`) from one process, with a
strict Content Security Policy.

Where faster-whisper cannot be installed (an Android phone in Termux has no
ctranslate2 wheels), `SCRIPTLY_ENGINE=whisper-cpp` transcribes with the
`whisper-cli` binary from [whisper.cpp](https://github.com/ggml-org/whisper.cpp)
instead. `deploy/termux/README.md` has the whole setup.

## Tests

```bash
cd backend && pip install -r requirements-dev.txt && pytest -q && ruff check .
cd frontend && npm test && npm run build
```

The backend tests run against a throwaway SQLite database and block real
network access, so YouTube, Google Translate and Gemini are always mocked, and
Whisper is replaced by a fake that yields scripted segments. They cover the
API, the YouTube fetching and fallback logic, which URLs the backend will fetch,
upload validation and the size limit, the upload jobs (progress, SSE, cancel
while queued, during ffmpeg and between segments, the 429, the cache and
shutdown), export filenames and PDF fonts, the summarizer and translator
chunking, and batch concurrency. The frontend tests cover the queue and its
job following (SSE, polling fallback, cancel), request races in the hooks, API
timeouts, the transcript helpers and the speech-rate math behind the strip. GitHub Actions runs both on every push to `master` and
on pull requests.

## License

MIT, see [LICENSE](LICENSE). The fonts keep their own licenses: DejaVu in `backend/assets/fonts`, Archivo and Martian Mono (SIL OFL) in `frontend/src/fonts`.
