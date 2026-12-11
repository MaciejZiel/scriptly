from __future__ import annotations

import base64
import hashlib
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import access
import public_server
import routers.auth as auth_router
from config import Settings

THEME_SCRIPT = "document.documentElement.dataset.theme='dark';"


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app-abc123.js").write_text("console.log(1)", encoding="utf-8")
    (tmp_path / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    (tmp_path / "index.html").write_text(
        f"<!doctype html><html><head><script>{THEME_SCRIPT}</script></head><body><div id=root></div></body></html>",
        encoding="utf-8",
    )
    (tmp_path.parent / "secret.txt").write_text("nope", encoding="utf-8")
    return tmp_path


@pytest.fixture
def site(dist: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    settings = Settings(SCRIPTLY_PUBLIC=True, SCRIPTLY_ADMIN_TOKEN="t" * 32)  # type: ignore[call-arg]
    monkeypatch.setattr(access, "get_settings", lambda: settings)
    monkeypatch.setattr(auth_router, "get_settings", lambda: settings)
    with TestClient(public_server.create_app(dist), base_url="http://localhost") as client:
        yield client


def test_serves_the_app_with_a_hashed_csp(site: TestClient) -> None:
    response = site.get("/")
    assert response.status_code == 200
    assert "<div id=root>" in response.text
    digest = base64.b64encode(hashlib.sha256(THEME_SCRIPT.encode()).digest()).decode()
    csp = response.headers["content-security-policy"]
    assert f"'sha256-{digest}'" in csp
    assert "frame-ancestors 'none'" in csp
    assert "'unsafe-inline'" not in csp.split("script-src", 1)[1].split(";", 1)[0]
    assert response.headers["x-content-type-options"] == "nosniff"


def test_client_routes_fall_back_to_the_app(site: TestClient) -> None:
    assert "<div id=root>" in site.get("/settings").text
    assert "<div id=root>" in site.get("/transcripts/12").text


def test_static_files_and_cache_headers(site: TestClient) -> None:
    asset = site.get("/assets/app-abc123.js")
    assert asset.status_code == 200
    assert "immutable" in asset.headers["cache-control"]
    assert site.get("/favicon.svg").headers["cache-control"] == "no-cache"
    assert site.get("/assets/missing.js").status_code == 404


def test_no_path_traversal(site: TestClient) -> None:
    assert "nope" not in site.get("/../secret.txt").text
    assert "nope" not in site.get("/%2e%2e/secret.txt").text


def test_api_is_under_api_and_read_only(site: TestClient) -> None:
    assert site.get("/api/health").json()["status"] == "ok"
    assert site.get("/api/history").status_code == 200
    assert site.get("/api/settings").status_code == 403
    assert site.post("/api/transcript/batch", json={"urls": []}).status_code == 403
    assert site.get("/api/auth/status").json() == {"public_mode": True, "can_write": False}
