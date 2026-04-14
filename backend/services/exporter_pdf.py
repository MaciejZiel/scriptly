from __future__ import annotations

from datetime import datetime
from io import BytesIO

from exceptions import ExportError
from utils import format_duration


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
    try:
        from PIL import Image as PILImage
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.utils import ImageReader
        from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    except ImportError as exc:
        raise ExportError("PDF export dependencies are not installed.", details=str(exc)) from exc

    buffer = BytesIO()

    try:
        doc = SimpleDocTemplate(
            buffer,
            pagesize=A4,
            rightMargin=40,
            leftMargin=40,
            topMargin=30,
            bottomMargin=30,
        )
        styles = getSampleStyleSheet()
        title_style = styles["Heading1"]
        title_style.fontName = "Helvetica-Bold"
        title_style.textColor = colors.HexColor("#101418")

        meta_style = ParagraphStyle(
            "Meta",
            parent=styles["BodyText"],
            fontName="Helvetica",
            textColor=colors.HexColor("#4A5565"),
            leading=16,
        )
        body_style = ParagraphStyle(
            "TranscriptBody",
            parent=styles["BodyText"],
            fontName="Helvetica",
            leading=16,
            spaceAfter=8,
        )

        story = []
        header = Table(
            [["Scriptly", datetime.now().strftime("%Y-%m-%d %H:%M")]],
            colWidths=[280, 180],
        )
        header.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#111827")),
                    ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
                    ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 11),
                    ("LEFTPADDING", (0, 0), (-1, -1), 16),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 16),
                    ("TOPPADDING", (0, 0), (-1, -1), 12),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
                    ("ALIGN", (1, 0), (1, 0), "RIGHT"),
                ]
            )
        )
        story.append(header)
        story.append(Spacer(1, 18))

        if thumbnail_blob:
            image = PILImage.open(BytesIO(thumbnail_blob))
            image.thumbnail((400, 220))
            image_reader = ImageReader(image)
            story.append(Image(image_reader, width=image.width, height=image.height))
            story.append(Spacer(1, 18))

        story.append(Paragraph(title, title_style))
        story.append(
            Paragraph(
                f"{channel}<br/>Duration: {format_duration(duration)}<br/>Published: "
                f"{video_published_at.strftime('%Y-%m-%d') if video_published_at else 'Unknown'}<br/>"
                f"Fetched: {created_at.strftime('%Y-%m-%d %H:%M')}",
                meta_style,
            )
        )
        story.append(Spacer(1, 14))
        story.append(
            Table(
                [[""]],
                colWidths=[460],
                style=TableStyle([("LINEBELOW", (0, 0), (-1, -1), 1, colors.HexColor("#CBD5E1"))]),
            )
        )
        story.append(Spacer(1, 14))

        for paragraph in body_text.split("\n"):
            if paragraph.strip():
                safe_text = (
                    paragraph.replace("&", "&amp;")
                    .replace("<", "&lt;")
                    .replace(">", "&gt;")
                )
                story.append(Paragraph(safe_text, body_style))

        doc.build(story)
    except Exception as exc:
        raise ExportError("PDF generation failed.", details=str(exc)) from exc

    return buffer.getvalue()
