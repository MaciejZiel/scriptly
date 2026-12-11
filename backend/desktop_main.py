from __future__ import annotations

import json
import os
import socket
from pathlib import Path

from config import resolve_app_data_dir


def _pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        return int(sock.getsockname()[1])


def _sqlite_url(path: Path) -> str:
    return f"sqlite:///{path.resolve().as_posix()}"


def _write_runtime_file(app_data_dir: Path, api_url: str) -> None:
    app_data_dir.mkdir(parents=True, exist_ok=True)
    runtime_file = app_data_dir / "desktop-runtime.json"
    runtime_file.write_text(json.dumps({"apiUrl": api_url}, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> None:
    app_data_dir = resolve_app_data_dir()
    port = int(os.environ.get("BACKEND_PORT") or "0") or _pick_free_port()
    api_url = f"http://127.0.0.1:{port}"

    os.environ["BACKEND_PORT"] = str(port)
    os.environ.setdefault("SCRIPTLY_DESKTOP_MODE", "true")
    os.environ.setdefault("APP_DATA_DIR", str(app_data_dir))
    os.environ.setdefault("DATABASE_URL", _sqlite_url(app_data_dir / "scriptly.db"))
    os.environ.setdefault("MEDIA_STORAGE_DIR", str(app_data_dir / "media"))

    _write_runtime_file(app_data_dir, api_url)

    import uvicorn

    from main import app

    # Open progress streams would otherwise hold the shell's "quit" until they end; after 5 s
    # uvicorn closes them and the lifespan stops the transcription workers.
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="info", timeout_graceful_shutdown=5)


if __name__ == "__main__":
    main()
