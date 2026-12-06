from __future__ import annotations

from datetime import datetime

from services.exporter_pdf import build_pdf_export


def build(**overrides: object) -> bytes:
    values: dict[str, object] = {
        "title": "Plain title",
        "channel": "Channel",
        "duration": 125,
        "video_published_at": None,
        "created_at": datetime(2026, 12, 1, 12, 0),
        "body_text": "[00:00] First line.",
        "thumbnail_blob": None,
    }
    values.update(overrides)
    return build_pdf_export(**values)  # type: ignore[arg-type]


def test_pdf_embeds_a_font_with_polish_glyphs() -> None:
    pdf = build(title="Zażółć gęślą jaźń", body_text="[00:00] Łódź, źdźbło, gęś.")

    assert pdf.startswith(b"%PDF")
    # The base-14 Helvetica has no ż/ł/ź; those came out as blank boxes.
    assert b"DejaVuSans" in pdf


def test_markup_characters_in_title_and_channel_are_escaped() -> None:
    # reportlab parses Paragraph text as mini-HTML; an unknown or unclosed tag aborts the build.
    pdf = build(title="Why <script> tags break things", channel="R&D <live>")

    assert pdf.startswith(b"%PDF")


def test_youtube_thumbnail_is_drawn_into_the_pdf() -> None:
    from io import BytesIO

    from PIL import Image

    jpeg = BytesIO()
    Image.new("RGB", (480, 270), (20, 40, 60)).save(jpeg, "JPEG")

    pdf = build(thumbnail_blob=jpeg.getvalue())

    assert pdf.startswith(b"%PDF")
    assert b"/Subtype /Image" in pdf


def test_a_broken_thumbnail_does_not_stop_the_export() -> None:
    assert build(thumbnail_blob=b"not an image").startswith(b"%PDF")
