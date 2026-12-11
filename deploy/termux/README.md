# Public copy on a Termux server

How the public, read-only copy of Scriptly runs on an Android phone with Termux, behind nginx and
a Cloudflare tunnel. Visitors can browse, search, read and export the library. Everything else
(transcribing, YouTube links, edits, deletes, translation, summaries, settings) needs the owner
token from `backend/.env`; sign in at `/api/auth/login`.

faster-whisper cannot be installed there (no ctranslate2 or onnxruntime wheels for Android), so
the server transcribes with [whisper.cpp](https://github.com/ggml-org/whisper.cpp)
(`SCRIPTLY_ENGINE=whisper-cpp`).

## Once

```sh
pkg install git python clang cmake rust ffmpeg libjpeg-turbo zlib freetype openssl
git clone https://github.com/MaciejZiel/scriptly ~/scriptly

# whisper.cpp and a small quantized model (about 60 MB)
git clone --depth 1 https://github.com/ggml-org/whisper.cpp ~/whisper.cpp
cmake -S ~/whisper.cpp -B ~/whisper.cpp/build -DCMAKE_BUILD_TYPE=Release -DWHISPER_SDL2=OFF
cmake --build ~/whisper.cpp/build -j4 --target whisper-cli
sh ~/whisper.cpp/models/download-ggml-model.sh base-q5_1

# Backend, without faster-whisper. pydantic-core and pillow compile from source here.
cd ~/scriptly/backend
python -m venv .venv
grep -v '^faster-whisper' requirements.txt | .venv/bin/pip install -r /dev/stdin

cp ../deploy/termux/env.example .env      # then set SCRIPTLY_ADMIN_TOKEN
mkdir -p ~/scriptly-data
.venv/bin/python seed_demo.py              # optional: the made-up demo transcript
```

The frontend is built on a laptop (Node and Vite are heavy on the phone) and copied over:

```sh
cd frontend && VITE_API_URL=/api npm run build
tar czf - -C dist . | ssh <server> 'rm -rf ~/scriptly/frontend-dist && mkdir -p ~/scriptly/frontend-dist && tar xzf - -C ~/scriptly/frontend-dist'
```

Then:

1. `cp ~/scriptly/deploy/termux/run-scriptly.sh ~/services/` and start it the way the other
   services start (Termux:Boot).
2. `cp ~/scriptly/deploy/termux/scriptly.conf $PREFIX/etc/nginx/`, add
   `include scriptly.conf;` to the `http` block of `nginx.conf`, `nginx -t && nginx -s reload`.
3. In Cloudflare Zero Trust, add the public hostname `scriptly.maciejzielinski.dev` to the
   tunnel, pointing at `http://127.0.0.1:8080`.

## Updates

```sh
cd ~/scriptly && git pull --ff-only
grep -v '^faster-whisper' backend/requirements.txt | backend/.venv/bin/pip install -r /dev/stdin
```

Rebuild and copy the frontend as above, then restart: find the process with
`pgrep -af 'uvicorn public_server'` and kill that PID; the supervisor starts it again in 5 s.

## Checks

```sh
curl -s http://127.0.0.1:8130/api/health
curl -s http://127.0.0.1:8130/api/auth/status      # {"public_mode":true,"can_write":false}
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8130/api/settings   # 403
```
