from __future__ import annotations

import asyncio

from exceptions import ExportError, NoApiKeyError


def _chunk_text(text: str, limit: int = 1900) -> list[str]:
    chunks: list[str] = []
    remaining = text.strip()
    while remaining:
        chunks.append(remaining[:limit])
        remaining = remaining[limit:]
    return chunks or [""]


def _export_to_notion_sync(title: str, transcript_text: str, api_key: str) -> dict[str, str | None]:
    if not api_key:
        raise NoApiKeyError("API key required. Go to Settings to add it.")

    try:
        from notion_client import Client
    except ImportError as exc:
        raise ExportError("notion-client is not installed.", details=str(exc)) from exc

    try:
        client = Client(auth=api_key)
        page = client.pages.create(
            parent={"type": "workspace", "workspace": True},
            properties={
                "title": {
                    "title": [{"type": "text", "text": {"content": title[:200]}}],
                }
            },
            children=[
                {
                    "object": "block",
                    "type": "paragraph",
                    "paragraph": {
                        "rich_text": [{"type": "text", "text": {"content": chunk}}],
                    },
                }
                for chunk in _chunk_text(transcript_text)
            ],
        )
        return {"page_id": page["id"], "url": page.get("url")}
    except Exception as exc:
        raise ExportError("Notion export failed.", details=str(exc)) from exc


async def export_to_notion(title: str, transcript_text: str, api_key: str) -> dict[str, str | None]:
    return await asyncio.to_thread(_export_to_notion_sync, title, transcript_text, api_key)
