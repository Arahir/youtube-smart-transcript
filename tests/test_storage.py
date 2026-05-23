from app.storage import (
    create_folder,
    delete_folder,
    get_run,
    init_storage,
    list_folders,
    list_runs,
    save_run,
    update_run_folder,
)


def test_save_and_reopen_run(tmp_path) -> None:
    db_path = tmp_path / "runs.sqlite3"
    init_storage(db_path)

    folder = create_folder("Learning", db_path)
    run = save_run(
        folder_id=folder["id"],
        title="A saved run",
        action="learn",
        video_id="dQw4w9WgXcQ",
        video_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        transcript_language="en",
        transcript_is_generated=True,
        model="test-model",
        transcript="[00:00] hello",
        result={"kind": "study_sheet_markdown", "title": "A saved run", "markdown": "# A saved run"},
        result_markdown="# A saved run",
        usage={"total_tokens": 123},
        db_path=db_path,
    )

    folders = list_folders(db_path)
    runs = list_runs(folder["id"], db_path)
    detail = get_run(run["id"], db_path)

    assert folders[0]["run_count"] == 1
    assert runs[0]["title"] == "A saved run"
    assert detail is not None
    assert detail["transcript"] == "[00:00] hello"
    assert detail["result"]["markdown"] == "# A saved run"
    assert detail["usage"] == {"total_tokens": 123}


def test_update_run_folder(tmp_path) -> None:
    db_path = tmp_path / "runs.sqlite3"
    init_storage(db_path)

    old_folder = create_folder("Old", db_path)
    new_folder = create_folder("New", db_path)
    run = save_run(
        folder_id=old_folder["id"],
        title="A movable run",
        action="tierlist",
        video_id="dQw4w9WgXcQ",
        video_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        transcript_language="en",
        transcript_is_generated=False,
        model="test-model",
        transcript="[00:00] hello",
        result={"title": "A movable run", "tiers": []},
        result_markdown="# A movable run",
        usage=None,
        db_path=db_path,
    )

    moved = update_run_folder(run["id"], new_folder["id"], db_path)
    assert moved is not None
    assert moved["folder_id"] == new_folder["id"]
    assert list_runs(old_folder["id"], db_path) == []
    assert list_runs(new_folder["id"], db_path)[0]["id"] == run["id"]

    moved_to_inbox = update_run_folder(run["id"], None, db_path)
    assert moved_to_inbox is not None
    assert moved_to_inbox["folder_id"] is None


def test_delete_folder_keeps_runs_in_inbox(tmp_path) -> None:
    db_path = tmp_path / "runs.sqlite3"
    init_storage(db_path)

    folder = create_folder("To delete", db_path)
    run = save_run(
        folder_id=folder["id"],
        title="A run to keep",
        action="learn",
        video_id="dQw4w9WgXcQ",
        video_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        transcript_language="en",
        transcript_is_generated=True,
        model="test-model",
        transcript="[00:00] hello",
        result={"kind": "study_sheet_markdown", "title": "A run to keep", "markdown": "# A run"},
        result_markdown="# A run",
        usage=None,
        db_path=db_path,
    )

    assert delete_folder(folder["id"], db_path)
    assert list_folders(db_path) == []

    detail = get_run(run["id"], db_path)
    assert detail is not None
    assert detail["folder_id"] is None
