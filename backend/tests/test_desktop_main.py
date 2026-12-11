from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest


def test_desktop_backend_bounds_the_graceful_shutdown(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    import uvicorn

    import desktop_main

    seen: dict[str, Any] = {}
    monkeypatch.setattr(uvicorn, "run", lambda _app, **kwargs: seen.update(kwargs))
    monkeypatch.setenv("APP_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("BACKEND_PORT", "8765")

    desktop_main.main()

    assert seen["host"] == "127.0.0.1"
    assert seen["port"] == 8765
    assert 0 < seen["timeout_graceful_shutdown"] <= 10
