from app.transcript import extract_video_id, format_timestamp, youtube_timestamp_url


def test_extract_video_id_from_watch_url() -> None:
    assert (
        extract_video_id("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=43s")
        == "dQw4w9WgXcQ"
    )


def test_extract_video_id_from_short_url() -> None:
    assert extract_video_id("https://youtu.be/dQw4w9WgXcQ") == "dQw4w9WgXcQ"


def test_format_timestamp() -> None:
    assert format_timestamp(65) == "01:05"
    assert format_timestamp(3661) == "01:01:01"


def test_youtube_timestamp_url() -> None:
    assert (
        youtube_timestamp_url("dQw4w9WgXcQ", 65)
        == "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=65s"
    )
