/** SSE + parallel status/cancel watcher for an active pipeline run. */

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { runsApi, slidesApi } from "../api/endpoints";
import { openRunEvents } from "../api/runEvents";
import {
  craftParentId,
  formatCraftRecap,
  hydrateCraftFromSteps,
  upsertCraftSubstep,
  type CraftFilmFrame,
  type CraftStepLogEntry,
} from "../domain/craftSteps";
import type { Msg } from "../domain/liberTypes";
import { isRunInFlight, pipelineWatchKind } from "../domain/runHelpers";
import type { StreamPacer } from "../domain/streamPacer";
import { slidesAutoKickPayload, type DeckStyle } from "../features/presentation/deckStyle";

export type LiveEventsTerminal = "done" | "error" | "cancelled" | "fallback";

export type WaitForRunLiveEventsArgs = {
  runId: string;
  outMode: string;
  initialLiveMode: string;
  pendingId: string;
  deckStyle: DeckStyle;
  pollDeadlineMs: number;
  cancelRequestedRef: MutableRefObject<boolean>;
  runCloser: { events: null | (() => void) };
  leadPacer: StreamPacer;
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
  applyStage: (stage: string | undefined, detail: string | null, etaSec?: number | null) => void;
  applyFilm: (frame: CraftFilmFrame) => void;
  ensureSummaryStream: () => void;
};

export type WaitForRunLiveEventsResult = {
  terminal: LiveEventsTerminal;
  liveMode: string;
  leadAcc: string;
};

