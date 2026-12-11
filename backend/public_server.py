"""One process for a public deployment: the built frontend at / and the API under /api.

Run with `uvicorn public_server:app --host 127.0.0.1 --port 8130` from backend/, with
SCRIPTLY_FRONTEND_DIR pointing at frontend/dist (built with VITE_API_URL=/api). The API has to sit
under a prefix because some frontend routes (/settings) share a path with API routes.
"""

from __future__ import annotations

import base64
import hashlib
import re
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, Response

import main
from config import get_settings

_INLINE_SCRIPT = re.compile(r"<script>(.*?)</script>", re.DOTALL)


def _frontend_dir() -> Path:
    configured = get_settings().frontend_dir.strip()
    if not configured:
        raise RuntimeError("Set SCRIPTLY_FRONTEND_DIR to the built frontend (frontend/dist).")
    directory = Path(configured).expanduser().resolve()
    if not (directory / "index.html").is_file():
        raise RuntimeError(f"No index.html in {directory}; build the frontend first.")
    return directory


def content_security_policy(index_html: str) -> str:
    """CSP for the page. The theme script in index.html runs before the app to avoid a flash of
    the wrong theme; it is allowed by its hash instead of 'unsafe-inline'."""
    hashes = " ".join(
        f"'sha256-{base64.b64encode(hashlib.sha256(body.encode()).digest()).decode()}'"
        for body in _INLINE_SCRIPT.findall(index_html)
    )
    return "; ".join(
        [
            "default-src 'self'",
            f"script-src 'self' {hashes}".strip(),
            # React sets style attributes (spine widths, progress), which CSP counts as inline.
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https://i.ytimg.com https://img.youtube.com",
            "font-src 'self'",
            "connect-src 'self'",
            "object-src 'none'",
            "base-uri 'none'",
            "form-action 'self'",
            "frame-ancestors 'none'",
        ]
    )


def create_app(frontend_dir: Path | None = None) -> FastAPI:
    root = frontend_dir or _frontend_dir()
    index_html = (root / "index.html").read_text(encoding="utf-8")
    csp = content_security_policy(index_html)

    app = FastAPI(lifespan=main.lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response: Response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if response.headers.get("content-type", "").startswith("text/html"):
            response.headers["Content-Security-Policy"] = csp
        return response

    app.mount("/api", main.app)

    @app.get("/{path:path}", include_in_schema=False)
    async def frontend(path: str) -> Response:
        if path:
            candidate = (root / path).resolve()
            if candidate.is_relative_to(root) and candidate.is_file():
                immutable = candidate.parent.name == "assets"
                headers = {"Cache-Control": "public, max-age=31536000, immutable" if immutable else "no-cache"}
                return FileResponse(candidate, headers=headers)
            if Path(path).suffix:
                raise HTTPException(status_code=404)
        # Client-side route: the app decides what to show.
        return HTMLResponse(index_html, headers={"Cache-Control": "no-cache"})

    return app


def __getattr__(name: str) -> FastAPI:
    # Built on first access so that importing this module (tests, tooling) needs no build.
    if name == "app":
        built = create_app()
        globals()["app"] = built
        return built
    raise AttributeError(name)
