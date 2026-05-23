from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.schemas import Action


DB_PATH = Path("data/youtube_smart_transcribe.sqlite3")


class StorageError(RuntimeError):
    """Raised when a local persistence operation cannot be completed."""


def init_storage(db_path: Path = DB_PATH) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with _connect(db_path) as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS folders (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                folder_id TEXT,
                title TEXT NOT NULL,
                action TEXT NOT NULL,
                video_id TEXT NOT NULL,
                video_url TEXT NOT NULL,
                transcript_language TEXT,
                transcript_is_generated INTEGER,
                model TEXT NOT NULL,
                transcript TEXT NOT NULL,
                result_json TEXT NOT NULL,
                result_markdown TEXT NOT NULL,
                usage_json TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY(folder_id) REFERENCES folders(id) ON DELETE SET NULL
            );
            """
        )


def create_folder(name: str, db_path: Path = DB_PATH) -> dict[str, Any]:
    init_storage(db_path)
    folder = {
        "id": str(uuid.uuid4()),
        "name": name.strip(),
        "created_at": _now(),
        "run_count": 0,
    }
    if not folder["name"]:
        raise StorageError("Folder name cannot be empty.")

    try:
        with _connect(db_path) as connection:
            connection.execute(
                "INSERT INTO folders (id, name, created_at) VALUES (?, ?, ?)",
                (folder["id"], folder["name"], folder["created_at"]),
            )
    except sqlite3.IntegrityError as exc:
        raise StorageError("A folder with that name already exists.") from exc
    return folder


def list_folders(db_path: Path = DB_PATH) -> list[dict[str, Any]]:
    init_storage(db_path)
    with _connect(db_path) as connection:
        rows = connection.execute(
            """
            SELECT folders.id, folders.name, folders.created_at, COUNT(runs.id) AS run_count
            FROM folders
            LEFT JOIN runs ON runs.folder_id = folders.id
            GROUP BY folders.id
            ORDER BY folders.name COLLATE NOCASE
            """
        ).fetchall()
    return [dict(row) for row in rows]


def delete_folder(folder_id: str, db_path: Path = DB_PATH) -> bool:
    init_storage(db_path)
    with _connect(db_path) as connection:
        cursor = connection.execute(
            "DELETE FROM folders WHERE id = ?",
            (folder_id,),
        )
    return cursor.rowcount > 0


def save_run(
    *,
    folder_id: str | None,
    title: str,
    action: Action,
    video_id: str,
    video_url: str,
    transcript_language: str | None,
    transcript_is_generated: bool | None,
    model: str,
    transcript: str,
    result: dict[str, Any],
    result_markdown: str,
    usage: dict[str, Any] | None,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    init_storage(db_path)
    run_id = str(uuid.uuid4())
    created_at = _now()
    clean_title = title.strip() or "Untitled run"

    with _connect(db_path) as connection:
        if folder_id:
            folder = connection.execute(
                "SELECT id FROM folders WHERE id = ?",
                (folder_id,),
            ).fetchone()
            if folder is None:
                raise StorageError("Selected folder does not exist.")

        connection.execute(
            """
            INSERT INTO runs (
                id, folder_id, title, action, video_id, video_url,
                transcript_language, transcript_is_generated, model, transcript,
                result_json, result_markdown, usage_json, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                run_id,
                folder_id,
                clean_title,
                action,
                video_id,
                video_url,
                transcript_language,
                _bool_to_db(transcript_is_generated),
                model,
                transcript,
                json.dumps(result, ensure_ascii=False),
                result_markdown,
                json.dumps(usage, ensure_ascii=False) if usage else None,
                created_at,
            ),
        )

    return {
        "id": run_id,
        "folder_id": folder_id,
        "title": clean_title,
        "action": action,
        "video_id": video_id,
        "video_url": video_url,
        "transcript_language": transcript_language,
        "model": model,
        "created_at": created_at,
    }


def list_runs(folder_id: str | None = None, db_path: Path = DB_PATH) -> list[dict[str, Any]]:
    init_storage(db_path)
    query = """
        SELECT id, folder_id, title, action, video_id, video_url,
               transcript_language, model, created_at
        FROM runs
    """
    params: tuple[str, ...] = ()
    if folder_id:
        query += " WHERE folder_id = ?"
        params = (folder_id,)
    query += " ORDER BY created_at DESC"

    with _connect(db_path) as connection:
        rows = connection.execute(query, params).fetchall()
    return [dict(row) for row in rows]


def update_run_folder(
    run_id: str,
    folder_id: str | None,
    db_path: Path = DB_PATH,
) -> dict[str, Any] | None:
    init_storage(db_path)
    with _connect(db_path) as connection:
        run = connection.execute(
            "SELECT id FROM runs WHERE id = ?",
            (run_id,),
        ).fetchone()
        if run is None:
            return None

        if folder_id:
            folder = connection.execute(
                "SELECT id FROM folders WHERE id = ?",
                (folder_id,),
            ).fetchone()
            if folder is None:
                raise StorageError("Selected folder does not exist.")

        connection.execute(
            "UPDATE runs SET folder_id = ? WHERE id = ?",
            (folder_id, run_id),
        )
        updated = connection.execute(
            """
            SELECT id, folder_id, title, action, video_id, video_url,
                   transcript_language, model, created_at
            FROM runs
            WHERE id = ?
            """,
            (run_id,),
        ).fetchone()

    return dict(updated) if updated is not None else None


def get_run(run_id: str, db_path: Path = DB_PATH) -> dict[str, Any] | None:
    init_storage(db_path)
    with _connect(db_path) as connection:
        row = connection.execute(
            """
            SELECT id, folder_id, title, action, video_id, video_url,
                   transcript_language, transcript_is_generated, model, transcript,
                   result_json, result_markdown, usage_json, created_at
            FROM runs
            WHERE id = ?
            """,
            (run_id,),
        ).fetchone()

    if row is None:
        return None

    data = dict(row)
    data["transcript_is_generated"] = _bool_from_db(data["transcript_is_generated"])
    data["result"] = json.loads(data.pop("result_json"))
    data["usage"] = json.loads(data.pop("usage_json")) if data.get("usage_json") else None
    return data


def _connect(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _bool_to_db(value: bool | None) -> int | None:
    if value is None:
        return None
    return 1 if value else 0


def _bool_from_db(value: int | None) -> bool | None:
    if value is None:
        return None
    return bool(value)
