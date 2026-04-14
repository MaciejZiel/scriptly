from __future__ import annotations

import asyncio

from config import get_settings
from exceptions import ExportError, MissingConfigurationError


def _build_flow():
    settings = get_settings()
    if not settings.google_client_id or not settings.google_client_secret:
        raise MissingConfigurationError(
            "Google Docs export needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env."
        )

    try:
        from google_auth_oauthlib.flow import InstalledAppFlow
    except ImportError as exc:
        raise ExportError("Google OAuth dependencies are not installed.", details=str(exc)) from exc

    return InstalledAppFlow.from_client_config(
        {
            "installed": {
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
                "redirect_uris": [settings.google_redirect_uri, "http://localhost"],
            }
        },
        scopes=["https://www.googleapis.com/auth/documents"],
    )


def _export_to_gdocs_sync(title: str, transcript_text: str, refresh_token: str) -> dict[str, str | None]:
    try:
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from googleapiclient.discovery import build
    except ImportError as exc:
        raise ExportError("Google API dependencies are not installed.", details=str(exc)) from exc

    settings = get_settings()

    token_data = None
    if refresh_token:
        token_data = {
            "refresh_token": refresh_token,
            "token_uri": "https://oauth2.googleapis.com/token",
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "scopes": ["https://www.googleapis.com/auth/documents"],
        }

    if token_data is None:
        flow = _build_flow()
        credentials = flow.run_local_server(port=0)
    else:
        credentials = Credentials.from_authorized_user_info(token_data)
        if not credentials.valid:
            credentials.refresh(Request())

    service = build("docs", "v1", credentials=credentials)
    document = service.documents().create(body={"title": title}).execute()
    document_id = document["documentId"]
    service.documents().batchUpdate(
        documentId=document_id,
        body={
            "requests": [
                {
                    "insertText": {
                        "location": {"index": 1},
                        "text": transcript_text,
                    }
                }
            ]
        },
    ).execute()

    return {
        "document_id": document_id,
        "url": f"https://docs.google.com/document/d/{document_id}/edit",
        "refresh_token": credentials.refresh_token or refresh_token,
    }


async def export_to_google_docs(title: str, transcript_text: str, refresh_token: str) -> dict[str, str | None]:
    return await asyncio.to_thread(_export_to_gdocs_sync, title, transcript_text, refresh_token)
