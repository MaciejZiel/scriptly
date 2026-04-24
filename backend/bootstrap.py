from __future__ import annotations

from pathlib import Path

from sqlalchemy import text

from config import get_settings, resolve_app_data_dir
from database import engine


def resolve_media_storage_path() -> Path:
    """
    Returns an absolute path for audio/video storage.

    * In desktop mode (`SCRIPTLY_DESKTOP_MODE=true`), always root under the OS-specific
      per-user app data directory — the bundled backend CWD is not writable and isn't
      stable across launches.
    * In dev/server mode the configured (possibly relative) path is honoured, falling
      back to absolute resolution.
    """

    settings = get_settings()
    configured = Path(settings.media_storage_dir).expanduser()

    if settings.desktop_mode and not configured.is_absolute():
        base = resolve_app_data_dir()
        return base / configured

    if not configured.is_absolute():
        return Path.cwd() / configured
    return configured


def ensure_media_storage_dir() -> None:
    resolve_media_storage_path().mkdir(parents=True, exist_ok=True)


def migrate_sqlite_schema() -> None:
    statements = {
        "source_type": "ALTER TABLE transcripts ADD COLUMN source_type VARCHAR(16) NOT NULL DEFAULT 'youtube'",
        "original_filename": "ALTER TABLE transcripts ADD COLUMN original_filename TEXT",
        "updated_at": "ALTER TABLE transcripts ADD COLUMN updated_at DATETIME",
        "video_published_at": "ALTER TABLE transcripts ADD COLUMN video_published_at DATETIME",
    }

    with engine.begin() as connection:
        inspector_rows = connection.execute(text("PRAGMA table_info(transcripts)")).mappings().all()
        if not inspector_rows:
            return

        existing_columns = {row["name"] for row in inspector_rows}

        for column_name, statement in statements.items():
            if column_name not in existing_columns:
                connection.execute(text(statement))

        final_columns = {row["name"] for row in connection.execute(text("PRAGMA table_info(transcripts)")).mappings().all()}
        if "updated_at" in final_columns:
            connection.execute(text("UPDATE transcripts SET updated_at = created_at WHERE updated_at IS NULL"))
