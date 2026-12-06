from __future__ import annotations

import logging

import requests

from config import get_settings
from exceptions import (
    NetworkError,
    NoApiKeyError,
    RateLimitError,
    TranscriptTooLongError,
    UnsupportedLanguageError,
)

logger = logging.getLogger(__name__)


GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
GEMINI_REQUEST_TIMEOUT_SECONDS = 60
GEMINI_MAX_WORDS_PER_CHUNK = 850
# Long transcripts are summarized part by part and then merged, so the cap bounds the
# number of Gemini calls per summary (20 parts + 1 merge).
GEMINI_MAX_INPUT_CHUNKS = 20
SUMMARY_LANGUAGES = {"en": "English", "pl": "Polish"}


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


def _chunk_prompt(text: str, language_name: str) -> str:
    return (
        "Summarize the following transcript in 4-7 concise bullet points. "
        f"Keep it factual, readable, and avoid filler. Write the summary in {language_name}.\n\n"
        f"Transcript:\n{text}"
    )


def _merge_prompt(partial_summaries: str, language_name: str) -> str:
    return (
        "The notes below summarize consecutive parts of one transcript. "
        f"Merge them into 4-7 concise bullet points covering the whole thing. Write them in {language_name}.\n\n"
        f"Notes:\n{partial_summaries}"
    )


def _call_gemini(prompt: str, api_key: str) -> str:
    settings = get_settings()
    # The key goes in a header: requests includes the full URL in exception messages,
    # so a ?key= query parameter would end up in logs and API error details.
    api_url = f"{GEMINI_API_BASE}/{settings.gemini_summarization_model}:generateContent"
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
        response = requests.post(
            api_url,
            json=payload,
            headers={"x-goog-api-key": api_key},
            timeout=GEMINI_REQUEST_TIMEOUT_SECONDS,
        )
    except requests.Timeout as exc:
        raise NetworkError("Gemini request timed out. Try again in a moment.", details="timeout") from exc
    except requests.ConnectionError as exc:
        raise NetworkError("Cannot reach Gemini. Check your internet connection.", details="connection error") from exc
    except requests.RequestException as exc:
        raise NetworkError("Gemini summarization request failed.", details=type(exc).__name__) from exc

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


def summarize_text(text: str, language: str, gemini_api_key: str) -> str:
    language_name = SUMMARY_LANGUAGES.get(language.lower().split("-")[0])
    if language_name is None:
        raise UnsupportedLanguageError("Summaries work for English and Polish transcripts.", details=language)

    if not gemini_api_key:
        raise NoApiKeyError("Add a Gemini API key in Settings to use Gemini summaries.")

    chunks = _split_into_chunks(text)
    if not chunks:
        return ""

    if len(chunks) > GEMINI_MAX_INPUT_CHUNKS:
        raise TranscriptTooLongError(
            "This transcript is too long to summarize.",
            details=f"{len(chunks)} parts, the limit is {GEMINI_MAX_INPUT_CHUNKS}.",
        )

    chunk_summaries: list[str] = []
    for index, chunk in enumerate(chunks):
        try:
            chunk_summaries.append(_call_gemini(_chunk_prompt(chunk, language_name), gemini_api_key))
        except NetworkError as exc:
            raise NetworkError(
                exc.message,
                details=f"{exc.details} (failed at part {index + 1}/{len(chunks)})",
            ) from exc

    if len(chunk_summaries) == 1:
        return chunk_summaries[0]

    return _call_gemini(_merge_prompt("\n".join(chunk_summaries), language_name), gemini_api_key)
