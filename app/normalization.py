from __future__ import annotations

import re
from typing import Any

from app.schemas import Action
from app.transcript import format_timestamp


def normalize_analysis_result(action: Action, result: dict[str, Any]) -> dict[str, Any]:
    if action == "tierlist":
        return normalize_tierlist_result(result)
    return normalize_study_sheet_result(result)


def normalize_tierlist_result(result: dict[str, Any]) -> dict[str, Any]:
    tiers = _as_list(_pick(result, ["tiers", "tierlist", "tier_list", "rankings", "ranking"]))
    if not tiers:
        tiers = _group_flat_tier_items(result)

    normalized_tiers = [
        _normalize_tier(tier, index)
        for index, tier in enumerate(tiers)
        if isinstance(tier, dict)
    ]

    return {
        **result,
        "kind": "tierlist",
        "title": _clean_text(
            _pick(result, ["title", "video_title", "topic", "name"]),
            default="Tierlist",
        ),
        "summary": _clean_text(_pick(result, ["summary", "resume", "description"])),
        "confidence": _normalize_confidence(
            _pick(result, ["confidence", "confidence_level", "certainty"])
        ),
        "not_a_tierlist_reason": _clean_optional_text(
            _pick(
                result,
                [
                    "not_a_tierlist_reason",
                    "not_tierlist_reason",
                    "reason_not_tierlist",
                    "why_not_tierlist",
                ],
            )
        ),
        "tiers": normalized_tiers,
    }


def normalize_study_sheet_result(result: dict[str, Any]) -> dict[str, Any]:
    return {
        **result,
        "kind": "study_sheet",
        "title": _clean_text(
            _pick(result, ["title", "video_title", "topic", "name"]),
            default="Study notes",
        ),
        "thesis": _clean_text(_pick(result, ["thesis", "these", "main_thesis"])),
        "summary": _clean_text(_pick(result, ["summary", "resume", "description"])),
        "key_points": [
            _normalize_timestamped_object(
                item,
                title_aliases=["heading", "title", "point", "topic", "name"],
                text_aliases=["notes", "note", "details", "description", "summary"],
                text_key="notes",
                default_title=f"Idee cle {index + 1}",
            )
            for index, item in enumerate(_as_list(_pick(result, ["key_points", "points", "ideas"])))
            if isinstance(item, dict)
        ],
        "concepts": [
            _normalize_timestamped_object(
                item,
                title_aliases=["name", "concept", "title", "topic"],
                text_aliases=["explanation", "description", "definition", "summary"],
                text_key="explanation",
                default_title=f"Concept {index + 1}",
            )
            for index, item in enumerate(_as_list(_pick(result, ["concepts", "notions"])))
            if isinstance(item, dict)
        ],
        "questions": [
            _clean_text(question)
            for question in _as_list(_pick(result, ["questions", "review_questions"]))
            if _clean_text(question)
        ],
        "go_deeper": [
            _normalize_timestamped_object(
                item,
                title_aliases=["topic", "title", "name", "subject"],
                text_aliases=["why", "reason", "description", "explanation"],
                text_key="why",
                default_title=f"Passage {index + 1}",
            )
            for index, item in enumerate(_as_list(_pick(result, ["go_deeper", "deep_dive", "moments"])))
            if isinstance(item, dict)
        ],
    }


def _normalize_tier(tier: dict[str, Any], index: int) -> dict[str, Any]:
    rank = _clean_text(
        _pick(tier, ["rank", "tier", "tier_name", "category", "grade", "level"]),
        default=f"Tier {index + 1}",
    )
    label = _clean_text(
        _pick(tier, ["label", "name", "title", "description"]),
        default=rank,
    )
    items = _as_list(_pick(tier, ["items", "lenses", "entries", "products", "ranked_items"]))

    return {
        **tier,
        "rank": rank,
        "label": label,
        "items": [
            _normalize_tier_item(item, item_index)
            for item_index, item in enumerate(items)
            if isinstance(item, dict)
        ],
    }


