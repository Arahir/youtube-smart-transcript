from app.openrouter import _prepare_study_sheet_markdown


def test_prepare_study_sheet_markdown_strips_fence() -> None:
    markdown = _prepare_study_sheet_markdown(
        "```markdown\n# Title\n\n- [01:05] Point\n```",
        "https://www.youtube.com/watch?v=abc12345678",
    )

    assert markdown.startswith("# Title")
    assert "```" not in markdown
    assert "[01:05](https://www.youtube.com/watch?v=abc12345678&t=65s)" in markdown


def test_prepare_study_sheet_markdown_links_bare_timestamps() -> None:
    markdown = _prepare_study_sheet_markdown(
        "# Title\n\n- 01:05 Point\n- [02:10](https://example.com) Already linked",
        "https://www.youtube.com/watch?v=abc12345678",
    )

    assert "[01:05](https://www.youtube.com/watch?v=abc12345678&t=65s)" in markdown
    assert "[02:10](https://example.com)" in markdown
