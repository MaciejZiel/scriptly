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


def _summarize_once_sync(text: str, api_key: str) -> str:
    import requests

    settings = get_settings()
    router_prefix = "https://router.huggingface.co/hf-inference/models/"
    api_url = f"{router_prefix}{settings.huggingface_summarization_model}"

    headers = {"Authorization": f"Bearer {api_key}"}
    payload = {
        "inputs": text,
        "parameters": {"max_length": 180, "min_length": 45, "do_sample": False},
    }

    attempts = 4
    backoff_seconds = 2

    for attempt in range(attempts):
        response = requests.post(
            api_url,
            headers=headers,
            json=payload,
            timeout=60,
        )

        if response.status_code == 429:
            raise RateLimitError(
                "HuggingFace rate limit reached. Try again later or add your own API key in Settings."
            )

        if response.status_code == 503:
            if attempt == attempts - 1:
                raise NetworkError(
                    "The summarization model is still loading. Try again in a moment.",
                    details=response.text,
                )

            estimated_time = response.json().get("estimated_time", backoff_seconds)
            time.sleep(max(backoff_seconds, int(estimated_time)))
            continue

        try:
            response.raise_for_status()
        except requests.HTTPError as exc:
            if response.status_code == 410 or "router.huggingface.co" in response.text:
                raise NetworkError(
                    "The configured Hugging Face endpoint is outdated. Switch to router.huggingface.co in backend settings.",
                    details=response.text,
                ) from exc
            raise NetworkError("Summarization request failed.", details=response.text) from exc

        data = response.json()
        if isinstance(data, list) and data and "summary_text" in data[0]:
            return data[0]["summary_text"].strip()

        raise NetworkError("Unexpected summarization response.", details=str(data))

    raise NetworkError("Summarization request failed after retries.")


def _summarize_sync(text: str, language: str, api_key: str) -> str:
    settings = get_settings()
    if not api_key:
        raise NoApiKeyError("API key required. Go to Settings to add it.")

    if not language.lower().startswith("en"):
        raise UnsupportedLanguageError(
            "Summary is only available for English transcripts in this version.",
            details=language,
        )

    chunks = _split_into_chunks(text)
    if not chunks:
        return ""

    chunk_summaries = [_summarize_once_sync(chunk, api_key) for chunk in chunks]
    if len(chunk_summaries) == 1:
        return chunk_summaries[0]

    combined = "\n".join(chunk_summaries)
    return _summarize_once_sync(combined, api_key)


async def summarize_text(text: str, language: str, api_key: str) -> str:
    return await asyncio.to_thread(_summarize_sync, text, language, api_key)
