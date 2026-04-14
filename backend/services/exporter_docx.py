from __future__ import annotations

from datetime import datetime
from io import BytesIO

from exceptions import ExportError
from utils import format_duration


def build_docx_export(
    *,
    title: str,
    channel: str,
    duration: int | None,
    video_published_at: datetime | None,
    created_at: datetime,
    body_text: str,
) -> bytes:
    try:
        from docx import Document
    except ImportError as exc:
        raise ExportError("DOCX export dependencies are not installed.", details=str(exc)) from exc

    try:
        document = Document()
        document.add_heading(title, level=1)
        document.add_paragraph(
            "\n".join(
                [
                    f"Channel: {channel}",
                    f"Duration: {format_duration(duration)}",
                    f"Published: {video_published_at.strftime('%Y-%m-%d') if video_published_at else 'Unknown'}",
                    f"Fetched: {created_at.strftime('%Y-%m-%d %H:%M')}",
                ]
            )
        )

        for paragraph in body_text.split("\n"):
            document.add_paragraph(paragraph)

        stream = BytesIO()
        document.save(stream)
        return stream.getvalue()
    except Exception as exc:
        raise ExportError("DOCX generation failed.", details=str(exc)) from exc
