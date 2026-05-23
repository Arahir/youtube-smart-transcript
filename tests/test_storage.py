from app.storage import create_folder, get_run, init_storage, list_folders, list_runs, save_run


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
