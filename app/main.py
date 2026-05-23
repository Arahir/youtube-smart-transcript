from __future__ import annotations

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.concurrency import run_in_threadpool

from app.config import get_settings
from app.normalization import normalize_analysis_result
from app.openrouter import OpenRouterError, analyze_study_sheet, analyze_tierlist
from app.schemas import AnalyzeRequest, AnalyzeResponse
from app.transcript import (
    TranscriptError,
    compact_transcript,
    extract_video_id,
    fetch_transcript,
    youtube_timestamp_url,
)


app = FastAPI(title="YouTube Smart Transcribe")
app.mount("/static", StaticFiles(directory="app/static"), name="static")
templates = Jinja2Templates(directory="app/templates")


@app.get("/", response_class=HTMLResponse)
async def index(request: Request) -> HTMLResponse:
    settings = get_settings()
    return templates.TemplateResponse(
        request,
        "index.html",
        {
            "model": settings.openrouter_model,
            "has_key": bool(settings.openrouter_api_key),
        },
    )


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/analyze", response_model=AnalyzeResponse)
async def analyze(payload: AnalyzeRequest) -> AnalyzeResponse:
    settings = get_settings()
    video_url = str(payload.url)

    try:
        video_id = extract_video_id(video_url)
        transcript_result = await run_in_threadpool(
            fetch_transcript,
            video_id,
            settings.transcript_languages,
        )
    except TranscriptError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    transcript_text, was_truncated = compact_transcript(
        transcript_result.segments,
        max_chars=settings.max_transcript_chars,
    )
    canonical_video_url = f"https://www.youtube.com/watch?v={video_id}"

    try:
        if payload.action == "tierlist":
            result, usage = await analyze_tierlist(
                transcript=transcript_text,
                transcript_language=transcript_result.language,
                video_url=canonical_video_url,
                settings=settings,
            )
        else:
            result, usage = await analyze_study_sheet(
                transcript=transcript_text,
                transcript_language=transcript_result.language,
                video_url=canonical_video_url,
                settings=settings,
                depth="deep" if payload.action == "deep_learn" else "standard",
            )
    except OpenRouterError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    if payload.action == "tierlist":
        result = normalize_analysis_result(payload.action, result)
        _add_timestamp_links(result, video_id)

    warning = None
    if was_truncated:
        warning = (
            "The transcript was longer than MAX_TRANSCRIPT_CHARS, so only the first "
            f"{settings.max_transcript_chars:,} characters were analyzed."
        )

    return AnalyzeResponse(
        action=payload.action,
        video_id=video_id,
        video_url=video_url,
        transcript_language=transcript_result.language,
        transcript_is_generated=transcript_result.is_generated,
        model=settings.openrouter_model,
        result=result,
        usage=usage,
        warning=warning,
    )


def _add_timestamp_links(value: object, video_id: str) -> None:
    if isinstance(value, dict):
        seconds = value.get("seconds")
        if isinstance(seconds, int):
            value["url"] = youtube_timestamp_url(video_id, seconds)
        for nested in value.values():
            _add_timestamp_links(nested, video_id)
    elif isinstance(value, list):
        for item in value:
            _add_timestamp_links(item, video_id)
