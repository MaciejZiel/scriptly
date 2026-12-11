"""Load the made-up demo transcripts in demo/ into the library (for a public copy or screenshots).

Run from backend/ with the same environment as the app: `python seed_demo.py`. Running it again
refreshes the same records instead of adding copies. No real people, recordings or channels.
"""

from __future__ import annotations

import json
from pathlib import Path

from bootstrap import migrate_sqlite_schema
from database import Base, SessionLocal, engine
from services.transcript_manager import upsert_transcript_record

DEMO_DIR = Path(__file__).resolve().parent / "demo"


def seed() -> list[str]:
    Base.metadata.create_all(bind=engine)
    migrate_sqlite_schema()
    titles = []
    with SessionLocal() as db:
        for path in sorted(DEMO_DIR.glob("*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            segments = data["segments"]
            record, _ = upsert_transcript_record(
                db,
                {
                    "url": "",
                    "source_type": data["source_type"],
                    "original_filename": data.get("original_filename"),
                    "video_id": f"demo-{path.stem}"[:32],
                    "title": data["title"],
                    "channel": "",
                    "duration": data.get("duration"),
                    "language": data.get("language", "en"),
                    "transcript_json": segments,
                    "transcript_text": " ".join(segment["text"] for segment in segments),
                },
            )
            record.label = data.get("label")
            record.notes = data.get("notes")
            record.summary = data.get("summary")
            db.commit()
            titles.append(record.title)
    return titles


if __name__ == "__main__":
    for title in seed():
        print(f"seeded: {title}")
