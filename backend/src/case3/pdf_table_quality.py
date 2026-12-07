"""Detect broken PDF table extraction (words split across many cells)."""

from __future__ import annotations

import re
from collections import Counter

_SPLIT_FRAG = re.compile(r"[A-Za-zА-Яа-яЁё]{2,}\s+[A-Za-zА-Яа-яЁё]{1,4}$")
_SHORT_ALPHA = re.compile(r"^[A-Za-zА-Яа-яЁё]{1,4}$")
_LEADER_DOTS = re.compile(r"^[\s.·•…]+$")
_HAS_LEADER = re.compile(r"(?:\.\s*){3,}|\.{3,}")
_NUM_TOKEN = re.compile(r"^[+\-−]?\d[\d\s\u00a0]*(?:[.,]\d+)?%?$")
_SECTION_NUM = re.compile(r"^\d{1,2}(?:\.\d{1,2}){0,3}$")
_WORDISH = re.compile(r"[A-Za-zА-Яа-яЁё]")


def _cell_text(cell: object | None) -> str:
    if cell is None:
        return ""
    return " ".join(str(cell).replace("\n", " ").split())


def _is_shred_token(text: str) -> bool:
    if not text:
        return False
    if _LEADER_DOTS.fullmatch(text) or _HAS_LEADER.search(text):
        return True
    if _SHORT_ALPHA.fullmatch(text) or _SPLIT_FRAG.search(text):
        return True
    # Mid-word column crumbs: "сание", "пред", "приятия" without spaces.
    # Title-case labels («Минск», «Брестская») are whole words — skip them.
    if (
        3 <= len(text) <= 12
        and text[:1].islower()
        and _WORDISH.search(text)
        and " " not in text
        and not _NUM_TOKEN.fullmatch(text)
        and not text.endswith((".", ";", ":", ",", ")", "]"))
    ):
        letters = sum(1 for ch in text if ch.isalpha())
        if letters >= max(3, len(text) - 1):
            return True
    return False


def _nonempty_cells(rows: list[list[object | None]], *, limit_rows: int = 120) -> list[str]:
    out: list[str] = []
    for row in rows[:limit_rows]:
        for cell in row:
            text = _cell_text(cell)
            if text:
                out.append(text)
    return out


def looks_like_shredded_table_markdown(md: str) -> bool:
    """True when markdown tables look like mid-word column shredding."""
    table_lines = [
        line.strip() for line in md.splitlines() if line.lstrip().startswith("|")
    ]
    if len(table_lines) < 4:
        return False

    token_count = 0
    shred_tokens = 0
    wide_rows = 0
    leader_rows = 0
    lower_starts = 0

    for line in table_lines[:240]:
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        nonempty_cells = [
            cell for cell in cells if cell and set(cell.replace(" ", "")) != {"-"}
        ]
        if len(nonempty_cells) >= 4:
            wide_rows += 1
        if (
            sum(
                1
                for cell in nonempty_cells
                if _HAS_LEADER.search(cell) or _LEADER_DOTS.fullmatch(cell)
            )
            >= 1
        ):
            leader_rows += 1
        for cell in cells:
            if not cell or set(cell) == {"-"}:
                continue
            token_count += 1
            if _is_shred_token(cell):
                shred_tokens += 1
            if cell[:1].islower():
                lower_starts += 1

    if token_count < 20:
        return False
    if leader_rows >= 3 and shred_tokens / token_count >= 0.10:
        return True
    if wide_rows >= 3 and lower_starts / token_count >= 0.22:
        return True
    return wide_rows >= 3 and shred_tokens / token_count >= 0.14


