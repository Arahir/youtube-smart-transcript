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
    analysis_id: str | None = None
    action: Action
    video_id: str
    video_url: str
    transcript_language: str | None = None
    transcript_is_generated: bool | None = None
    model: str
    result: dict
    usage: dict | None = None
    warning: str | None = None


class FolderCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class FolderResponse(BaseModel):
    id: str
    name: str
    created_at: str
    run_count: int = 0


class SaveRunRequest(BaseModel):
    analysis_id: str
    folder_id: str | None = None
    title: str | None = Field(default=None, max_length=240)


class SavedRunUpdate(BaseModel):
    folder_id: str | None = None


class SavedRunSummary(BaseModel):
    id: str
    folder_id: str | None = None
    title: str
    action: Action
    video_id: str
    video_url: str
    transcript_language: str | None = None
    model: str
    created_at: str


class SavedRunDetail(SavedRunSummary):
    transcript_is_generated: bool | None = None
    result: dict
    result_markdown: str
    transcript: str
    usage: dict | None = None
