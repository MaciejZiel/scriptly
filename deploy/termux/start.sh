#!/data/data/com.termux/files/usr/bin/sh
# Runs Scriptly's public copy (frontend + API under /api) on 127.0.0.1:8130. Called by
# ~/services/run-scriptly.sh, which restarts it when it exits.
set -eu
cd "$(dirname "$0")/../../backend"
exec .venv/bin/uvicorn public_server:app --host 127.0.0.1 --port 8130 --workers 1 \
  --no-server-header --log-level warning
