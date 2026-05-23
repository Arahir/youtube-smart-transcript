from __future__ import annotations

from typing import Any

from app.schemas import Action


def result_to_markdown(action: Action, result: dict[str, Any], video_url: str) -> str:
    if action == "tierlist":
        return _tierlist_to_markdown(result, video_url)
    return str(result.get("markdown") or "# Study notes\n")


def _tierlist_to_markdown(result: dict[str, Any], video_url: str) -> str:
    lines = [
        f"# {_text(result.get('title'), 'Tierlist')}",
        "",
    ]
    summary = _text(result.get("summary"))
    if summary:
        lines.extend([summary, ""])

    lines.extend([f"Confidence: {_text(result.get('confidence'), 'unknown')}", ""])

    not_tierlist_reason = _text(result.get("not_a_tierlist_reason"))
    if not_tierlist_reason:
        lines.extend([f"> {not_tierlist_reason}", ""])

    for index, tier in enumerate(result.get("tiers") or []):
        if not isinstance(tier, dict):
            continue
        lines.extend([f"## {_tier_heading(tier, index)}", ""])
        for item_index, item in enumerate(tier.get("items") or []):
            if not isinstance(item, dict):
                continue
            name = _text(
                _pick(item, ["name", "item", "item_name", "lens", "lens_name", "product", "title"]),
                f"Item {item_index + 1}",
            )
            reason = _text(
                _pick(
                    item,
                    [
                        "reason",
                        "rationale",
                        "justification",
                        "notes",
                        "note",
                        "comment",
                        "explanation",
                        "description",
                        "summary",
                        "why",
                    ],
                )
            )
            timestamp = _markdown_link(item)
            suffix = f": {reason}" if reason else ""
            lines.append(f"- **{name}** ({timestamp}){suffix}")
        lines.append("")

    lines.append(f"Source: {video_url}")
    return "\n".join(_dedupe_blank_lines(lines))


def _tier_heading(tier: dict[str, Any], index: int) -> str:
    rank = _text(tier.get("rank"))
    label = _text(tier.get("label"))
    if rank and label and rank.lower() not in label.lower():
        return f"{rank} · {label}"
    if label:
        return label
    if rank:
        return f"{rank} Tier"
    return f"Tier {index + 1}"


def _markdown_link(item: dict[str, Any]) -> str:
    timestamp = _text(item.get("timestamp"))
    url = _text(item.get("url"))
    if timestamp and url:
        return f"[{timestamp}]({url})"
    return timestamp or url


def _pick(source: dict[str, Any], keys: list[str]) -> Any:
    for key in keys:
        value = source.get(key)
        if _text(value):
            return value
    return None


def _text(value: Any, default: str = "") -> str:
    text = str(value or "").strip()
    if text.lower() in {"undefined", "none", "null"}:
        return default
    return text or default


def _dedupe_blank_lines(lines: list[str]) -> list[str]:
    output: list[str] = []
    for line in lines:
        if line or not output or output[-1]:
            output.append(line)
    return output
