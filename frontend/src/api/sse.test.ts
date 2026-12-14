import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSseParser, type SseEvent } from "./sse.ts";

describe("createSseParser", () => {
  it("parses custom events, multi-line data, comments, and chunk splits", () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((ev) => events.push(ev));

    parser.push(": keepalive\n\nevent: stage\nid: 7\ndata: {\"stage\":\"charts\"");
    parser.push("}\n\nevent: delta\ndata: line 1\ndata: line 2\n\n");
    parser.end();

    assert.deepEqual(events, [
      { event: "stage", id: "7", data: '{"stage":"charts"}' },
      { event: "delta", data: "line 1\nline 2" },
    ]);
  });

  it("handles CRLF line endings and flushes trailing buffer on end", () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((ev) => events.push(ev));
    parser.push("event: done\r\ndata: ok\r\n");
    parser.end();
    assert.deepEqual(events, [{ event: "done", data: "ok" }]);
  });
});
