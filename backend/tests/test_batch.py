from __future__ import annotations

import asyncio

import pytest
from fastapi.testclient import TestClient

import routers.transcript as transcript_router


def fake_payload(url: str) -> dict[str, object]:
    video_id = url.rsplit("=", 1)[-1]
    return {
        "url": url,
        "source_type": "youtube",
        "original_filename": None,
        "video_id": video_id,
        "title": f"Video {video_id}",
        "channel": "Channel",
        "thumbnail_blob": None,
        "duration": 10,
        "language": "en",
        "transcript_json": [{"text": "hi", "start": 0.0, "duration": 1.0}],
        "transcript_text": "hi",
        "video_published_at": None,
    }


@pytest.fixture
def concurrency(monkeypatch: pytest.MonkeyPatch) -> dict[str, int]:
    stats = {"running": 0, "peak": 0, "calls": 0}

    async def slow_fetch(url: str) -> dict[str, object]:
        stats["calls"] += 1
        stats["running"] += 1
        stats["peak"] = max(stats["peak"], stats["running"])
        await asyncio.sleep(0.01)
        stats["running"] -= 1
        return fake_payload(url)

    monkeypatch.setattr(transcript_router, "fetch_remote_transcript_payload", slow_fetch)
    return stats


def test_batch_limits_parallel_fetches(client: TestClient, concurrency: dict[str, int]) -> None:
    urls = [f"https://www.youtube.com/watch?v=vid{i:08d}" for i in range(10)]

    response = client.post("/transcript/batch", json={"urls": urls})

    assert [item["status"] for item in response.json()] == ["success"] * 10
    assert concurrency["peak"] <= transcript_router.MAX_PARALLEL_FETCHES


def test_batch_dedupes_urls_and_reports_each_once(client: TestClient, concurrency: dict[str, int]) -> None:
    url = "https://www.youtube.com/watch?v=vid00000001"

    response = client.post("/transcript/batch", json={"urls": [url, f"  {url} ", "", url]})

    assert [item["url"] for item in response.json()] == [url]
    assert concurrency["calls"] == 1


def test_url_locks_are_released_after_use(concurrency: dict[str, int]) -> None:
    url = "https://www.youtube.com/watch?v=vid00000001"

    async def run() -> None:
        await asyncio.gather(transcript_router._fetch_single(url), transcript_router._fetch_single(url))

    asyncio.run(run())

    assert transcript_router._URL_LOCKS == {}


def test_invalid_url_comes_back_as_an_error_item(client: TestClient) -> None:
    response = client.post("/transcript/batch", json={"urls": ["https://example.com/watch?v=x"]})

    [item] = response.json()
    assert item["status"] == "error"
    assert item["error_type"] == "InvalidURLError"
    assert item["url"] == "https://example.com/watch?v=x"


def test_batch_says_whether_the_video_was_already_saved(client: TestClient, concurrency: dict[str, int]) -> None:
    url = "https://www.youtube.com/watch?v=vid00000001"

    first = client.post("/transcript/batch", json={"urls": [url]}).json()[0]
    second = client.post("/transcript/batch", json={"urls": [url]}).json()[0]

    assert first["already_saved"] is False
    assert second["already_saved"] is True
    assert second["id"] == first["id"]
