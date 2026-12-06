from __future__ import annotations

from datetime import datetime
from functools import cache
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import HRFlowable, Image, Paragraph, SimpleDocTemplate, Spacer

from exceptions import ExportError
from utils import format_duration

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
BODY_FONT = "DejaVuSans"
BOLD_FONT = "DejaVuSans-Bold"


@cache
def _register_fonts() -> None:
    # The PDF base-14 fonts only cover Latin-1, so Polish letters rendered as empty boxes.
    pdfmetrics.registerFont(TTFont(BODY_FONT, str(FONT_DIR / "DejaVuSans.ttf")))
    pdfmetrics.registerFont(TTFont(BOLD_FONT, str(FONT_DIR / "DejaVuSans-Bold.ttf")))


def _styles() -> dict[str, ParagraphStyle]:
    ink = colors.HexColor("#1F1D1A")
    muted = colors.HexColor("#6B655C")
    return {
        "title": ParagraphStyle("Title", fontName=BOLD_FONT, fontSize=17, leading=22, textColor=ink, spaceAfter=6),
        "meta": ParagraphStyle("Meta", fontName=BODY_FONT, fontSize=9.5, leading=14, textColor=muted),
        "body": ParagraphStyle("Body", fontName=BODY_FONT, fontSize=10.5, leading=16, textColor=ink, spaceAfter=6),
    }


def _thumbnail(thumbnail_blob: bytes) -> Image | None:
    try:
        image = PILImage.open(BytesIO(thumbnail_blob))
        image.thumbnail((320, 180))
        resized = BytesIO()
        image.convert("RGB").save(resized, "JPEG", quality=85)
    except OSError:
        return None
    # platypus.Image wants a path or a file object; an ImageReader makes doc.build() fail.
    resized.seek(0)
    return Image(resized, width=image.width, height=image.height, hAlign="LEFT")


def build_pdf_export(
    *,
    title: str,
    channel: str,
    duration: int | None,
    video_published_at: datetime | None,
    created_at: datetime,
    body_text: str,
    thumbnail_blob: bytes | None,
) -> bytes:
    buffer = BytesIO()

    try:
        _register_fonts()
        styles = _styles()
        doc = SimpleDocTemplate(
            buffer,
            pagesize=A4,
            leftMargin=56,
            rightMargin=56,
            topMargin=48,
            bottomMargin=48,
            title=title,
        )

        story: list = []
        if thumbnail_blob and (thumbnail := _thumbnail(thumbnail_blob)) is not None:
            story += [thumbnail, Spacer(1, 14)]

        published = video_published_at.strftime("%Y-%m-%d") if video_published_at else "unknown"
        meta_lines = [
            escape(channel),
            f"Duration {format_duration(duration)} · published {published} · saved {created_at:%Y-%m-%d %H:%M}",
        ]
        # reportlab parses Paragraph text as mini-HTML, so everything user-supplied is escaped.
        story += [
            Paragraph(escape(title), styles["title"]),
            Paragraph("<br/>".join(meta_lines), styles["meta"]),
            Spacer(1, 10),
            HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#D8D2C6")),
            Spacer(1, 12),
        ]
        story += [Paragraph(escape(line), styles["body"]) for line in body_text.split("\n") if line.strip()]

        doc.build(story)
    except Exception as exc:
        raise ExportError("PDF generation failed.", details=str(exc)) from exc

    return buffer.getvalue()
