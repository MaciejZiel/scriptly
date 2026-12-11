from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Form, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

import access
from config import get_settings

router = APIRouter(prefix="/auth", tags=["auth"])

_LOGIN_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · Scriptly</title></head>
<body><form method="post"><p><label>Owner token <input type="password" name="token" autocomplete="current-password"
required autofocus></label></p><p><button type="submit">Sign in</button></p></form></body></html>"""


@router.get("/status")
def auth_status(request: Request) -> dict[str, bool]:
    return {"public_mode": get_settings().public_mode, "can_write": access.is_admin(request)}


@router.get("/login", response_class=HTMLResponse)
def login_page() -> HTMLResponse:
    return HTMLResponse(_LOGIN_PAGE)


@router.post("/login")
def login(request: Request, token: Annotated[str, Form(max_length=512)]) -> Response:
    ip = access.client_ip(request)
    if access.login_blocked(ip):
        return JSONResponse(
            status_code=429,
            content={"error_type": "TooManyAttempts", "message": "Too many failed sign-ins. Try later.", "details": ""},
        )
    if not access.token_matches(token):
        access.record_login_failure(ip)
        return JSONResponse(
            status_code=401,
            content={"error_type": "InvalidToken", "message": "That token is not right.", "details": ""},
        )
    response = RedirectResponse("/", status_code=303)
    response.set_cookie(
        access.ADMIN_COOKIE,
        access.session_value(token),
        max_age=30 * 24 * 3600,
        httponly=True,
        secure=get_settings().public_mode,
        samesite="strict",
    )
    return response


@router.post("/logout")
def logout() -> Response:
    response = RedirectResponse("/", status_code=303)
    response.delete_cookie(access.ADMIN_COOKIE, httponly=True, secure=get_settings().public_mode, samesite="strict")
    return response
