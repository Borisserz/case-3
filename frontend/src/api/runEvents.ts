/** Fetch-based SSE client for run progress (stages / artifacts / terminal). */

import type { CraftFilmFrame, CraftRecap } from "../domain/craftSteps";
import { runsApi } from "./endpoints";
import { openSseStream } from "./sse";

export type RunStepPayload = {
  parent: string;
  id: string;
  status: "active" | "done" | "skipped" | string;
  reason?: string | null;
  label?: string | null;
  scope?: string;
};

export type RunEventsHandlers = {
  onStage?: (
    stage: string,
    detail: string | null,
    scope: string,
    etaSec?: number | null,
  ) => void;
  onStep?: (step: RunStepPayload) => void;
  onFilm?: (frame: CraftFilmFrame) => void;
  onArtifact?: (kind: string) => void;
  onTerminal?: (
    kind: "done" | "error" | "cancelled",
    error?: string,
    hint?: string,
    recap?: CraftRecap | null,
  ) => void;
  onChat?: (phase: string, text: string, mode: string) => void;
  onNarration?: (lines: Record<string, string>) => void;
  onFallback?: () => void;
};

export function openRunEvents(
  runId: string,
  handlers: RunEventsHandlers,
): () => void {
  let closed = false;
  let fallbackFired = false;
  let finished = false;
  let closeStream: () => void = () => {};

  const fireFallback = () => {
    if (fallbackFired || closed || finished) return;
    fallbackFired = true;
    handlers.onFallback?.();
  };

  const finish = (
    kind: "done" | "error" | "cancelled",
    err?: string,
    hint?: string,
    recap?: CraftRecap | null,
  ) => {
    if (finished) return;
    finished = true;
    handlers.onTerminal?.(kind, err, hint, recap);
    closeStream();
  };

  closeStream = openSseStream(runsApi.eventsPath(runId), {
    onEvent: ({ event, data: raw }) => {
      if (closed || finished) return;
      if (event === "stage") {
        try {
          const data = JSON.parse(raw) as {
            stage?: string;
            detail?: string | null;
            scope?: string;
            eta_s?: number;
          };
          const eta =
            typeof data.eta_s === "number" && data.eta_s > 0 ? data.eta_s : null;
          handlers.onStage?.(
            data.stage || "queued",
            data.detail ?? null,
            data.scope || "pipeline",
            eta,
          );
        } catch {
          /* ignore */
        }
        return;
      }
      if (event === "step") {
        try {
          const data = JSON.parse(raw) as RunStepPayload;
          if (data?.id && data?.parent) handlers.onStep?.(data);
        } catch {
          /* ignore */
        }
        return;
      }
      if (event === "film") {
        try {
          const data = JSON.parse(raw) as { id?: string; kind?: string; url?: string };
          if (data?.id && data?.url) {
            handlers.onFilm?.({
              id: data.id,
              kind: data.kind || "chart",
              url: data.url,
            });
          }
        } catch {
          /* ignore */
        }
        return;
      }
      if (event === "artifact") {
        try {
          const data = JSON.parse(raw) as { kind?: string };
          if (data.kind) handlers.onArtifact?.(data.kind);
        } catch {
          /* ignore */
        }
        return;
      }
      if (event === "chat") {
        try {
          const data = JSON.parse(raw) as {
            phase?: string;
            text?: string;
            mode?: string;
          };
          if (data.text) {
            handlers.onChat?.(data.phase || "answer", data.text, data.mode || "");
          }
        } catch {
          /* ignore */
        }
        return;
      }
      if (event === "narration") {
        try {
          const data = JSON.parse(raw) as { lines?: Record<string, string> };
          const lines =
            data.lines && typeof data.lines === "object" ? data.lines : {};
          handlers.onNarration?.(lines);
        } catch {
          /* ignore */
        }
        return;
      }
      if (event === "done") {
        let err: string | undefined;
        let hint: string | undefined;
        let recap: CraftRecap | null = null;
        try {
          const data = JSON.parse(raw) as {
            error?: string;
            hint?: string;
            recap?: CraftRecap;
          };
          err = data.error;
          hint = data.hint;
          if (data.recap && typeof data.recap === "object") recap = data.recap;
        } catch {
          /* ignore */
        }
        finish("done", err, hint, recap);
        return;
      }
      if (event === "cancelled") {
        finish("cancelled");
        return;
      }
      if (event === "error") {
        try {
          const data = JSON.parse(raw) as {
            error?: string;
            status?: string;
            hint?: string;
          };
          if (data.error != null || data.status === "error") {
            finish("error", data.error, data.hint, null);
            return;
          }
        } catch {
          /* fall through */
        }
        fireFallback();
      }
    },
    onError: () => {
      fireFallback();
    },
  });

  return () => {
    closed = true;
    closeStream();
  };
}
