from __future__ import annotations

import json
import re
from typing import Any

import httpx

from app.config import Settings


OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"


class OpenRouterError(RuntimeError):
    """Raised when OpenRouter cannot return usable analysis."""


TIERLIST_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "kind",
        "title",
        "summary",
        "confidence",
        "not_a_tierlist_reason",
        "tiers",
    ],
    "properties": {
        "kind": {"type": "string", "enum": ["tierlist"]},
        "title": {"type": "string"},
        "summary": {"type": "string"},
        "confidence": {"type": "string", "enum": ["high", "medium", "low"]},
        "not_a_tierlist_reason": {"type": ["string", "null"]},
        "tiers": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["rank", "label", "items"],
                "properties": {
                    "rank": {"type": "string", "minLength": 1},
                    "label": {"type": "string", "minLength": 1},
                    "items": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "additionalProperties": False,
                            "required": ["name", "timestamp", "seconds", "reason"],
                            "properties": {
                                "name": {"type": "string"},
                                "timestamp": {"type": "string"},
                                "seconds": {"type": "integer", "minimum": 0},
                                "reason": {"type": "string"},
                            },
                        },
                    },
                },
            },
        },
    },
}


STUDY_SHEET_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "kind",
        "title",
        "thesis",
        "summary",
        "key_points",
        "concepts",
        "questions",
        "go_deeper",
    ],
    "properties": {
        "kind": {"type": "string", "enum": ["study_sheet"]},
        "title": {"type": "string"},
        "thesis": {"type": "string"},
        "summary": {"type": "string"},
        "key_points": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["heading", "timestamp", "seconds", "notes"],
                "properties": {
                    "heading": {"type": "string"},
                    "timestamp": {"type": "string"},
                    "seconds": {"type": "integer", "minimum": 0},
                    "notes": {"type": "array", "items": {"type": "string"}},
                },
            },
        },
        "concepts": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["name", "explanation", "timestamp", "seconds"],
                "properties": {
                    "name": {"type": "string"},
                    "explanation": {"type": "string"},
                    "timestamp": {"type": "string"},
                    "seconds": {"type": "integer", "minimum": 0},
                },
            },
        },
        "questions": {"type": "array", "items": {"type": "string"}},
        "go_deeper": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["topic", "timestamp", "seconds", "why"],
                "properties": {
                    "topic": {"type": "string"},
                    "timestamp": {"type": "string"},
                    "seconds": {"type": "integer", "minimum": 0},
                    "why": {"type": "string"},
                },
            },
        },
    },
}


TIMESTAMP_RE = re.compile(r"(?:(\d{1,2}):)?(\d{1,2}):(\d{2})")


def _schema_response_format(name: str, schema: dict[str, Any]) -> dict[str, Any]:
    return {
        "type": "json_schema",
        "json_schema": {
            "name": name,
            "strict": True,
            "schema": schema,
        },
    }


def _headers(settings: Settings) -> dict[str, str]:
    if not settings.openrouter_api_key:
        raise OpenRouterError("OPENROUTER_API_KEY is not set.")

    headers = {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "Content-Type": "application/json",
        "X-OpenRouter-Title": settings.openrouter_app_title,
    }
    if settings.openrouter_site_url:
        headers["HTTP-Referer"] = settings.openrouter_site_url
    return headers


def _extract_content(data: dict[str, Any]) -> str:
    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise OpenRouterError("OpenRouter returned an unexpected response shape.") from exc

    if isinstance(content, str):
        return content

    if isinstance(content, list):
        parts = [
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and part.get("type") in {"text", "output_text"}
        ]
        return "\n".join(parts)

    raise OpenRouterError("OpenRouter returned non-text content.")


def _parse_json_content(content: str) -> dict[str, Any]:
    text = content.strip()
    fenced = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1).strip()

    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        raise OpenRouterError("The model returned text that was not valid JSON.") from exc

    if not isinstance(parsed, dict):
        raise OpenRouterError("The model returned JSON, but not a JSON object.")
    return parsed


