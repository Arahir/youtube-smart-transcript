from app.normalization import normalize_tierlist_result


def test_normalize_tierlist_aliases() -> None:
    raw = {
        "video_title": "Micro 4/3 Lenses Tier List",
        "confidence_level": "high",
        "tiers": [
            {
                "tier": "S",
                "items": [
                    {
                        "lens": "Lumix 12-35 f2.8",
                        "time": "00:57",
                        "justification": "Weather sealed, tiny, fast.",
                    }
                ],
            }
        ],
    }

    result = normalize_tierlist_result(raw)

    assert result["title"] == "Micro 4/3 Lenses Tier List"
    assert result["confidence"] == "high"
    assert result["tiers"][0]["rank"] == "S"
    assert result["tiers"][0]["label"] == "S"
    assert result["tiers"][0]["items"][0] == {
        "lens": "Lumix 12-35 f2.8",
        "time": "00:57",
        "justification": "Weather sealed, tiny, fast.",
        "name": "Lumix 12-35 f2.8",
        "timestamp": "00:57",
        "seconds": 57,
        "reason": "Weather sealed, tiny, fast.",
    }


def test_normalize_tierlist_groups_flat_items() -> None:
    raw = {
        "items": [
            {"item_name": "Lens A", "tier": "A", "seconds": 10, "rationale": "Sharp."},
            {"item_name": "Lens B", "tier": "B", "seconds": 20, "rationale": "Heavy."},
        ]
    }

    result = normalize_tierlist_result(raw)

    assert [tier["rank"] for tier in result["tiers"]] == ["A", "B"]
    assert result["tiers"][0]["items"][0]["name"] == "Lens A"
    assert result["tiers"][1]["items"][0]["reason"] == "Heavy."


def test_normalize_tierlist_skips_empty_aliases() -> None:
    raw = {
        "title": "",
        "video_title": "Fallback title",
        "tiers": [
            {
                "rank": "",
                "tier": "A",
                "items": [
                    {
                        "name": "undefined",
                        "lens_name": "Lens C",
                        "timestamp": "01:10",
                    }
                ],
            }
        ],
    }

    result = normalize_tierlist_result(raw)

    assert result["title"] == "Fallback title"
    assert result["tiers"][0]["rank"] == "A"
    assert result["tiers"][0]["items"][0]["name"] == "Lens C"
    assert result["tiers"][0]["items"][0]["seconds"] == 70
