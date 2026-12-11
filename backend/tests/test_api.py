from __future__ import annotations

from fastapi.testclient import TestClient


def test_health(client: TestClient) -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_history_lists_newest_first_without_inline_thumbnails(client: TestClient, make_transcript) -> None:
    from datetime import datetime

    make_transcript(title="Older", created_at=datetime(2026, 1, 1))
    make_transcript(title="Newer", created_at=datetime(2026, 6, 1), thumbnail_blob=b"\xff\xd8jpeg")

    items = client.get("/history").json()

    assert [item["title"] for item in items] == ["Newer", "Older"]
    assert items[0]["has_thumbnail"] is True
    assert "thumbnail_base64" not in items[0]
    assert items[1]["has_thumbnail"] is False


def test_history_search_matches_title_channel_and_label(client: TestClient, make_transcript) -> None:
    make_transcript(title="Sourdough basics")
    make_transcript(title="Other", channel="Bread channel")
    make_transcript(title="Unrelated", label="bread")
    make_transcript(title="Nothing here")

    titles = {item["title"] for item in client.get("/history", params={"search": "bread"}).json()}

    assert titles == {"Other", "Unrelated"}


def test_history_search_treats_percent_and_underscore_as_text(client: TestClient, make_transcript) -> None:
    make_transcript(title="50% off")
    make_transcript(title="snake_case")
    make_transcript(title="Plain title")

    def titles(search: str) -> set[str]:
        return {item["title"] for item in client.get("/history", params={"search": search}).json()}

    assert titles("%") == {"50% off"}
    assert titles("_") == {"snake_case"}


def test_history_detail_points_to_the_thumbnail_endpoint(client: TestClient, make_transcript) -> None:
    with_thumb = make_transcript(thumbnail_blob=b"\xff\xd8jpeg")
    without_thumb = make_transcript()

    detail = client.get(f"/history/{with_thumb.id}").json()

    assert detail["has_thumbnail"] is True
    assert "thumbnail_base64" not in detail
    assert client.get(f"/history/{without_thumb.id}").json()["has_thumbnail"] is False


def test_history_detail_and_missing_item(client: TestClient, make_transcript) -> None:
    record = make_transcript()

    detail = client.get(f"/history/{record.id}")
    missing = client.get("/history/9999")

    assert detail.status_code == 200
    assert detail.json()["transcript_json"][0]["text"] == "First line."
    assert missing.status_code == 404
    assert missing.json()["error_type"] == "NotFoundError"


def test_history_patch_trims_label_and_keeps_notes(client: TestClient, make_transcript) -> None:
    record = make_transcript()

    response = client.patch(f"/history/{record.id}", json={"label": "  work  ", "notes": "check 03:10"})

    assert response.status_code == 200
    assert response.json()["label"] == "work"
    assert response.json()["notes"] == "check 03:10"


def test_history_delete_is_idempotent(client: TestClient, make_transcript) -> None:
    record = make_transcript()

    assert client.delete(f"/history/{record.id}").json() == {"deleted": True}
    assert client.delete(f"/history/{record.id}").json() == {"deleted": True}
    assert client.get("/history").json() == []


def test_thumbnail_endpoint(client: TestClient, make_transcript) -> None:
    with_thumb = make_transcript(thumbnail_blob=b"\xff\xd8jpeg")
    without_thumb = make_transcript()

    response = client.get(f"/history/{with_thumb.id}/thumbnail")
    assert response.content == b"\xff\xd8jpeg"
    assert response.headers["content-type"] == "image/jpeg"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert client.get(f"/history/{without_thumb.id}/thumbnail").status_code == 404


def test_webp_thumbnails_are_served_as_webp(client: TestClient, make_transcript) -> None:
    # yt-dlp often picks YouTube's .webp thumbnail.
    record = make_transcript(thumbnail_blob=b"RIFF\x10\x00\x00\x00WEBPVP8 ")

    assert client.get(f"/history/{record.id}/thumbnail").headers["content-type"] == "image/webp"