def _base_payload(
    settings: Settings,
    system_prompt: str,
    user_prompt: str,
    schema_name: str,
    schema: dict[str, Any],
) -> dict[str, Any]:
    return {
        "model": settings.openrouter_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.2,
        "max_tokens": 6000,
        "response_format": _schema_response_format(schema_name, schema),
    }


async def _send_chat_completion(
    settings: Settings,
    payload: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    async with httpx.AsyncClient(timeout=120) as client:
        response = await client.post(
            OPENROUTER_CHAT_URL,
            headers=_headers(settings),
            json=payload,
        )

        if response.status_code == 400 and payload.get("response_format", {}).get("type") == "json_schema":
            fallback_payload = {**payload, "response_format": {"type": "json_object"}}
            response = await client.post(
                OPENROUTER_CHAT_URL,
                headers=_headers(settings),
                json=fallback_payload,
            )

    if response.status_code >= 400:
        raise OpenRouterError(
            f"OpenRouter returned HTTP {response.status_code}: {response.text[:500]}"
        )

    data = response.json()
    return _parse_json_content(_extract_content(data)), data.get("usage")


async def _send_text_completion(
    settings: Settings,
    payload: dict[str, Any],
) -> tuple[str, dict[str, Any] | None]:
    async with httpx.AsyncClient(timeout=120) as client:
        response = await client.post(
            OPENROUTER_CHAT_URL,
            headers=_headers(settings),
            json=payload,
        )

    if response.status_code >= 400:
        raise OpenRouterError(
            f"OpenRouter returned HTTP {response.status_code}: {response.text[:500]}"
        )

    data = response.json()
    return _extract_content(data).strip(), data.get("usage")


async def analyze_tierlist(
    *,
    transcript: str,
    transcript_language: str | None,
    video_url: str,
    settings: Settings,
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    system_prompt = (
        "You are a meticulous video analyst. Return only valid JSON. "
        "Write user-facing fields in the same language as the transcript/video. "
        "Do not translate the content to another language. "
        "Do not guess: if the video is not a tier list, return confidence low, "
        "an empty tiers list, and explain why in the transcript language."
    )
    user_prompt = f"""
Video: {video_url}
Transcript language code: {transcript_language or "unknown"}

Timestamped transcript:
{transcript}

Task:
- Determine whether the video is a tier list, tier ranking, or equivalent format.
- Write title, summary, labels, item names, and reasons in the transcript/video language.
- If yes, extract each tier in the video's final ranking order.
- For each item, provide the timestamp where the item is introduced or evaluated, the seconds value, and a short reason.
- Group items by final tier, not just by order of appearance.
- The rank field must always contain a visible short tier name: S, A, B, C, D, F, "Top", etc. It must never be empty, ".", "-", or a bullet.
- The label field must be readable for display: "S Tier", "A Tier", "Excellent", "Avoid", etc.
- Use tier names as they appear in the video when possible.
- If the creator moves or revises an item, keep the final ranking and choose the most useful timestamp.
"""
    payload = _base_payload(
        settings=settings,
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        schema_name="tierlist_analysis",
        schema=TIERLIST_SCHEMA,
    )
    return await _send_chat_completion(settings, payload)


async def analyze_study_sheet(
    *,
    transcript: str,
    transcript_language: str | None,
    video_url: str,
    settings: Settings,
    depth: str = "standard",
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    is_deep = depth == "deep"
    task_prompt = _deep_study_prompt(video_url) if is_deep else _standard_study_prompt(video_url)
    system_prompt = (
        "You turn videos into useful, precise, actionable study notes. "
        "Return only Markdown, with no code fence, no JSON, and no preamble. "
        "Write in the same language as the transcript/video. Do not translate. "
        "Every important point must include a clickable timestamp link to the video."
    )
    user_prompt = f"""
Video: {video_url}
Transcript language code: {transcript_language or "unknown"}

Timestamped transcript:
{transcript}

{task_prompt}
"""
    payload = {
        "model": settings.openrouter_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.2,
        "max_tokens": 9000 if is_deep else 6000,
    }
    markdown, usage = await _send_text_completion(settings, payload)
    markdown = _prepare_study_sheet_markdown(markdown, video_url)
    return {
        "kind": "deep_study_sheet_markdown" if is_deep else "study_sheet_markdown",
        "depth": depth,
        "title": _extract_markdown_title(markdown),
        "markdown": markdown,
    }, usage


def _standard_study_prompt(video_url: str) -> str:
    return f"""
Task:
- Create concise but dense study notes in Markdown.
- Write the whole output in the transcript/video language.
- Start with an H1 title.
- Use these H2 sections, translated naturally into the transcript/video language:
  - Central thesis
  - Summary
  - Key ideas
  - Concepts to remember
  - Review questions
  - Passages to revisit
- For every key idea, concept, and passage to revisit, add a clickable Markdown timestamp link.
- Expected link format: [MM:SS]({video_url}&t=SECONDSs)
- The notes must be useful without rewatching the whole video.
- Do not quote long passages verbatim: synthesize the ideas.
- Return only the final Markdown.
"""


def _deep_study_prompt(video_url: str) -> str:
    return f"""
Task:
- Create advanced learning notes in Markdown for a dense or important video.
- Write the whole output in the transcript/video language.
- Start with an H1 title.
- Prefer depth over brevity, but avoid filler and repetition.
- Use these H2 sections, translated naturally into the transcript/video language:
  - Central thesis
  - Detailed summary
  - Argument map
  - Key ideas
  - Concepts and definitions
  - Examples, evidence, and mechanisms
  - Assumptions and limits
  - Mental models or frameworks
  - Review questions
  - Passages to revisit
  - Practical takeaways
- For every key idea, concept, example, assumption, review section, and passage to revisit, add a clickable Markdown timestamp link when the transcript supports it.
- Expected link format: [MM:SS]({video_url}&t=SECONDSs)
- Explain relationships between ideas, not only isolated bullet points.
- Highlight uncertainty when the video is ambiguous.
- Do not quote long passages verbatim: synthesize the ideas.
- Return only the final Markdown.
"""


def _prepare_study_sheet_markdown(markdown: str, video_url: str) -> str:
    markdown = _strip_markdown_fence(markdown.strip())
    markdown = _link_bare_timestamp_brackets(markdown, video_url)
    markdown = _link_bare_timestamps(markdown, video_url)
    return markdown


def _strip_markdown_fence(markdown: str) -> str:
    fenced = re.fullmatch(r"```(?:markdown|md)?\s*(.*?)```", markdown, re.DOTALL)
    if fenced:
        return fenced.group(1).strip()
    return markdown


def _extract_markdown_title(markdown: str) -> str:
    for line in markdown.splitlines():
        if line.startswith("# "):
            return line.removeprefix("# ").strip()
    return "Study notes"


def _link_bare_timestamp_brackets(markdown: str, video_url: str) -> str:
    def replace(match: re.Match[str]) -> str:
        timestamp = match.group(1)
        return f"[{timestamp}]({_timestamp_url(video_url, timestamp)})"

    return re.sub(r"\[([0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?)\](?!\()", replace, markdown)


def _link_bare_timestamps(markdown: str, video_url: str) -> str:
    def replace(match: re.Match[str]) -> str:
        timestamp = match.group(0)
        start = match.start()
        end = match.end()
        if start > 0 and markdown[start - 1] == "[":
            return timestamp
        if end + 1 < len(markdown) and markdown[end : end + 2] == "](":
            return timestamp
        return f"[{timestamp}]({_timestamp_url(video_url, timestamp)})"

    return re.sub(r"(?<!\d)(?:(?:\d{1,2}:)?\d{1,2}:\d{2})(?!\d)", replace, markdown)


def _timestamp_url(video_url: str, timestamp: str) -> str:
    match = TIMESTAMP_RE.fullmatch(timestamp.strip())
    if not match:
        return video_url

    hours = int(match.group(1) or 0)
    minutes = int(match.group(2))
    seconds = int(match.group(3))
    total_seconds = hours * 3600 + minutes * 60 + seconds
    separator = "&" if "?" in video_url else "?"
    return f"{video_url}{separator}t={total_seconds}s"
