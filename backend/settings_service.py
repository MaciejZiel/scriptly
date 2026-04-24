from __future__ import annotations

from sqlalchemy.orm import Session

from models import SettingRecord
from utils import is_masked_value, mask_setting_value


DEFAULT_SETTINGS: dict[str, str] = {
    "gemini_api_key": "",
    "onboarding_shown": "false",
}

SECRET_SETTING_KEYS = {"gemini_api_key"}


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


def update_setting(db: Session, key: str, value: str, *, allow_clear: bool = False) -> None:
    """Persist a setting.

    Safety rules for secret keys (e.g. API tokens):
    - An empty `value` is ignored unless `allow_clear=True`, so a misclick with an empty
      input cannot wipe a saved key.
    - If the value looks like the masked representation returned by the API, it is ignored
      (the client is echoing back what we already store).
    """
    record = db.get(SettingRecord, key)

    if key in SECRET_SETTING_KEYS:
        has_existing_value = bool(record and record.value)
        if not value and has_existing_value and not allow_clear:
            return
        if has_existing_value and is_masked_value(value):
            return
        if has_existing_value and "****" in value and record is not None and value[:4] == record.value[:4]:
            return

    if record is None:
        record = SettingRecord(key=key, value="")
        db.add(record)

    record.value = value
    db.commit()
