"""Model cards (Mitchell et al., 2019) rendered from a plain dict.

Design position: a card holds aggregate numbers only, never rows, so it can be committed without
redistributing StatsBomb data (docs/DATA_LICENCES.md). The same dict feeds the markdown, so the
prose cannot drift from the metrics.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any


def fmt_ci(entry: Mapping[str, float], digits: int = 4) -> str:
    """`0.2587 [0.2402, 0.2776]`"""
    return f"{entry['estimate']:.{digits}f} [{entry['lo']:.{digits}f}, {entry['hi']:.{digits}f}]"


def md_table(header: Sequence[str], rows: Sequence[Sequence[Any]]) -> list[str]:
    lines = ["| " + " | ".join(header) + " |", "|" + "|".join("---" for _ in header) + "|"]
    lines += ["| " + " | ".join(str(c) for c in row) + " |" for row in rows]
    return lines


def bullets(items: Sequence[str]) -> list[str]:
    return [f"- {i}" for i in items]


def render_model_card(card: Mapping[str, Any]) -> str:
    """`card` keys: title, summary, details, intended_use, data, tables, limitations, licence."""
    lines = [f"# Model card: {card['title']}", "", card["summary"], ""]
    sections = [
        ("Model details", "details"),
        ("Intended use", "intended_use"),
        ("Data", "data"),
    ]
    for heading, key in sections:
        lines += [f"## {heading}", ""] + bullets(card[key]) + [""]
    for table in card["tables"]:
        lines += [f"## {table['heading']}", ""]
        if table.get("note"):
            lines += [table["note"], ""]
        lines += md_table(table["header"], table["rows"]) + [""]
    if card.get("figures"):
        lines += ["## Figures", ""] + [f"![{alt}]({path})" for alt, path in card["figures"]] + [""]
    lines += ["## Limitations", ""] + bullets(card["limitations"]) + [""]
    lines += ["## Licence and ethics", ""] + bullets(card["licence"]) + [""]
    return "\n".join(lines)
