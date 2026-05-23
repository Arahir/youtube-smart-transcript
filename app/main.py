from __future__ import annotations

import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.concurrency import run_in_threadpool

from app.config import get_settings
from app.markdown_export import result_to_markdown
from app.normalization import normalize_analysis_result
from app.openrouter import OpenRouterError, analyze_study_sheet, analyze_tierlist
from app.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    FolderCreate,
    FolderResponse,
    SavedRunDetail,
    SavedRunSummary,
    SavedRunUpdate,
    SaveRunRequest,
)
from app.storage import (
    StorageError,
    create_folder,
    delete_folder,
    get_run,
    init_storage,
    list_folders,
    list_runs,
    save_run,
    update_run_folder,
)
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
ANALYSIS_CACHE: dict[str, dict] = {}


@app.on_event("startup")
async def startup() -> None:
    init_storage()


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


@app.get("/api/folders", response_model=list[FolderResponse])
async def folders() -> list[FolderResponse]:
    return [FolderResponse(**folder) for folder in await run_in_threadpool(list_folders)]


@app.post("/api/folders", response_model=FolderResponse)
async def add_folder(payload: FolderCreate) -> FolderResponse:
    try:
        folder = await run_in_threadpool(create_folder, payload.name)
    except StorageError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return FolderResponse(**folder)


@app.delete("/api/folders/{folder_id}")
async def remove_folder(folder_id: str) -> dict[str, str]:
    deleted = await run_in_threadpool(delete_folder, folder_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Folder not found.")
    return {"status": "deleted"}


@app.get("/api/runs", response_model=list[SavedRunSummary])
async def saved_runs(folder_id: str | None = None) -> list[SavedRunSummary]:
    runs = await run_in_threadpool(list_runs, folder_id)
    return [SavedRunSummary(**run) for run in runs]


@app.get("/api/runs/{run_id}", response_model=SavedRunDetail)
async def saved_run(run_id: str) -> SavedRunDetail:
    run = await run_in_threadpool(get_run, run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="Saved run not found.")
    return SavedRunDetail(**run)


@app.patch("/api/runs/{run_id}", response_model=SavedRunSummary)
async def update_saved_run(run_id: str, payload: SavedRunUpdate) -> SavedRunSummary:
    try:
        run = await run_in_threadpool(update_run_folder, run_id, payload.folder_id)
    except StorageError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if run is None:
        raise HTTPException(status_code=404, detail="Saved run not found.")
    return SavedRunSummary(**run)


@app.post("/api/runs", response_model=SavedRunSummary)
async def add_saved_run(payload: SaveRunRequest) -> SavedRunSummary:
    analysis = ANALYSIS_CACHE.get(payload.analysis_id)
    if analysis is None:
        raise HTTPException(
            status_code=404,
            detail="Analysis not found. Run the analysis again before saving.",
        )

    result_markdown = result_to_markdown(
        analysis["action"],
        analysis["result"],
        analysis["video_url"],
    )
    title = payload.title or analysis["result"].get("title") or analysis["video_id"]

    try:
        run = await run_in_threadpool(
            save_run,
            folder_id=payload.folder_id,
            title=title,
            action=analysis["action"],
            video_id=analysis["video_id"],
            video_url=analysis["video_url"],
            transcript_language=analysis["transcript_language"],
            transcript_is_generated=analysis["transcript_is_generated"],
            model=analysis["model"],
            transcript=analysis["transcript"],
            result=analysis["result"],
            result_markdown=result_markdown,
            usage=analysis["usage"],
        )
    except StorageError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return SavedRunSummary(**run)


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

    analysis_id = str(uuid.uuid4())
    ANALYSIS_CACHE[analysis_id] = {
        "action": payload.action,
        "video_id": video_id,
        "video_url": video_url,
        "transcript_language": transcript_result.language,
        "transcript_is_generated": transcript_result.is_generated,
        "model": settings.openrouter_model,
        "transcript": transcript_text,
        "result": result,
        "usage": usage,
    }

    return AnalyzeResponse(
        analysis_id=analysis_id,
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
