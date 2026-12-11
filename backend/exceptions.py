from __future__ import annotations


class ScriptlyError(Exception):
    status_code = 500
    error_type = "ScriptlyError"

    def __init__(self, message: str, details: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or ""


class InvalidURLError(ScriptlyError):
    status_code = 422
    error_type = "InvalidURLError"


class NoTranscriptError(ScriptlyError):
    status_code = 404
    error_type = "NoTranscriptError"


class PrivateVideoError(ScriptlyError):
    status_code = 403
    error_type = "PrivateVideoError"


class NetworkError(ScriptlyError):
    status_code = 503
    error_type = "NetworkError"


class RateLimitError(ScriptlyError):
    status_code = 429
    error_type = "RateLimitError"


class NoApiKeyError(ScriptlyError):
    status_code = 400
    error_type = "NoApiKeyError"


class ExportError(ScriptlyError):
    status_code = 500
    error_type = "ExportError"


class UnsupportedLanguageError(ScriptlyError):
    status_code = 400
    error_type = "UnsupportedLanguageError"


class MissingConfigurationError(ScriptlyError):
    status_code = 400
    error_type = "MissingConfigurationError"


class UnsupportedMediaError(ScriptlyError):
    status_code = 422
    error_type = "UnsupportedMediaError"


class TranscriptionError(ScriptlyError):
    status_code = 500
    error_type = "TranscriptionError"


class NotFoundError(ScriptlyError):
    status_code = 404
    error_type = "NotFoundError"


class TranscriptTooLongError(ScriptlyError):
    status_code = 422
    error_type = "TranscriptTooLongError"


class ConflictError(ScriptlyError):
    status_code = 409
    error_type = "ConflictError"


class FileTooLargeError(ScriptlyError):
    status_code = 413
    error_type = "FileTooLargeError"


class QueueFullError(ScriptlyError):
    status_code = 429
    error_type = "QueueFullError"
