from __future__ import annotations

from sqlalchemy.orm import Session

from models import SettingRecord
from utils import is_masked_value, mask_setting_value


DEFAULT_SETTINGS: dict[str, str] = {
    "google_refresh_token": "",
    "summary_provider": "gemini",
    "gemini_api_key": "",
    "huggingface_api_key": "",
    "onboarding_shown": "false",
}

SECRET_SETTING_KEYS = {"google_refresh_token", "gemini_api_key", "huggingface_api_key"}


def seed_default_settings(db: Session) -> None:
    for key, default_value in DEFAULT_SETTINGS.items():
        record = db.get(SettingRecord, key)
        if record is None:
            db.add(SettingRecord(key=key, value=default_value))
    db.commit()


def get_setting(db: Session, key: str, default: str = "") -> str:
    record = db.get(SettingRecord, key)
    return record.value if record else default


def get_all_settings_masked(db: Session) -> dict[str, str]:
    settings: dict[str, str] = {}
    for key, default_value in DEFAULT_SETTINGS.items():
        value = get_setting(db, key, default_value)
        settings[key] = mask_setting_value(value) if key in SECRET_SETTING_KEYS and value else value
    return settings


def update_setting(db: Session, key: str, value: str) -> None:
    record = db.get(SettingRecord, key)
    if record is None:
        record = SettingRecord(key=key, value="")
        db.add(record)

    if key in SECRET_SETTING_KEYS and is_masked_value(value) and record.value:
        return
    if key in SECRET_SETTING_KEYS and record.value and "****" in value and value[:4] == record.value[:4]:
        return

    record.value = value
    db.commit()
