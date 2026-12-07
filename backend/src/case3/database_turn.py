"""Replace this turn's source file with the mcppg answer."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import httpx

from case3.database_ask import fetch_database_answer


def apply_database_source(
    src_path: Path,
    *,
    question: str,
    logs_dir: Path,
    transport: httpx.BaseTransport | None = None,
) -> str:
    answer, trace = fetch_database_answer(question, transport=transport)
    src_path.write_text(answer, encoding="utf-8")
    logs_dir.mkdir(parents=True, exist_ok=True)
    (logs_dir / "database_trace.json").write_text(
        json.dumps(trace, ensure_ascii=False, default=str),
        encoding="utf-8",
    )
    return answer
