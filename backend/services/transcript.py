from __future__ import annotations

import asyncio

from exceptions import NetworkError, NoTranscriptError, PrivateVideoError


LANGUAGE_PRIORITY = ("en", "pl")


def _fetch_transcript_sync(video_id: str) -> tuple[list[dict[str, float | str]], str]:
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
        from youtube_transcript_api._errors import (
            CouldNotRetrieveTranscript,
            NoTranscriptFound,
            TranscriptsDisabled,
            VideoUnavailable,
            YouTubeRequestFailed,
        )
    except ImportError as exc:
        raise NetworkError("youtube-transcript-api is not installed.", details=str(exc)) from exc

    try:
        transcript_list = YouTubeTranscriptApi.list_transcripts(video_id)
    except (VideoUnavailable,) as exc:
        raise PrivateVideoError("This video is private or unavailable.", details=str(exc)) from exc
    except (TranscriptsDisabled, NoTranscriptFound) as exc:
        raise NoTranscriptError(
            "This video doesn't have a transcript or subtitles are disabled.",
            details=str(exc),
        ) from exc
    except (CouldNotRetrieveTranscript, YouTubeRequestFailed) as exc:
        raise NetworkError("Connection failed. Check your internet and try again.", details=str(exc)) from exc
    except Exception as exc:
        raise NetworkError("Failed to retrieve the transcript.", details=str(exc)) from exc

    for language_code in LANGUAGE_PRIORITY:
        try:
            transcript = transcript_list.find_transcript([language_code])
            fetched = transcript.fetch()
            return [dict(item) for item in fetched], transcript.language_code
        except Exception:
            continue

    try:
        transcript = next(iter(transcript_list))
        fetched = transcript.fetch()
        return [dict(item) for item in fetched], transcript.language_code
    except StopIteration as exc:
        raise NoTranscriptError("This video has no available transcript.") from exc
    except Exception as exc:
        raise NoTranscriptError("This video has no available transcript.", details=str(exc)) from exc


async def fetch_transcript(video_id: str) -> tuple[list[dict[str, float | str]], str]:
    return await asyncio.to_thread(_fetch_transcript_sync, video_id)
