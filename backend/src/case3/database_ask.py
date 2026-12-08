"""HTTP client for the vendored mcppg service. Does not import mcppg code."""

from __future__ import annotations

import json
import os
from collections.abc import Callable
from typing import Any

import httpx

from case3.database_steps import label_database_event

_USER_MESSAGE = "База не ответила"
_STOPPED_ROUNDS = "stopped: too many tool rounds."


class DatabaseAskError(RuntimeError):
    def __init__(self) -> None:
        super().__init__(_USER_MESSAGE)


def mcppg_base_url() -> str:
    raw = (os.environ.get("MCPPG_URL") or "http://127.0.0.1:8020").strip()
    return raw.rstrip("/") or "http://127.0.0.1:8020"


def _timeout_sec() -> float:
    raw = (os.environ.get("MCPPG_TIMEOUT_SEC") or "420").strip() or "420"
    try:
        return max(5.0, float(raw))
    except ValueError:
        return 180.0


def database_health(
    *,
    transport: httpx.BaseTransport | None = None,
    timeout: float = 3.0,
) -> bool:
    url = f"{mcppg_base_url()}/health"
    try:
        with httpx.Client(transport=transport, timeout=timeout) as client:
            response = client.get(url)
    except httpx.HTTPError:
        return False
    if response.status_code != 200:
        return False
    try:
        payload = response.json()
    except ValueError:
        return False
    return isinstance(payload, dict) and payload.get("status") == "ok"


def _answer_from_payload(payload: Any) -> tuple[str, list[Any]]:
    if not isinstance(payload, dict):
        raise DatabaseAskError()
    answer = payload.get("answer")
    if not isinstance(answer, str) or not answer.strip():
        raise DatabaseAskError()
    if answer.strip().casefold() == _STOPPED_ROUNDS:
        raise DatabaseAskError()
    trace = payload.get("trace")
    if not isinstance(trace, list):
        trace = []
    return answer.strip(), trace


def _read_stream_line(
    line: str,
    on_step: Callable[[str], None] | None,
) -> tuple[str, list[Any]] | None:
    raw = (line or "").strip()
    if not raw.startswith("data:"):
        return None
    try:
        payload = json.loads(raw[5:].strip())
    except ValueError as exc:
        raise DatabaseAskError() from exc
    if not isinstance(payload, dict):
        raise DatabaseAskError()
    event = str(payload.get("event") or "")
    if event == "step":
        if on_step is not None:
            on_step(label_database_event(payload))
        return None
    if event == "error":
        raise DatabaseAskError()
    if event == "done":
        return _answer_from_payload(payload)
    return None


def fetch_database_answer(
    question: str,
    *,
    transport: httpx.BaseTransport | None = None,
    on_step: Callable[[str], None] | None = None,
) -> tuple[str, list[Any]]:
    text = (question or "").strip()
    if not text:
        raise DatabaseAskError()
    if on_step is not None:
        streamed = _try_stream(text, transport=transport, on_step=on_step)
        if streamed is not None:
            return streamed
        on_step("Смотрю базу")
    return _fetch_json(text, transport=transport)


def _try_stream(
    text: str,
    *,
    transport: httpx.BaseTransport | None,
    on_step: Callable[[str], None],
) -> tuple[str, list[Any]] | None:
    url = f"{mcppg_base_url()}/ask/stream"
    try:
        with httpx.Client(transport=transport, timeout=_timeout_sec()) as client:
            with client.stream("POST", url, json={"message": text}) as response:
                if response.status_code == 404:
                    response.read()
                    return None
                if response.status_code != 200:
                    response.read()
                    raise DatabaseAskError()
                ctype = response.headers.get("content-type", "")
                if "text/event-stream" not in ctype:
                    response.read()
                    return None
                found: tuple[str, list[Any]] | None = None
                for line in response.iter_lines():
                    item = _read_stream_line(line, on_step)
                    if item is not None:
                        found = item
                if found is None:
                    raise DatabaseAskError()
                return found
    except DatabaseAskError:
        raise
    except httpx.HTTPError as exc:
        raise DatabaseAskError() from exc


def _fetch_json(
    text: str,
    *,
    transport: httpx.BaseTransport | None,
) -> tuple[str, list[Any]]:
    url = f"{mcppg_base_url()}/ask"
    try:
        with httpx.Client(transport=transport, timeout=_timeout_sec()) as client:
            response = client.post(url, json={"message": text})
    except httpx.HTTPError as exc:
        raise DatabaseAskError() from exc
    if response.status_code != 200:
        raise DatabaseAskError()
    try:
        payload = response.json()
    except ValueError as exc:
        raise DatabaseAskError() from exc
    return _answer_from_payload(payload)
