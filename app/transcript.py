from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlparse

from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    CouldNotRetrieveTranscript,
    NoTranscriptFound,
    TranscriptsDisabled,
    VideoUnavailable,
)

from app.schemas import TranscriptSegment


VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")


class TranscriptError(RuntimeError):
    """Raised when a transcript cannot be fetched in a user-actionable way."""


@dataclass(frozen=True)
class TranscriptResult:
    video_id: str
    language: str | None
    is_generated: bool | None
    segments: list[TranscriptSegment]


def extract_video_id(value: str) -> str:
    raw = value.strip()
    if VIDEO_ID_RE.match(raw):
        return raw

    parsed = urlparse(raw)
    host = parsed.netloc.lower().removeprefix("www.")

    if host == "youtu.be":
        candidate = parsed.path.strip("/").split("/")[0]
        if VIDEO_ID_RE.match(candidate):
            return candidate

    if host in {"youtube.com", "m.youtube.com", "music.youtube.com"}:
        query_id = parse_qs(parsed.query).get("v", [None])[0]
        if query_id and VIDEO_ID_RE.match(query_id):
            return query_id

        parts = [part for part in parsed.path.split("/") if part]
        if len(parts) >= 2 and parts[0] in {"embed", "shorts", "live"}:
            candidate = parts[1]
            if VIDEO_ID_RE.match(candidate):
                return candidate

    raise TranscriptError("I could not find a valid YouTube video id in that link.")


def format_timestamp(seconds: float) -> str:
    total = max(0, int(seconds))
    hours, remainder = divmod(total, 3600)
    minutes, secs = divmod(remainder, 60)
    if hours:
        return f"{hours:02d}:{minutes:02d}:{secs:02d}"
    return f"{minutes:02d}:{secs:02d}"


def youtube_timestamp_url(video_id: str, seconds: int | float) -> str:
    return f"https://www.youtube.com/watch?v={video_id}&t={max(0, int(seconds))}s"


def fetch_transcript(video_id: str, languages: list[str]) -> TranscriptResult:
    try:
        api = YouTubeTranscriptApi()
        transcript_list = api.list(video_id)
        transcript = transcript_list.find_transcript(languages)
        fetched = transcript.fetch()
    except (NoTranscriptFound, TranscriptsDisabled) as exc:
        language_hint = ", ".join(languages)
        raise TranscriptError(
            f"No transcript was available for this video in: {language_hint}."
        ) from exc
    except VideoUnavailable as exc:
        raise TranscriptError("This video is unavailable or private.") from exc
    except CouldNotRetrieveTranscript as exc:
        raise TranscriptError(f"Could not retrieve the transcript: {exc}") from exc

    return TranscriptResult(
        video_id=video_id,
        language=transcript.language_code,
        is_generated=transcript.is_generated,
        segments=[
            TranscriptSegment(
                text=snippet.text.replace("\n", " ").strip(),
                start=float(snippet.start),
                duration=float(snippet.duration),
            )
            for snippet in fetched
            if snippet.text.strip()
        ],
    )


def compact_transcript(
    segments: list[TranscriptSegment],
    max_chars: int,
    merge_window_seconds: int = 18,
) -> tuple[str, bool]:
    lines: list[str] = []
    bucket_start: float | None = None
    bucket_text: list[str] = []

    def flush_bucket() -> None:
        nonlocal bucket_start, bucket_text
        if bucket_start is None or not bucket_text:
            return
        text = " ".join(bucket_text)
        lines.append(f"[{format_timestamp(bucket_start)}] {text}")
        bucket_start = None
        bucket_text = []

    for segment in segments:
        if bucket_start is None:
            bucket_start = segment.start

        if segment.start - bucket_start >= merge_window_seconds:
            flush_bucket()
            bucket_start = segment.start

        bucket_text.append(segment.text)

    flush_bucket()

    compacted = "\n".join(lines)
    if len(compacted) <= max_chars:
        return compacted, False

    return compacted[:max_chars].rsplit("\n", 1)[0], True