def _normalize_tier_item(item: dict[str, Any], index: int) -> dict[str, Any]:
    seconds = _parse_seconds(_pick(item, ["seconds", "start_seconds", "timestamp_seconds", "time_seconds"]))
    timestamp = _clean_text(_pick(item, ["timestamp", "time", "start", "at"]))
    if seconds is None:
        seconds = _parse_seconds(timestamp)
    if not timestamp and seconds is not None:
        timestamp = format_timestamp(seconds)

    name = _clean_text(
        _pick(
            item,
            [
                "name",
                "item",
                "item_name",
                "lens",
                "lens_name",
                "product",
                "product_name",
                "title",
                "object",
                "subject",
            ],
        ),
        default=f"Item {index + 1}",
    )
    reason = _clean_text(
        _pick(
            item,
            [
                "reason",
                "rationale",
                "justification",
                "notes",
                "note",
                "comment",
                "commentary",
                "explanation",
                "description",
                "summary",
                "why",
            ],
        )
    )

    return {
        **item,
        "name": name,
        "timestamp": timestamp,
        "seconds": seconds if seconds is not None else 0,
        "reason": reason,
    }


def _normalize_timestamped_object(
    item: dict[str, Any],
    *,
    title_aliases: list[str],
    text_aliases: list[str],
    text_key: str,
    default_title: str,
) -> dict[str, Any]:
    seconds = _parse_seconds(_pick(item, ["seconds", "start_seconds", "timestamp_seconds", "time_seconds"]))
    timestamp = _clean_text(_pick(item, ["timestamp", "time", "start", "at"]))
    if seconds is None:
        seconds = _parse_seconds(timestamp)
    if not timestamp and seconds is not None:
        timestamp = format_timestamp(seconds)

    text_value = _pick(item, text_aliases)
    normalized_text: str | list[str]
    if text_key == "notes":
        normalized_text = [
            _clean_text(note)
            for note in _as_list(text_value)
            if _clean_text(note)
        ]
        if not normalized_text and _clean_text(text_value):
            normalized_text = [_clean_text(text_value)]
    else:
        normalized_text = _clean_text(text_value)

    return {
        **item,
        "heading" if text_key == "notes" else "name" if text_key == "explanation" else "topic": _clean_text(
            _pick(item, title_aliases),
            default=default_title,
        ),
        "timestamp": timestamp,
        "seconds": seconds if seconds is not None else 0,
        text_key: normalized_text,
    }


def _group_flat_tier_items(result: dict[str, Any]) -> list[dict[str, Any]]:
    items = _as_list(_pick(result, ["items", "ranked_items", "lenses", "entries"]))
    grouped: dict[str, list[dict[str, Any]]] = {}
    for item in items:
        if not isinstance(item, dict):
            continue
        rank = _clean_text(
            _pick(item, ["rank", "tier", "tier_name", "category", "grade", "level"]),
            default="Tier",
        )
        grouped.setdefault(rank, []).append(item)

    return [
        {"rank": rank, "label": rank, "items": grouped_items}
        for rank, grouped_items in grouped.items()
    ]


def _pick(source: dict[str, Any], keys: list[str]) -> Any:
    lower_map = {key.lower(): value for key, value in source.items()}
    for key in keys:
        if key in source and not _is_missing_value(source[key]):
            return source[key]
        value = lower_map.get(key.lower())
        if not _is_missing_value(value):
            return value
    return None


def _as_list(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    return [value]


def _clean_text(value: Any, default: str = "") -> str:
    if isinstance(value, list):
        value = ", ".join(_clean_text(item) for item in value if _clean_text(item))
    text = str(value or "").strip()
    if not text or text.lower() in {"undefined", "none", "null"}:
        return default
    return text


def _is_missing_value(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        return not value.strip() or value.strip().lower() in {"undefined", "none", "null"}
    return False


def _clean_optional_text(value: Any) -> str | None:
    text = _clean_text(value)
    return text or None


def _normalize_confidence(value: Any) -> str:
    text = _clean_text(value).lower()
    if text in {"high", "medium", "low"}:
        return text
    if text in {"haute", "elevee", "élevée", "strong"}:
        return "high"
    if text in {"moyenne", "moderate"}:
        return "medium"
    if text in {"basse", "faible", "weak"}:
        return "low"
    return "medium"


def _parse_seconds(value: Any) -> int | None:
    if isinstance(value, int):
        return max(0, value)
    if isinstance(value, float):
        return max(0, int(value))

    text = _clean_text(value)
    if not text:
        return None
    if text.isdigit():
        return int(text)

    timestamp_match = re.search(r"(?:(\d{1,2}):)?(\d{1,2}):(\d{2})", text)
    if timestamp_match:
        hours = int(timestamp_match.group(1) or 0)
        minutes = int(timestamp_match.group(2))
        seconds = int(timestamp_match.group(3))
        return hours * 3600 + minutes * 60 + seconds

    number_match = re.search(r"\d+", text)
    if number_match:
        return int(number_match.group(0))
    return None
