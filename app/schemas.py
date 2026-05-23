from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, HttpUrl


Action = Literal["tierlist", "learn", "deep_learn"]


class AnalyzeRequest(BaseModel):
    url: HttpUrl
    action: Action


class TranscriptSegment(BaseModel):
    text: str
    start: float
    duration: float


class AnalyzeResponse(BaseModel):
    action: Action
    video_id: str
    video_url: str
    transcript_language: str | None = None
    transcript_is_generated: bool | None = None
    model: str
    result: dict
    usage: dict | None = None
    warning: str | None = None
