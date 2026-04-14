from __future__ import annotations

import asyncio

from exceptions import NetworkError, UnsupportedLanguageError


SUPPORTED_DIRECTIONS = {"pl_to_en": ("pl", "en"), "en_to_pl": ("en", "pl")}


def _translate_sync(text: str, direction: str) -> str:
    try:
        from deep_translator import GoogleTranslator
    except ImportError as exc:
        raise NetworkError("deep-translator is not installed.", details=str(exc)) from exc

    if direction not in SUPPORTED_DIRECTIONS:
        raise UnsupportedLanguageError("Unsupported translation direction.", details=direction)

    source, target = SUPPORTED_DIRECTIONS[direction]

    try:
        translator = GoogleTranslator(source=source, target=target)
        return translator.translate(text)
    except Exception as exc:
        raise NetworkError("Translation failed.", details=str(exc)) from exc


async def translate_text(text: str, direction: str) -> str:
    return await asyncio.to_thread(_translate_sync, text, direction)
