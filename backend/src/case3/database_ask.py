"""HTTP client for the vendored mcppg service. Does not import mcppg code."""

from __future__ import annotations

import os
from typing import Any

import httpx

_USER_MESSAGE = "База не ответила"
_STOPPED_ROUNDS = "stopped: too many tool rounds."


class DatabaseAskError(RuntimeError):
    def __init__(self) -> None:
        super().__init__(_USER_MESSAGE)


def mcppg_base_url() -> str:
    raw = (os.environ.get("MCPPG_URL") or "http://127.0.0.1:8020").strip()
    return raw.rstrip("/") or "http://127.0.0.1:8020"


def _timeout_sec() -> float:
    raw = (os.environ.get("MCPPG_TIMEOUT_SEC") or "180").strip() or "180"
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


def fetch_database_answer(
    question: str,
    *,
    transport: httpx.BaseTransport | None = None,
) -> tuple[str, list[Any]]:
    text = (question or "").strip()
    if not text:
        raise DatabaseAskError()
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
