from __future__ import annotations

import asyncio
import logging

from config import get_settings
from exceptions import NetworkError, NoApiKeyError, RateLimitError, UnsupportedLanguageError


logger = logging.getLogger(__name__)


GEMINI_REQUEST_TIMEOUT_SECONDS = 60
GEMINI_MAX_WORDS_PER_CHUNK = 850
GEMINI_MAX_INPUT_CHUNKS = 20  # chunked summary + final merge → safety limit


def _split_into_chunks(text: str, max_words: int = GEMINI_MAX_WORDS_PER_CHUNK) -> list[str]:
    paragraphs = [paragraph.strip() for paragraph in text.split("\n") if paragraph.strip()]
    if not paragraphs:
        return []

    chunks: list[str] = []
    current_words: list[str] = []

    for paragraph in paragraphs:
        words = paragraph.split()
        if len(current_words) + len(words) > max_words and current_words:
            chunks.append(" ".join(current_words))
            current_words = words.copy()
        else:
            current_words.extend(words)

    if current_words:
        chunks.append(" ".join(current_words))

    return chunks


def _extract_gemini_error(response_text: str) -> str:
    """Trim noisy provider error payloads so the UI can show something sane."""
    text = response_text.strip()
    if not text:
        return "Gemini returned no error body."
    if len(text) > 500:
        return text[:500] + "…"
    return text


def _summarize_with_gemini(text: str, api_key: str) -> str:
    try:
        import requests
    except ImportError as exc:
        raise NetworkError("requests is not installed.", details=str(exc)) from exc

    settings = get_settings()
    api_url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_summarization_model}:generateContent?key={api_key}"
    )
    prompt = (
        "Summarize the following English transcript in 4-7 concise bullet points. "
        "Keep it factual, readable, and avoid filler.\n\n"
        f"Transcript:\n{text}"
    )
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.2,
            "topP": 0.8,
            "maxOutputTokens": 350,
        },
    }

    try:
        response = requests.post(api_url, json=payload, timeout=GEMINI_REQUEST_TIMEOUT_SECONDS)
    except requests.Timeout as exc:
        raise NetworkError(
            "Gemini request timed out. Try again in a moment.",
            details=str(exc),
        ) from exc
    except requests.ConnectionError as exc:
        raise NetworkError(
            "Cannot reach Gemini. Check your internet connection.",
            details=str(exc),
        ) from exc
    except requests.RequestException as exc:
        raise NetworkError("Gemini summarization request failed.", details=str(exc)) from exc

    status = response.status_code
    body_text = _extract_gemini_error(response.text)

    if status == 429:
        raise RateLimitError("Gemini rate limit reached. Try again later.", details=body_text)
    if status in (400, 401, 403):
        # Most 400s from Gemini auth/permission paths are key-related — surface a clear message.
        raise NoApiKeyError(
            "Gemini rejected the request. Check your API key and model access.",
            details=body_text,
        )
    if status >= 500:
        raise NetworkError("Gemini is temporarily unavailable.", details=body_text)
    if status >= 300:
        raise NetworkError("Gemini summarization request failed.", details=body_text)

    try:
        data = response.json()
    except ValueError as exc:
        raise NetworkError(
            "Gemini returned a malformed response.",
            details=body_text,
        ) from exc

    candidates = data.get("candidates") or []
    if not candidates:
        prompt_feedback = data.get("promptFeedback") or {}
        block_reason = prompt_feedback.get("blockReason")
        if block_reason:
            raise NetworkError(
                f"Gemini blocked the request: {block_reason}.",
                details=str(prompt_feedback),
            )
        raise NetworkError("Gemini returned no summary candidates.", details=str(data))

    parts = candidates[0].get("content", {}).get("parts", [])
    text_parts = [part.get("text", "").strip() for part in parts if isinstance(part, dict) and part.get("text")]
    summary = "\n".join(text_parts).strip()
    if not summary:
        raise NetworkError("Gemini returned an empty summary.", details=str(data))

    return summary


def _summarize_sync(text: str, language: str, gemini_api_key: str) -> str:
    if not language.lower().startswith("en"):
        raise UnsupportedLanguageError(
            "Summary is only available for English transcripts in this version.",
            details=language,
        )

    if not gemini_api_key:
        raise NoApiKeyError("Add a Gemini API key in Settings to use Gemini summaries.")

    chunks = _split_into_chunks(text)
    if not chunks:
        return ""

    if len(chunks) > GEMINI_MAX_INPUT_CHUNKS:
        raise UnsupportedLanguageError(
            "Transcript is too long to summarize in a single pass.",
            details=f"{len(chunks)} chunks > limit {GEMINI_MAX_INPUT_CHUNKS}.",
        )

    chunk_summaries: list[str] = []
    for index, chunk in enumerate(chunks):
        try:
            chunk_summaries.append(_summarize_with_gemini(chunk, gemini_api_key))
        except (NoApiKeyError, UnsupportedLanguageError):
            raise
        except RateLimitError:
            # Rate limit after partial progress: keep what we have, but surface the error.
            raise
        except NetworkError as exc:
            raise NetworkError(
                exc.message,
                details=f"{exc.details} (failed at chunk {index + 1}/{len(chunks)})",
            ) from exc

    if len(chunk_summaries) == 1:
        return chunk_summaries[0]

    return _summarize_with_gemini("\n".join(chunk_summaries), gemini_api_key)


async def summarize_text(text: str, language: str, gemini_api_key: str) -> str:
    return await asyncio.to_thread(_summarize_sync, text, language, gemini_api_key)
