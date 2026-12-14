/** Fetch-based SSE stream client supporting custom headers (X-Workspace-Id, Auth). */

import { apiFetch } from "./client";

export type SseEvent = {
  event: string;
  data: string;
  id?: string;
};

export type SseHandlers = {
  onOpen?: () => void;
  onEvent: (ev: SseEvent) => void;
  onError?: (err: unknown) => void;
};

/** Parse SSE chunks incrementally. Exposed for unit tests. */
export function createSseParser(onDispatch: (ev: SseEvent) => void) {
  let buffer = "";
  let eventName = "message";
  let eventId: string | undefined;
  let dataLines: string[] = [];

  const dispatch = () => {
    if (dataLines.length === 0) {
      eventName = "message";
      eventId = undefined;
      return;
    }
    onDispatch({
      event: eventName || "message",
      data: dataLines.join("\n"),
      ...(eventId !== undefined ? { id: eventId } : {}),
    });
    eventName = "message";
    eventId = undefined;
    dataLines = [];
  };

  const processLine = (rawLine: string) => {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line === "") {
      dispatch();
      return;
    }
    if (line.startsWith(":")) return;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);

    if (field === "event") eventName = value || "message";
    else if (field === "data") dataLines.push(value);
    else if (field === "id") eventId = value;
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      let nl = buffer.indexOf("\n");
      while (nl !== -1) {
        processLine(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
        nl = buffer.indexOf("\n");
      }
    },
    end() {
      if (buffer.length > 0) {
        processLine(buffer);
        buffer = "";
      }
      dispatch();
    },
  };
}

export function openSseStream(
  path: string,
  handlers: SseHandlers,
  fetchImpl: typeof apiFetch = apiFetch,
): () => void {
  const controller = new AbortController();
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    controller.abort();
  };

  void (async () => {
    try {
      const res = await fetchImpl(path, {
        method: "GET",
        headers: { Accept: "text/event-stream" },
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`SSE HTTP ${res.status}`);
      }
      if (closed) return;
      handlers.onOpen?.();

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const parser = createSseParser((ev) => {
        if (!closed) handlers.onEvent(ev);
      });

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) parser.push(decoder.decode(value, { stream: true }));
      }
      parser.push(decoder.decode());
      parser.end();
    } catch (err) {
      if (!closed && !(err instanceof DOMException && err.name === "AbortError")) {
        handlers.onError?.(err);
      }
    }
  })();

  return close;
}
