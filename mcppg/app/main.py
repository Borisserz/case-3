from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agent import ask
from app.config import get_settings
from app.mcp_bridge import PostgresMCP

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

mcp: PostgresMCP | None = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global mcp
    bridge = PostgresMCP(get_settings())
    await bridge.start()
    mcp = bridge
    try:
        yield
    finally:
        await bridge.stop()
        mcp = None


app = FastAPI(title="mcppg", lifespan=lifespan)


def _mcp() -> PostgresMCP:
    if mcp is None:
        raise HTTPException(status_code=503, detail="MCP not ready")
    return mcp


class AskBody(BaseModel):
    message: str = Field(..., min_length=1)


@app.get("/health")
async def health() -> dict[str, Any]:
    b = _mcp()
    return {
        "status": "ok",
        "connection_id": b.connection_id,
        "mcp_pool_size": get_settings().mcp_pool_size,
    }


@app.post("/ask")
async def ask_endpoint(body: AskBody) -> Any:
    """NL → LLM tools (parallel MCP pool) → answer."""
    try:
        return await ask(get_settings(), _mcp(), body.message)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/ask/stream")
async def ask_stream(body: AskBody) -> StreamingResponse:
    """Same ask loop. Each model round is one SSE event, then the answer."""
    queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

    async def on_step(event: dict[str, Any]) -> None:
        await queue.put(event)

    async def worker() -> None:
        try:
            result = await ask(get_settings(), _mcp(), body.message, on_step=on_step)
            await queue.put(
                {
                    "event": "done",
                    "answer": result.get("answer"),
                    "trace": result.get("trace") if isinstance(result.get("trace"), list) else [],
                }
            )
        except Exception:
            await queue.put({"event": "error"})
        finally:
            await queue.put(None)

    async def gen() -> AsyncIterator[str]:
        task = asyncio.create_task(worker())
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                yield f"data: {json.dumps(item, ensure_ascii=False)}\n\n"
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(gen(), media_type="text/event-stream")
