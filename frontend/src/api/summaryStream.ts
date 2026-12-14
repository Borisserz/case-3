/** Fetch-based SSE client for chat-summary stream. */

import { runsApi } from "./endpoints";
import { openSseStream } from "./sse";

export type SummaryDeltaMeta = {
  replaced?: boolean;
};

export function openSummaryStream(
  runId: string,
  onDelta: (full: string, meta?: SummaryDeltaMeta) => void,
  onDone: (full: string, status: string) => void,
): () => void {
  let acc = "";
  let done = false;
  let closeStream: () => void = () => {};

  closeStream = openSseStream(runsApi.summaryStreamPath(runId), {
    onEvent: ({ event, data: raw }) => {
      if (done) return;
      if (event === "delta") {
        try {
          const data = JSON.parse(raw) as { text?: string };
          acc += data.text || "";
          onDelta(acc, { replaced: false });
        } catch {
          /* ignore */
        }
        return;
      }
      if (event === "replace") {
        try {
          const data = JSON.parse(raw) as { text?: string };
          acc = data.text || "";
          onDelta(acc, { replaced: true });
        } catch {
          /* ignore */
        }
        return;
      }
      if (event === "done") {
        done = true;
        try {
          const data = JSON.parse(raw) as { text?: string; status?: string };
          const final = (data.text || acc || "").trim();
          onDone(final, data.status || "ok");
        } catch {
          onDone(acc, "ok");
        }
        closeStream();
      }
    },
    onError: () => {
      closeStream();
    },
  });

  return () => {
    done = true;
    closeStream();
  };
}
