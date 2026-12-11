from __future__ import annotations

from fastapi.testclient import TestClient

import seed_demo


def test_seeds_the_demo_library_once(client: TestClient) -> None:
    assert seed_demo.seed() == ["Seminar: urban heat islands"]
    seed_demo.seed()

    items = client.get("/history").json()
    assert [item["title"] for item in items] == ["Seminar: urban heat islands"]
    record = client.get(f"/history/{items[0]['id']}").json()
    assert record["summary"] and record["notes"] and record["label"] == "thesis"
    assert len(record["transcript_json"]) == 86