def test_settings_mask_the_gemini_key(client: TestClient) -> None:
    client.patch("/settings", json={"key": "gemini_api_key", "value": "AIzaSecretValue123"})

    settings = client.get("/settings").json()["settings"]

    assert settings["gemini_api_key"] == "AIza****"


def test_settings_ignore_empty_key_unless_clear_is_explicit(client: TestClient) -> None:
    client.patch("/settings", json={"key": "gemini_api_key", "value": "AIzaSecretValue123"})

    client.patch("/settings", json={"key": "gemini_api_key", "value": ""})
    assert client.get("/settings").json()["settings"]["gemini_api_key"] == "AIza****"

    client.patch("/settings", json={"key": "gemini_api_key", "value": "", "allow_clear": True})
    assert client.get("/settings").json()["settings"]["gemini_api_key"] == ""


def test_translate_rejects_wrong_source_language(client: TestClient, make_transcript) -> None:
    record = make_transcript(language="de")

    response = client.post("/translate", json={"id": record.id, "direction": "en_to_pl"})

    assert response.status_code == 400
    assert response.json()["error_type"] == "UnsupportedLanguageError"


def test_export_txt_with_and_without_timestamps(client: TestClient, make_transcript) -> None:
    record = make_transcript(title="Plain title")

    with_ts = client.post("/export/txt", json={"id": record.id, "include_timestamps": True})
    without_ts = client.post("/export/txt", json={"id": record.id, "include_timestamps": False})

    assert with_ts.status_code == 200
    assert with_ts.text == "[00:00] First line.\n[00:02] Second line."
    assert without_ts.text == "First line.\nSecond line."
    assert 'filename="plain-title.txt"' in with_ts.headers["content-disposition"]


def test_thumbnail_is_revalidated_not_cached_forever(client: TestClient, make_transcript) -> None:
    # SQLite reuses the highest row id after a delete, so /history/{id}/thumbnail can point
    # at a different video later. An "immutable" cache entry would keep the old picture.
    record = make_transcript(thumbnail_blob=b"\xff\xd8jpeg")

    first = client.get(f"/history/{record.id}/thumbnail")
    again = client.get(f"/history/{record.id}/thumbnail", headers={"If-None-Match": first.headers["etag"]})

    assert "immutable" not in first.headers["cache-control"]
    assert again.status_code == 304


def test_settings_reject_unknown_keys(client: TestClient) -> None:
    response = client.patch("/settings", json={"key": "something_else", "value": "x"})

    assert response.status_code == 422
    assert "something_else" not in client.get("/settings").json()["settings"]


def test_requests_for_other_host_names_are_refused(client: TestClient) -> None:
    # A page on attacker.example can rebind its DNS name to 127.0.0.1 and then talk to the
    # API as same-origin, using the saved Gemini key and reading transcripts. The Host header
    # still says attacker.example, so refusing unknown hosts closes that door.
    assert client.get("/health", headers={"host": "attacker.example:8000"}).status_code == 400
    assert client.get("/health", headers={"host": "127.0.0.1:8000"}).status_code == 200


def test_state_changing_requests_from_other_sites_are_refused(client: TestClient) -> None:
    # A form on any website can POST multipart to 127.0.0.1 without a CORS preflight, which
    # would start Whisper or change settings. Browsers always send Origin on such requests.
    body = {"key": "gemini_api_key", "value": "AIzaSecretValue123"}

    refused = client.patch("/settings", json=body, headers={"origin": "https://evil.example"})
    allowed = client.patch("/settings", json=body, headers={"origin": "http://localhost:5173"})
    no_origin = client.patch("/settings", json=body)

    assert refused.status_code == 403
    assert allowed.status_code == 200
    assert no_origin.status_code == 200
    assert client.get("/health", headers={"origin": "https://evil.example"}).status_code == 200
