from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
from schemas import SettingsPatchRequest, SettingsResponse
from settings_service import get_all_settings_masked, update_setting


router = APIRouter(tags=["settings"])


@router.get("/settings", response_model=SettingsResponse)
async def get_settings_view(db: Session = Depends(get_db)) -> SettingsResponse:
    return SettingsResponse(settings=get_all_settings_masked(db))


@router.patch("/settings", response_model=SettingsResponse)
async def patch_setting(payload: SettingsPatchRequest, db: Session = Depends(get_db)) -> SettingsResponse:
    update_setting(db, payload.key, payload.value, allow_clear=payload.allow_clear)
    return SettingsResponse(settings=get_all_settings_masked(db))
