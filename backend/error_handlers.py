from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from exceptions import ScriptlyError
from services.local_media import MAX_UPLOAD_BYTES

logger = logging.getLogger(__name__)


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(ScriptlyError)
    async def handle_scriptly_error(_: Request, exc: ScriptlyError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error_type": exc.error_type,
                "message": exc.message,
                "details": exc.details,
            },
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(request: Request, exc: StarletteHTTPException):
        # The request body limit stops an upload mid-stream with a bare 413; give it the shape
        # (and the message) every other Scriptly error has.
        if exc.status_code == 413:
            return JSONResponse(
                status_code=413,
                content={
                    "error_type": "FileTooLargeError",
                    "message": f"The file is larger than the {MAX_UPLOAD_BYTES // 2**20} MB upload limit.",
                    "details": "",
                },
            )
        return await http_exception_handler(request, exc)

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled backend error", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content={
                "error_type": "InternalServerError",
                "message": "An unexpected server error occurred. The backend log has the traceback.",
                "details": "",
            },
        )
