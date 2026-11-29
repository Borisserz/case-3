"""Detect broken PDF table extraction (words split across many cells)."""

from __future__ import annotations

import re

_SPLIT_FRAG = re.compile(r"[A-Za-zА-Яа-яЁё]{2,}\s+[A-Za-zА-Яа-яЁё]{1,4}$")
_SHORT_ALPHA = re.compile(r"^[A-Za-zА-Яа-яЁё]{1,4}$")


def looks_like_shredded_table_markdown(md: str) -> bool:
    """True when markdown tables look like mid-word column shredding."""
    table_lines = [
        line.strip() for line in md.splitlines() if line.lstrip().startswith("|")
    ]
    if len(table_lines) < 4:
        return False

    token_count = 0
    split_fragments = 0
    wide_rows = 0

    for line in table_lines[:200]:
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        nonempty_cells = [
            cell for cell in cells if cell and set(cell.replace(" ", "")) != {"-"}
        ]
        if len(nonempty_cells) >= 6:
            wide_rows += 1
        for cell in cells:
            if not cell or set(cell) == {"-"}:
                continue
            token_count += 1
            compact = " ".join(cell.split())
            if _SPLIT_FRAG.search(compact) or _SHORT_ALPHA.fullmatch(compact):
                split_fragments += 1

    if token_count < 30:
        return False
    return wide_rows >= 4 and split_fragments >= 8 and split_fragments / token_count >= 0.16


def looks_like_shredded_rows(rows: list[list[object | None]]) -> bool:
    """Same check for a raw grid before it becomes markdown."""
    if len(rows) < 4:
        return False
    width = max((len(row) for row in rows), default=0)
    if width < 6:
        return False
    nonempty: list[str] = []
    for row in rows[:80]:
        for cell in row:
            if cell is None:
                continue
            text = " ".join(str(cell).replace("\n", " ").split())
            if text:
                nonempty.append(text)
    if len(nonempty) < 30:
        return False
    split_n = sum(
        1 for cell in nonempty if _SPLIT_FRAG.search(cell) or _SHORT_ALPHA.fullmatch(cell)
    )
    return split_n / len(nonempty) >= 0.25
