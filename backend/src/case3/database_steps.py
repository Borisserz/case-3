"""Russian lines for one mcppg round. SQL never leaves this module."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any


def label_database_event(event: dict[str, Any]) -> str:
    kind = str(event.get("kind") or "")
    if kind == "think":
        round_n = int(event.get("round") or 1)
        return "Думаю, где искать" if round_n <= 1 else "Сверяю результат"
    if kind == "answer":
        return "Собираю ответ"
    if kind == "tools":
        return _tool_line(event.get("calls"))
    return "Смотрю базу"


def _tool_line(calls: Any) -> str:
    phrases: list[str] = []
    if isinstance(calls, list):
        for call in calls:
            if not isinstance(call, dict):
                continue
            phrase = _phrase(str(call.get("name") or ""), str(call.get("sql") or ""))
            if phrase not in phrases:
                phrases.append(phrase)
    if not phrases:
        return "Смотрю базу"
    if len(phrases) == 1:
        return _cap(phrases[0])
    if len(phrases) == 2:
        return f"{_cap(phrases[0])} и {phrases[1]}"
    return f"{_cap(phrases[0])}, " + ", ".join(phrases[1:-1]) + f" и {phrases[-1]}"


def _phrase(name: str, sql: str) -> str:
    folded = sql.casefold()
    if name == "postgres_mcp_db_context" or name.endswith("_db_context"):
        return "смотрю схему"
    if any(
        token in folded
        for token in ("obj_description", "col_description", "pg_description")
    ):
        return "читаю описания полей"
    if "query" in name:
        return "ищу в таблицах"
    return "смотрю базу"


def _cap(text: str) -> str:
    if not text:
        return text
    return text[:1].upper() + text[1:]


class DatabaseStepFeed:
    """One open step at a time. The previous line closes when the next begins."""

    def __init__(self, publish: Callable[[str, str, str], None]) -> None:
        self._publish = publish
        self._n = 0
        self._current: str | None = None
        self._label = ""

    def push(self, text: str) -> None:
        label = (text or "").strip()
        if not label:
            return
        if self._current:
            self._publish(self._current, "done", self._label)
        self._n += 1
        self._current = f"db_{self._n}"
        self._label = label
        self._publish(self._current, "active", label)

    def close(self) -> None:
        if not self._current:
            return
        self._publish(self._current, "done", self._label)
        self._current = None
