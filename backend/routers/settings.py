from __future__ import annotations

from fastapi import APIRouter

from database import DbSession
from schemas import SettingsPatchRequest, SettingsResponse
from settings_service import get_all_settings_masked, update_setting

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("")
def get_settings_view(db: DbSession) -> SettingsResponse:
    return SettingsResponse(settings=get_all_settings_masked(db))


@router.patch("")
def patch_setting(payload: SettingsPatchRequest, db: DbSession) -> SettingsResponse:
    update_setting(db, payload.key, payload.value, allow_clear=payload.allow_clear)
    return SettingsResponse(settings=get_all_settings_masked(db))
