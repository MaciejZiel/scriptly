"""Who may change things when Scriptly runs as a public site.

With SCRIPTLY_PUBLIC on, anonymous visitors may only read: the routes in PUBLIC_ROUTES. Every
other route (uploads, YouTube fetching, edits, deletes, translation, summaries, settings) needs
the admin token, sent as `Authorization: Bearer <token>` or as the session cookie that
/auth/login sets. The check runs as middleware, before FastAPI reads a request body, so an
anonymous upload is refused before a byte of it is stored. Routes not listed are denied by
default, so a new write route cannot be left open by accident. Paths are matched here rather
than through the router, which in FastAPI 0.165 nests included routers behind private types.
"""

from __future__ import annotations

import collections
import hashlib
import hmac
import ipaddress
import re
import threading
import time

from fastapi import Request
from fastapi.responses import JSONResponse

from config import get_settings

ADMIN_COOKIE = "scriptly_admin"

# (method, route path) pairs open to anonymous visitors in public mode. HEAD follows GET.
PUBLIC_ROUTES: frozenset[tuple[str, str]] = frozenset(
    {
        ("GET", "/health"),
        ("GET", "/history"),
        ("GET", "/history/{transcript_id}"),
        ("GET", "/history/{transcript_id}/thumbnail"),
        ("POST", "/export/txt"),
        ("POST", "/export/pdf"),
        ("POST", "/export/docx"),
        ("GET", "/auth/status"),
        ("GET", "/auth/login"),
        ("POST", "/auth/login"),
        ("POST", "/auth/logout"),
    }
)

_LOGIN_WINDOW_SECONDS = 15 * 60
_LOGIN_MAX_FAILURES = 10
_failures: dict[str, collections.deque[float]] = {}
_failures_lock = threading.Lock()


def _token() -> str:
    return get_settings().admin_token.get_secret_value()


def session_value(token: str) -> str:
    """The cookie value for a token: a MAC of it, so the cookie never holds the token itself."""
    return hmac.new(token.encode(), b"scriptly-admin-session", hashlib.sha256).hexdigest()


def token_matches(candidate: str) -> bool:
    token = _token()
    return bool(token) and hmac.compare_digest(candidate.encode(), token.encode())


def is_admin(request: Request) -> bool:
    """True outside public mode; in public mode, only with the admin token or its cookie."""
    if not get_settings().public_mode:
        return True
    token = _token()
    if not token:
        return False
    authorization = request.headers.get("authorization", "")
    scheme, _, credentials = authorization.partition(" ")
    if scheme.lower() == "bearer" and token_matches(credentials.strip()):
        return True
    cookie = request.cookies.get(ADMIN_COOKIE, "")
    return bool(cookie) and hmac.compare_digest(cookie.encode(), session_value(token).encode())


def client_ip(request: Request) -> str:
    """The visitor's address. The configured proxy header is trusted only from loopback, where
    the tunnel or proxy in front of the app connects from."""
    peer = request.client.host if request.client else ""
    header = get_settings().client_ip_header.strip()
    if header:
        try:
            from_loopback = ipaddress.ip_address(peer).is_loopback
        except ValueError:
            from_loopback = False
        forwarded = request.headers.get(header, "").strip()
        if from_loopback and forwarded:
            return forwarded
    return peer or "unknown"


def login_blocked(ip: str) -> bool:
    now = time.monotonic()
    with _failures_lock:
        attempts = _failures.get(ip)
        if attempts is None:
            return False
        while attempts and now - attempts[0] > _LOGIN_WINDOW_SECONDS:
            attempts.popleft()
        if not attempts:
            del _failures[ip]
            return False
        return len(attempts) >= _LOGIN_MAX_FAILURES


_MAX_TRACKED_ADDRESSES = 10_000


def record_login_failure(ip: str) -> None:
    now = time.monotonic()
    with _failures_lock:
        if ip not in _failures and len(_failures) >= _MAX_TRACKED_ADDRESSES:
            # Many addresses guessing at once: forget the ones whose window has passed, so the
            # table cannot grow without bound.
            for stale in [key for key, attempts in _failures.items() if now - attempts[-1] > _LOGIN_WINDOW_SECONDS]:
                del _failures[stale]
        _failures.setdefault(ip, collections.deque(maxlen=_LOGIN_MAX_FAILURES)).append(now)


def reset_login_failures() -> None:
    with _failures_lock:
        _failures.clear()


_PARAMETER = re.compile(r"\\\{[^}]+\\\}")
_PUBLIC_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (method, re.compile(_PARAMETER.sub(r"[^/]+", re.escape(path)) + "/?")) for method, path in sorted(PUBLIC_ROUTES)
)


def _app_path(request: Request) -> str:
    """The path inside this app, also when it is mounted under a prefix such as /api."""
    path: str = request.scope["path"]
    root: str = request.scope.get("root_path", "")
    return path[len(root) :] if root and path.startswith(root) else path


def allowed_anonymously(method: str, path: str) -> bool:
    if method == "OPTIONS":
        return True  # CORS preflight: no body, changes nothing
    method = "GET" if method == "HEAD" else method
    return any(method == allowed and pattern.fullmatch(path) for allowed, pattern in _PUBLIC_PATTERNS)


async def require_admin_for_writes(request: Request, call_next):
    if (
        get_settings().public_mode
        and not allowed_anonymously(request.method, _app_path(request))
        and not is_admin(request)
    ):
        return JSONResponse(
            status_code=403,
            content={
                "error_type": "ReadOnlyError",
                "message": "This is a public, read-only copy of Scriptly. Sign in as the owner to change anything.",
                "details": "",
            },
        )
    return await call_next(request)
