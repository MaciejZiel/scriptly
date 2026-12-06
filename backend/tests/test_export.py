from __future__ import annotations

from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

POLISH_TITLE = "Zażółć gęślą jaźń: część 2"


@pytest.mark.parametrize("kind", ["txt", "pdf", "docx"])
def test_export_with_polish_title_sets_ascii_and_utf8_filenames(client: TestClient, make_transcript, kind: str) -> None:
    record = make_transcript(title=POLISH_TITLE)

    response = client.post(f"/export/{kind}", json={"id": record.id})

    assert response.status_code == 200
    disposition = response.headers["content-disposition"]
    disposition.encode("latin-1")  # headers must be encodable, or Starlette raises
    assert f'filename="zazolc-gesla-jazn-czesc-2.{kind}"' in disposition
    assert f"filename*=UTF-8''{quote(f'zażółć-gęślą-jaźń-część-2.{kind}')}" in disposition


def test_export_falls_back_to_a_generic_name(client: TestClient, make_transcript) -> None:
    record = make_transcript(title="日本語のタイトル")

    response = client.post("/export/txt", json={"id": record.id})

    assert response.status_code == 200
    assert 'filename="transcript.txt"' in response.headers["content-disposition"]


def test_export_missing_transcript_is_404(client: TestClient) -> None:
    response = client.post("/export/pdf", json={"id": 12345})

    assert response.status_code == 404