def looks_like_shredded_rows(rows: list[list[object | None]]) -> bool:
    """Same check for a raw grid before it becomes markdown."""
    if len(rows) < 3:
        return False
    width = max((len(row) for row in rows), default=0)
    if width < 4:
        return False
    nonempty = _nonempty_cells(rows, limit_rows=100)
    if len(nonempty) < 16:
        return False
    leader_hits = 0
    for row in rows[:100]:
        row_leaders = sum(
            1
            for cell in row
            if (_text := _cell_text(cell))
            and (_LEADER_DOTS.fullmatch(_text) or _HAS_LEADER.search(_text))
        )
        if row_leaders >= 1:
            leader_hits += 1
    shred_n = sum(1 for cell in nonempty if _is_shred_token(cell))
    ratio = shred_n / len(nonempty)
    lower_starts = sum(1 for cell in nonempty if cell[:1].islower())
    if leader_hits >= 3 and ratio >= 0.10:
        return True
    if lower_starts / len(nonempty) >= 0.22 and ratio >= 0.08:
        return True
    return ratio >= 0.18


def looks_like_column_wrap_shred(rows: list[list[object | None]]) -> bool:
    """Prose lines cut into 3–6 columns mid-word (thesis / Word PDF)."""
    if len(rows) < 5:
        return False
    width = max((len(row) for row in rows), default=0)
    if width < 3 or width > 6:
        return False
    nonempty = _nonempty_cells(rows, limit_rows=100)
    if len(nonempty) < 16:
        return False
    numeric = sum(1 for cell in nonempty if _NUM_TOKEN.fullmatch(cell))
    if numeric / len(nonempty) > 0.18:
        return False
    avg_len = sum(len(cell) for cell in nonempty) / len(nonempty)
    if not (6.0 <= avg_len <= 42.0):
        return False
    lower_starts = sum(1 for cell in nonempty if cell[:1].islower())
    hyphen_end = sum(1 for cell in nonempty if cell.endswith("-"))
    if lower_starts / len(nonempty) >= 0.2 or hyphen_end >= 3:
        return True
    # Many short-ish fragments without spaces.
    nospace = sum(
        1
        for cell in nonempty
        if 4 <= len(cell) <= 22
        and " " not in cell
        and _WORDISH.search(cell)
        and not _NUM_TOKEN.fullmatch(cell)
    )
    return nospace / len(nonempty) >= 0.18


def looks_like_toc_leaders(rows: list[list[object | None]]) -> bool:
    """Table of contents: dotted leaders + page numbers, not a data grid."""
    if len(rows) < 4:
        return False
    nonempty = _nonempty_cells(rows, limit_rows=120)
    if len(nonempty) < 8:
        return False
    leaders = sum(
        1 for cell in nonempty if _HAS_LEADER.search(cell) or _LEADER_DOTS.fullmatch(cell)
    )
    if leaders < 3:
        return False
    page_like = sum(1 for cell in nonempty if _SECTION_NUM.fullmatch(cell))
    return leaders / len(nonempty) >= 0.12 and page_like >= 2


def looks_like_prose_grid(rows: list[list[object | None]]) -> bool:
    """Body text / thesis pages that pdfplumber wraps as a 2–4 column 'table'."""
    if looks_like_column_wrap_shred(rows) or looks_like_toc_leaders(rows):
        return True
    if len(rows) < 4:
        return False
    width = max((len(row) for row in rows), default=0)
    if width < 2 or width > 5:
        return False
    nonempty = _nonempty_cells(rows, limit_rows=120)
    if len(nonempty) < 8:
        return False
    # Section nums / page nums alone should not keep a paragraph grid.
    data_numeric = sum(
        1
        for cell in nonempty
        if _NUM_TOKEN.fullmatch(cell) and not _SECTION_NUM.fullmatch(cell)
    )
    long_prose = sum(1 for cell in nonempty if len(cell) >= 36)
    if long_prose >= 3 and data_numeric / len(nonempty) <= 0.2:
        return True
    # Repeated sticky fragments in the last column (extractor bleed).
    if width >= 2:
        last_vals = [_cell_text(row[-1] if row else None) for row in rows[:80]]
        last_vals = [value for value in last_vals if value]
        if len(last_vals) >= 8:
            top_n, top_c = Counter(last_vals).most_common(1)[0]
            if (
                top_c >= 5
                and len(top_n) <= 40
                and not _NUM_TOKEN.fullmatch(top_n)
                and top_c / len(last_vals) >= 0.35
            ):
                return True
    return False