export async function waitForRunLiveEvents({
  runId,
  outMode,
  initialLiveMode,
  pendingId,
  deckStyle,
  pollDeadlineMs,
  cancelRequestedRef,
  runCloser,
  leadPacer,
  setMsgs,
  applyStage,
  applyFilm,
  ensureSummaryStream,
}: WaitForRunLiveEventsArgs): Promise<WaitForRunLiveEventsResult> {
  let liveMode = initialLiveMode;
  let slidesKicked = false;
  let leadAcc = "";

  const terminal = await new Promise<LiveEventsTerminal>((resolve) => {
    let settled = false;
    let stageWatch: number | null = null;
    let cancelWatch: number | null = null;
    const settle = (v: LiveEventsTerminal) => {
      if (settled) return;
      settled = true;
      if (stageWatch != null) window.clearInterval(stageWatch);
      if (cancelWatch != null) window.clearInterval(cancelWatch);
      resolve(v);
    };
    runCloser.events = openRunEvents(runId, {
      onStage: (stage, detail, scope, etaSec) => {
        const uiStage =
          scope === "slides" && !stage.startsWith("slides_")
            ? `slides_${stage}`
            : stage;
        applyStage(uiStage, detail, etaSec);
        // Presentation: after pipeline_ok, kick slides while SSE stays open
        if (
          liveMode === "presentation" &&
          (stage === "pipeline_ok" || stage === "ok") &&
          scope === "pipeline" &&
          !slidesKicked &&
          !cancelRequestedRef.current
        ) {
          slidesKicked = true;
          void slidesApi.create(runId, slidesAutoKickPayload(deckStyle)).catch(() => {
            /* makePresentation path still runs if needed */
          });
        }
      },
      onStep: (step) => {
        setMsgs((m) =>
          m.map((msg) => {
            if (msg.id !== pendingId || msg.role !== "bot") return msg;
            const parent = craftParentId(step.parent);
            const nextSubs = upsertCraftSubstep(msg.craftSubsteps || [], step);
            let craftSkipped = msg.craftSkipped;
            if (step.status === "skipped" && parent) {
              craftSkipped = {
                ...(craftSkipped || {}),
                [parent]: step.reason || "пропущено",
              };
            }
            return {
              ...msg,
              craftSubsteps: nextSubs,
              craftSkipped,
            };
          }),
        );
      },
      onFilm: applyFilm,
      onNarration: (lines) => {
        setMsgs((m) =>
          m.map((msg) =>
            msg.id === pendingId && msg.role === "bot"
              ? { ...msg, stageLines: lines }
              : msg,
          ),
        );
      },
      onChat: (phase, text, mode) => {
        if (mode) liveMode = mode;
        if (phase === "answer") {
          if (outMode !== "diagram") {
            ensureSummaryStream();
          }
          return;
        }
        leadAcc = `${leadAcc}${text}`;
        leadPacer.pushTarget(leadAcc);
        setMsgs((m) =>
          m.map((msg) => {
            if (msg.id !== pendingId || msg.role !== "bot") return msg;
            return {
              ...msg,
              thinkingMode:
                mode === "diagram" || mode === "presentation" || mode === "report"
                  ? mode
                  : msg.thinkingMode,
            };
          }),
        );
      },
      onTerminal: (kind, _err, hint, recap) => {
        if (kind === "cancelled") {
          setMsgs((m) =>
            m.map((msg) =>
              msg.id === pendingId && msg.role === "bot"
                ? { ...msg, craftFrozen: true, pending: false }
                : msg,
            ),
          );
        }
        if (kind === "error" && hint) {
          setMsgs((m) =>
            m.map((msg) =>
              msg.id === pendingId && msg.role === "bot"
                ? { ...msg, errorHint: hint }
                : msg,
            ),
          );
        }
        if (kind === "done" && recap) {
          const line = formatCraftRecap(recap);
          if (line) {
            setMsgs((m) =>
              m.map((msg) =>
                msg.id === pendingId && msg.role === "bot"
                  ? { ...msg, craftRecap: line }
                  : msg,
              ),
            );
          }
        }
        settle(kind);
      },
      onFallback: () => settle("fallback"),
    });
    // Vite/SSE often buffers: UI stuck on queued/Source while meta.stage=llm.
    // Poll status in parallel — stage truth; SSE still drives film/terminal.
    stageWatch = window.setInterval(() => {
      if (settled || cancelRequestedRef.current) return;
      void runsApi
        .status(runId)
        .then(async (st) => {
          if (settled || !st.ok) return;
          const body = (await st.json().catch(() => ({}))) as {
            status?: string;
            stage?: string;
            stage_detail?: string | null;
            slides_status?: string;
            slides_stage?: string | null;
            steps?: CraftStepLogEntry[];
          };
          const terminalKind = pipelineWatchKind(
            body.status,
            body.slides_status,
            outMode,
          );
          if (terminalKind) {
            settle(terminalKind);
            return;
          }
          if (!isRunInFlight(body.status)) {
            return;
          }
          let stage = body.stage || "queued";
          if (
            outMode === "presentation" &&
            (body.slides_status === "running" || body.slides_status === "queued")
          ) {
            const ss = body.slides_stage || "starting";
            stage = ss.startsWith("slides_") ? ss : `slides_${ss}`;
          }
          applyStage(stage, body.stage_detail ?? null);
          if (Array.isArray(body.steps) && body.steps.length) {
            const hydrated = hydrateCraftFromSteps(body.steps);
            if (
              hydrated.substeps.length ||
              Object.keys(hydrated.skipped).length
            ) {
              setMsgs((m) =>
                m.map((msg) => {
                  if (msg.id !== pendingId || msg.role !== "bot") return msg;
                  return {
                    ...msg,
                    craftSubsteps: hydrated.substeps.length
                      ? hydrated.substeps
                      : msg.craftSubsteps,
                    craftSkipped: {
                      ...(msg.craftSkipped || {}),
                      ...hydrated.skipped,
                    },
                  };
                }),
              );
            }
          }
        })
        .catch(() => {
          /* ignore transient */
        });
    }, 2000);
    // Safety: if cancel while waiting SSE
    cancelWatch = window.setInterval(() => {
      if (cancelRequestedRef.current) {
        setMsgs((m) =>
          m.map((msg) =>
            msg.id === pendingId && msg.role === "bot"
              ? { ...msg, craftFrozen: true }
              : msg,
          ),
        );
        settle("cancelled");
      }
    }, 400);
    window.setTimeout(() => {
      if (cancelWatch != null) window.clearInterval(cancelWatch);
    }, pollDeadlineMs);
  });

  return { terminal, liveMode, leadAcc };
}
