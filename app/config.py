from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache

from dotenv import load_dotenv


load_dotenv()


def _split_csv(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    openrouter_api_key: str | None
    openrouter_model: str
    openrouter_app_title: str
    openrouter_site_url: str | None
    transcript_languages: list[str]
    max_transcript_chars: int


@lru_cache
def get_settings() -> Settings:
    return Settings(
        openrouter_api_key=os.getenv("OPENROUTER_API_KEY"),
        openrouter_model=os.getenv("OPENROUTER_MODEL", "anthropic/claude-sonnet-4.6"),
        openrouter_app_title=os.getenv("OPENROUTER_APP_TITLE", "YouTube Smart Transcribe"),
        openrouter_site_url=os.getenv("OPENROUTER_SITE_URL"),
        transcript_languages=_split_csv(os.getenv("TRANSCRIPT_LANGUAGES", "en,fr")),
        max_transcript_chars=int(os.getenv("MAX_TRANSCRIPT_CHARS", "300000")),
    )
