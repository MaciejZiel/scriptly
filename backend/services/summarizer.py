from __future__ import annotations

import asyncio
import time

from config import get_settings
from exceptions import NetworkError, NoApiKeyError, RateLimitError, UnsupportedLanguageError


def _split_into_chunks(text: str, max_words: int = 850) -> list[str]:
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


def _summarize_with_huggingface(text: str, api_key: str) -> str:
    import requests

    settings = get_settings()
    api_url = f"https://router.huggingface.co/hf-inference/models/{settings.huggingface_summarization_model}"
    headers = {"Authorization": f"Bearer {api_key}"}
    payload = {
        "inputs": text,
        "parameters": {"max_length": 180, "min_length": 45, "do_sample": False},
    }

    attempts = 4
    backoff_seconds = 2

    for attempt in range(attempts):
        response = requests.post(api_url, headers=headers, json=payload, timeout=60)

        if response.status_code == 429:
            raise RateLimitError(
                "Hugging Face rate limit reached. Try again later or switch the summary provider in Settings."
            )

        if response.status_code == 503:
            if attempt == attempts - 1:
                raise NetworkError(
                    "The Hugging Face summarization model is still loading. Try again in a moment.",
                    details=response.text,
                )

            estimated_time = response.json().get("estimated_time", backoff_seconds)
            time.sleep(max(backoff_seconds, int(estimated_time)))
            continue

        try:
            response.raise_for_status()
        except requests.HTTPError as exc:
            raise NetworkError("Hugging Face summarization request failed.", details=response.text) from exc

        data = response.json()
        if isinstance(data, list) and data and "summary_text" in data[0]:
            return data[0]["summary_text"].strip()

        raise NetworkError("Unexpected Hugging Face summarization response.", details=str(data))

    raise NetworkError("Hugging Face summarization failed after retries.")


def _summarize_with_gemini(text: str, api_key: str) -> str:
    import requests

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

    response = requests.post(api_url, json=payload, timeout=60)

    if response.status_code == 429:
        raise RateLimitError("Gemini rate limit reached. Try again later or use another summary provider.")

    try:
        response.raise_for_status()
    except requests.HTTPError as exc:
        raise NetworkError("Gemini summarization request failed.", details=response.text) from exc

    data = response.json()
    candidates = data.get("candidates") or []
    if not candidates:
        raise NetworkError("Gemini returned no summary candidates.", details=str(data))

    parts = candidates[0].get("content", {}).get("parts", [])
    text_parts = [part.get("text", "").strip() for part in parts if isinstance(part, dict) and part.get("text")]
    summary = "\n".join(text_parts).strip()
    if not summary:
        raise NetworkError("Gemini returned an empty summary.", details=str(data))

    return summary


def _summarize_sync(text: str, language: str, provider: str, huggingface_api_key: str, gemini_api_key: str) -> str:
    if not language.lower().startswith("en"):
        raise UnsupportedLanguageError(
            "Summary is only available for English transcripts in this version.",
            details=language,
        )

    chunks = _split_into_chunks(text)
    if not chunks:
        return ""

    normalized_provider = provider.strip().lower() or "gemini"

    if normalized_provider == "huggingface":
        if not huggingface_api_key:
            raise NoApiKeyError("Add a Hugging Face API key in Settings to use Hugging Face summaries.")
        chunk_summaries = [_summarize_with_huggingface(chunk, huggingface_api_key) for chunk in chunks]
        return chunk_summaries[0] if len(chunk_summaries) == 1 else _summarize_with_huggingface("\n".join(chunk_summaries), huggingface_api_key)

    if normalized_provider == "gemini":
        if not gemini_api_key:
            raise NoApiKeyError("Add a Gemini API key in Settings to use Gemini summaries.")
        chunk_summaries = [_summarize_with_gemini(chunk, gemini_api_key) for chunk in chunks]
        return chunk_summaries[0] if len(chunk_summaries) == 1 else _summarize_with_gemini("\n".join(chunk_summaries), gemini_api_key)

    raise NetworkError("Unsupported summary provider configured.", details=normalized_provider)


async def summarize_text(
    text: str,
    language: str,
    provider: str,
    huggingface_api_key: str,
    gemini_api_key: str,
) -> str:
    return await asyncio.to_thread(_summarize_sync, text, language, provider, huggingface_api_key, gemini_api_key)
