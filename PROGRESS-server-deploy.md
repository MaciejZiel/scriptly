# feat/server-deploy: progress (stopped early, handed back)

## Done (WIP commit, 160 existing tests pass, ruff clean)
- backend/config.py: new settings: SCRIPTLY_ENGINE (faster-whisper|whisper-cpp), WHISPER_LANGUAGE (auto|ISO code),
  WHISPER_CPP_BINARY, WHISPER_CPP_MODEL, WHISPER_CPP_THREADS, WHISPER_CPP_TIMEOUT_SECONDS, SCRIPTLY_PUBLIC,
  SCRIPTLY_ADMIN_TOKEN (SecretStr), SCRIPTLY_ALLOWED_HOSTS, SCRIPTLY_CLIENT_IP_HEADER, SCRIPTLY_FRONTEND_DIR.
  Only the engine/language ones are used so far.
- backend/services/whisper_cpp.py (new, UNTESTED): runs whisper-cli (-m/-f/-l/-t/-oj/-osrt/-of/-pp) into a temp dir,
  stdout to DEVNULL, stderr drained by a thread that parses "progress = N%" and "auto-detected language: xx";
  polls cancel_check every 0.25 s and kills the process; timeout; parses JSON (offsets in ms, result.language),
  falls back to SRT; drops segments that are only [BLANK_AUDIO]/(music)/*laughs*; duration from the WAV header.
- services/local_media.py: transcribe_file dispatches to whisper_cpp when engine=whisper-cpp (lazy import);
  faster-whisper gets language= when WHISPER_LANGUAGE is not auto; extract_audio(force_wav=...) converts mp3 too;
  engine_needs_wav(), configured_language(); better faster-whisper-missing message.
- services/upload_jobs.py: passes force_wav=engine_needs_wav(); stage "extracting" also for mp3 under whisper-cpp.
- services/media_cache.py: model_key includes engine/model file/language (old keys unchanged for auto language).

## Not started / next steps
1. Tests for whisper_cpp: fake `whisper-cli` script fixture (python script writing <of>.json / .srt, printing
   progress lines to stderr, optional sleep for cancel test); parse_json/parse_srt unit tests; cache key test.
2. Public read-only mode. Plan: an http middleware in main.py (NOT a dependency: FastAPI reads multipart bodies
   before dependencies, so an anonymous 1 GB upload would be spooled first) that matches the route via
   route.matches(scope) and allows anonymous only a PUBLIC_ENDPOINTS allowlist (health, history list/item/thumbnail,
   export txt/pdf/docx, auth status/login/logout); default deny -> 403 JSON. Admin = `Authorization: Bearer <token>`
   or HttpOnly Secure SameSite=Strict cookie holding HMAC(token, "scriptly-admin-session"); hmac.compare_digest.
   Login: GET /auth/login plain HTML form, POST form -> cookie + 303 to "/". GET /auth/status -> {public_mode, can_write}.
   GET /settings should also be admin-only (masked key). Consider hiding `notes` for anonymous readers.
   Test: parametrize over app.routes so every non-allowlisted route returns 403 anonymously.
3. Hardening: app-level FastAPI(max_body_size=1 MiB) (route-level 1 GB on /transcript/jobs overrides it; FastAPI
   0.165 supports both); fix error_handlers 413 message (currently always says "file larger than upload limit");
   in-memory per-IP limiter for failed admin auth and anonymous exports; TrustedHost must add SCRIPTLY_ALLOWED_HOSTS
   (currently only localhost/127.0.0.1, so a public Host header would be rejected); FRONTEND_URL = public origin for
   the cross-site write check; docs/openapi off in public mode.
4. public_server.py: root FastAPI(lifespan=main.lifespan) mounting main.app at /api and frontend/dist at / with SPA
   fallback (mounting is needed: SPA route /settings collides with API GET /settings). Build frontend with
   VITE_API_URL=/api (api.ts already falls back to it; no code change). Security headers on root incl. CSP with
   sha256 of the inline theme script in index.html (compute at startup from dist/index.html).
5. Frontend: hide write UI when can_write is false (Composer, QueueList, ToolsPanel summarize/translate/notes,
   LibraryRail delete + settings link, useSettings call). Keep minimal: another agent redesigns frontend.
6. scripts/seed_demo.py (made-up transcripts), deploy/termux/ (README, run-scriptly.sh, env.example, install steps,
   port 8130, whisper.cpp cmake build + ggml-base-q5_1 model, IMAGEIO_FFMPEG_EXE=$PREFIX/bin/ffmpeg).

## Learned
- Backend runs and all tests pass WITHOUT faster-whisper installed (it was already a lazy import). Local venv:
  backend/.venv (Python 3.14, requirements minus faster-whisper).
- Termux: pip gets no manylinux wheels -> pydantic-core needs `pkg install rust`, pillow needs clang + libjpeg-turbo,
  zlib, freetype; imageio-ffmpeg falls back to IMAGEIO_FFMPEG_EXE / ffmpeg on PATH.
- Undercut uses nginx on 8080 + tunnel; serving the SPA from FastAPI avoids touching shared nginx config.
