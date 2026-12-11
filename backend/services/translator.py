from __future__ import annotations

import logging
import re
import time
from collections.abc import Iterable

import deep_translator.google
import requests
from deep_translator import GoogleTranslator

from exceptions import NetworkError, TranscriptTooLongError, UnsupportedLanguageError

logger = logging.getLogger(__name__)


SUPPORTED_DIRECTIONS: dict[str, tuple[str, str]] = {
    "pl_to_en": ("pl", "en"),
    "en_to_pl": ("en", "pl"),
}

# Google Translate (deep-translator) enforces ~5000 char per request. Keep a safety margin.
MAX_CHUNK_CHARS = 4500
# Absolute cap to avoid blasting the translator endpoint on pathological inputs.
MAX_CHUNKS_PER_CALL = 200
# Sleep between chunks so we don't hammer the translator and trip a soft rate limit.
INTER_CHUNK_DELAY_SECONDS = 0.05
MAX_ATTEMPTS_PER_CHUNK = 3
RETRY_BACKOFF_BASE_SECONDS = 0.6


# deep-translator calls requests.get without a timeout, so a stalled connection would hold the
# request (and a worker thread) forever. Its module gets a requests stand-in that adds one.
TRANSLATE_REQUEST_TIMEOUT_SECONDS = 30


class _RequestsWithTimeout:
    def get(self, *args: object, **kwargs: object) -> requests.Response:
        kwargs.setdefault("timeout", TRANSLATE_REQUEST_TIMEOUT_SECONDS)
        return requests.get(*args, **kwargs)  # type: ignore[arg-type]

    def __getattr__(self, name: str) -> object:
        return getattr(requests, name)


deep_translator.google.requests = _RequestsWithTimeout()  # type: ignore[assignment]


_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")


def _split_paragraphs(text: str) -> list[str]:
    paragraphs = [line.rstrip() for line in text.splitlines()]
    return [paragraph for paragraph in paragraphs if paragraph.strip()]


def _split_long_paragraph(paragraph: str, max_chars: int) -> list[str]:
    """Split a paragraph that's longer than `max_chars` into translator-sized chunks.

    Preference order: sentence boundaries → whitespace → hard slice.
    """
    if len(paragraph) <= max_chars:
        return [paragraph]

    sentences = [sentence for sentence in _SENTENCE_SPLIT_RE.split(paragraph) if sentence]
    chunks: list[str] = []
    current: list[str] = []
    current_len = 0

    def flush_current() -> None:
        nonlocal current, current_len
        if current:
            chunks.append(" ".join(current).strip())
            current = []
            current_len = 0

    for sentence in sentences:
        # Sentence itself is too long → split on whitespace, then hard-cut.
        if len(sentence) > max_chars:
            flush_current()
            chunks.extend(_split_by_whitespace_or_hard(sentence, max_chars))
            continue

        projected = current_len + len(sentence) + (1 if current else 0)
        if projected > max_chars and current:
            flush_current()

        current.append(sentence)
        current_len += len(sentence) + (1 if len(current) > 1 else 0)

    flush_current()
    return chunks


def _split_by_whitespace_or_hard(text: str, max_chars: int) -> list[str]:
    words = text.split()
    chunks: list[str] = []
    current: list[str] = []
    current_len = 0

    for word in words:
        if len(word) > max_chars:
            if current:
                chunks.append(" ".join(current))
                current = []
                current_len = 0
            for start in range(0, len(word), max_chars):
                chunks.append(word[start : start + max_chars])
            continue

        projected = current_len + len(word) + (1 if current else 0)
        if projected > max_chars and current:
            chunks.append(" ".join(current))
            current = []
            current_len = 0

        current.append(word)
        current_len += len(word) + (1 if len(current) > 1 else 0)

    if current:
        chunks.append(" ".join(current))
    return chunks


def _build_chunks(text: str, max_chars: int = MAX_CHUNK_CHARS) -> list[str]:
    """Group paragraphs into translator-sized chunks."""
    text = text.strip()
    if not text:
        return []

    chunks: list[str] = []
    current: list[str] = []
    current_len = 0

    def flush_current() -> None:
        nonlocal current, current_len
        if current:
            chunks.append("\n".join(current))
            current = []
            current_len = 0

    for paragraph in _split_paragraphs(text):
        if len(paragraph) > max_chars:
            flush_current()
            chunks.extend(_split_long_paragraph(paragraph, max_chars))
            continue

        projected = current_len + len(paragraph) + (1 if current else 0)
        if projected > max_chars and current:
            flush_current()

        current.append(paragraph)
        current_len += len(paragraph) + (1 if len(current) > 1 else 0)

    flush_current()
    return chunks


def _translate_chunk(translator, chunk: str) -> str:
    attempt = 0
    last_error: Exception | None = None

    while attempt < MAX_ATTEMPTS_PER_CHUNK:
        try:
            result = translator.translate(chunk)
        except Exception as exc:  # deep-translator raises a variety of provider errors
            last_error = exc
            logger.warning(
                "Translator chunk failed (attempt %s/%s): %s",
                attempt + 1,
                MAX_ATTEMPTS_PER_CHUNK,
                exc,
            )
            attempt += 1
            if attempt < MAX_ATTEMPTS_PER_CHUNK:
                time.sleep(RETRY_BACKOFF_BASE_SECONDS * (2**attempt))
            continue

        if result is None:
            last_error = ValueError("Translator returned no text.")
            attempt += 1
            continue
        return str(result)

    raise NetworkError(
        "Translation failed after retries.",
        details=str(last_error) if last_error else "Unknown translator error.",
    )


def translate_text(text: str, direction: str) -> str:
    if direction not in SUPPORTED_DIRECTIONS:
        raise UnsupportedLanguageError("Unsupported translation direction.", details=direction)

    source, target = SUPPORTED_DIRECTIONS[direction]

    chunks = _build_chunks(text)
    if not chunks:
        return ""

    if len(chunks) > MAX_CHUNKS_PER_CALL:
        raise TranscriptTooLongError(
            "This transcript is too long to translate.",
            details=f"{len(chunks)} parts, the limit is {MAX_CHUNKS_PER_CALL}.",
        )

    try:
        translator = GoogleTranslator(source=source, target=target)
    except Exception as exc:
        raise NetworkError("Failed to initialize the translator.", details=str(exc)) from exc

    translated_parts: list[str] = []
    for index, chunk in enumerate(_iterate_with_throttle(chunks)):
        try:
            translated_parts.append(_translate_chunk(translator, chunk))
        except NetworkError as exc:
            # Attach progress hint so the UI can explain how far we got.
            raise NetworkError(
                exc.message,
                details=f"{exc.details} (failed at chunk {index + 1}/{len(chunks)})",
            ) from exc

    return "\n".join(part for part in translated_parts if part)


def _iterate_with_throttle(chunks: Iterable[str]) -> Iterable[str]:
    for idx, chunk in enumerate(chunks):
        if idx > 0 and INTER_CHUNK_DELAY_SECONDS > 0:
            time.sleep(INTER_CHUNK_DELAY_SECONDS)
        yield chunk
