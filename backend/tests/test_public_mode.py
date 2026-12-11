from __future__ import annotations

import re
from collections.abc import Callable, Iterator

import pytest
from fastapi.testclient import TestClient

import access
import routers.auth as auth_router
from config import Settings
from main import app

TOKEN = "correct-horse-battery-staple"


def _concrete(path: str) -> str:
    return re.sub(r"\{[^}]+\}", "1", path)


def _all_routes() -> set[tuple[str, str]]:
    return {(method.upper(), path) for path, item in app.openapi()["paths"].items() for method in item}


def _write_routes() -> list[tuple[str, str]]:
    return sorted(route for route in _all_routes() if route not in access.PUBLIC_ROUTES)


@pytest.fixture
def public(monkeypatch: pytest.MonkeyPatch) -> Iterator[Callable[..., None]]:
    def configure(**overrides: object) -> None:
        values: dict[str, object] = {"SCRIPTLY_PUBLIC": True, "SCRIPTLY_ADMIN_TOKEN": TOKEN, **overrides}
        settings = Settings(**values)  # type: ignore[arg-type]
        monkeypatch.setattr(access, "get_settings", lambda: settings)
        monkeypatch.setattr(auth_router, "get_settings", lambda: settings)

    configure()
    access.reset_login_failures()
    yield configure
    access.reset_login_failures()


def test_every_route_outside_the_allowlist_is_refused_anonymously(public: object, client: TestClient) -> None:
    routes = _write_routes()
    assert ("POST", "/transcript/jobs") in routes
    assert ("PATCH", "/settings") in routes
    for method, path in routes:
        response = client.request(method, _concrete(path), headers={"content-type": "application/json"}, content=b"{}")
        assert response.status_code == 403, (method, path, response.status_code)
        assert response.json()["error_type"] == "ReadOnlyError"


def test_allowlisted_routes_exist(public: object) -> None:
    assert access.PUBLIC_ROUTES <= _all_routes()


def test_anonymous_upload_is_refused_before_the_body_is_read(public: object, client: TestClient) -> None:
    consumed = False

    def body() -> Iterator[bytes]:
        nonlocal consumed
        consumed = True
        yield b"x" * 1024

    response = client.post(
        "/transcript/jobs", content=body(), headers={"content-type": "multipart/form-data; boundary=x"}
    )
    assert response.status_code == 403
    assert not consumed


def test_reading_is_open(public: object, client: TestClient, make_transcript: Callable[..., object]) -> None:
    record = make_transcript()
    assert client.get("/history").status_code == 200
    assert client.get(f"/history/{record.id}").status_code == 200  # type: ignore[attr-defined]
    exported = client.post("/export/txt", json={"id": record.id, "include_timestamps": True})  # type: ignore[attr-defined]
    assert exported.status_code == 200
    assert client.get("/auth/status").json() == {"public_mode": True, "can_write": False}


def test_bearer_token_allows_writes(public: object, client: TestClient, make_transcript: Callable[..., object]) -> None:
    record = make_transcript()
    headers = {"Authorization": f"Bearer {TOKEN}"}
    assert client.get("/settings", headers=headers).status_code == 200
    assert client.delete(f"/history/{record.id}", headers=headers).status_code in (200, 204)  # type: ignore[attr-defined]
    assert client.get("/settings", headers={"Authorization": "Bearer nope"}).status_code == 403


def test_login_sets_a_cookie_that_is_not_the_token(public: object, client: TestClient) -> None:
    response = client.post("/auth/login", data={"token": TOKEN}, follow_redirects=False)
    assert response.status_code == 303
    cookie = response.cookies.get(access.ADMIN_COOKIE)
    assert cookie and TOKEN not in cookie
    set_cookie = response.headers["set-cookie"].lower()
    assert "httponly" in set_cookie and "samesite=strict" in set_cookie and "secure" in set_cookie

    client.cookies.set(access.ADMIN_COOKIE, cookie)
    assert client.get("/auth/status").json()["can_write"] is True
    assert client.get("/settings").status_code == 200


def test_failed_logins_are_limited(public: object, client: TestClient) -> None:
    for _ in range(10):
        assert client.post("/auth/login", data={"token": "wrong"}).status_code == 401
    assert client.post("/auth/login", data={"token": TOKEN}).status_code == 429


def test_without_a_token_nobody_can_write(public: Callable[..., None], client: TestClient) -> None:
    public(SCRIPTLY_ADMIN_TOKEN="")
    assert client.post("/auth/login", data={"token": ""}).status_code in (401, 422)
    assert client.get("/settings", headers={"Authorization": "Bearer "}).status_code == 403


def test_proxy_header_is_trusted_only_from_loopback(public: Callable[..., None], client: TestClient) -> None:
    public(SCRIPTLY_CLIENT_IP_HEADER="CF-Connecting-IP")
    # TestClient connects as "testclient", not loopback: the header must be ignored, so failures
    # from "different" forwarded addresses still add up to one limit.
    for index in range(10):
        client.post("/auth/login", data={"token": "wrong"}, headers={"CF-Connecting-IP": f"203.0.113.{index}"})
    assert (
        client.post("/auth/login", data={"token": TOKEN}, headers={"CF-Connecting-IP": "198.51.100.1"}).status_code
        == 429
    )


def test_local_mode_is_unchanged(client: TestClient) -> None:
    assert client.get("/settings").status_code == 200
    assert client.get("/auth/status").json() == {"public_mode": False, "can_write": True}


def test_small_bodies_only_outside_uploads(client: TestClient) -> None:
    response = client.post("/translate", content=b"x" * (2 * 2**20), headers={"content-type": "application/json"})
    # Starlette's limiter answers before the app (and its JSON error handlers) runs.
    assert response.status_code == 413
