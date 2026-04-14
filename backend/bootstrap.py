from __future__ import annotations

from pathlib import Path

from sqlalchemy import text

from config import get_settings
from database import engine


def ensure_media_storage_dir() -> None:
    settings = get_settings()
    Path(settings.media_storage_dir).mkdir(parents=True, exist_ok=True)


def migrate_sqlite_schema() -> None:
    statements = {
        "source_type": "ALTER TABLE transcripts ADD COLUMN source_type VARCHAR(16) NOT NULL DEFAULT 'youtube'",
        "original_filename": "ALTER TABLE transcripts ADD COLUMN original_filename TEXT",
    }

    with engine.begin() as connection:
        inspector_rows = connection.execute(text("PRAGMA table_info(transcripts)")).mappings().all()
        if not inspector_rows:
            return

        existing_columns = {row["name"] for row in inspector_rows}

        for column_name, statement in statements.items():
            if column_name not in existing_columns:
                connection.execute(text(statement))
