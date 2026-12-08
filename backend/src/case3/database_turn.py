"""Fetch the mcppg answer. A report turn replaces Source. A chat turn does not."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx

from case3.database_ask import fetch_database_answer


def apply_database_source(
    src_path: Path,
    *,
    question: str,
    logs_dir: Path,
    replace_source: bool = True,
    transport: httpx.BaseTransport | None = None,
    on_step: Callable[[str], None] | None = None,
) -> str:
    answer, trace = fetch_database_answer(
        question, transport=transport, on_step=on_step
    )
    if replace_source:
        src_path.write_text(answer, encoding="utf-8")
    logs_dir.mkdir(parents=True, exist_ok=True)
    (logs_dir / "database_trace.json").write_text(
        json.dumps(trace, ensure_ascii=False, default=str),
        encoding="utf-8",
    )
    return answer
