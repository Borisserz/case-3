/** Final status hydration + poll fallback helpers for useLiberRun. */

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { runsApi, slidesApi } from "../api/endpoints";
import { attachSlidesPayload } from "../domain/attachSlidesPayload";
import {
  hydrateCraftFromSteps,
  type CraftStepLogEntry,
} from "../domain/craftSteps";
import type { Msg, RunResult } from "../domain/liberTypes";
import {
  formatRunStatusError,
  isProvisionalChatTitle,
  isRunInFlight,
  RunFailedError,
  slidesJobInFlight,
  slidesJobTerminal,
} from "../domain/runHelpers";

export async function fetchFinalRunStatus(
  runId: string,
): Promise<{ result: RunResult; cancelled: boolean }> {
  const st = await runsApi.status(runId);
  const body = await st.json().catch(() => ({}));
  if (!st.ok) {
    throw new Error(
      typeof body.detail === "string" ? body.detail : body.error || st.statusText,
    );
  }
  if (body.status === "cancelled") {
    return { result: body as RunResult, cancelled: true };
  }
  if (body.status === "error") {
    throw new RunFailedError(
      formatRunStatusError(body as Record<string, unknown>, runId),
      {
        runId,
        canResume: Boolean((body as { can_resume?: boolean }).can_resume),
        failedStage:
          typeof (body as { failed_stage?: string }).failed_stage === "string"
            ? (body as { failed_stage: string }).failed_stage
            : null,
      },
    );
  }
  let result = attachSlidesPayload(body as RunResult, body);
  if (
    needsSlidesHydrateLocal(result) ||
    (result.slides_status === "ok" && !result.deck)
  ) {
    try {
      const g = await slidesApi.get(runId);
      const gBody = await g.json().catch(() => ({}));
      if (g.ok) result = attachSlidesPayload(result, gBody);
    } catch {
      /* keep status-only twins */
    }
  }
  return { result, cancelled: false };
}

function needsSlidesHydrateLocal(result: RunResult): boolean {
  return Boolean(
    result.slides_status === "ok" &&
      (!result.slide_pngs?.length || !result.deck),
  );
}

type PollParams = {
  runId: string;
  outMode: string;
  pendingId: string;
  priorRunId: string | null;
  pollDeadlineMs: number;
  cancelRequestedRef: MutableRefObject<boolean>;
  getAppliedLiveTitle: () => string;
  setAppliedLiveTitle: (title: string) => void;
  applyStage: (stage: string | undefined, detail: string | null, etaSec?: number | null) => void;
  setChatTitle: Dispatch<SetStateAction<string | null>>;
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
  rememberRun: (result: RunResult) => void;
};

export async function pollRunUntilDone({
  runId,
  outMode,
  pendingId,
  priorRunId,
  pollDeadlineMs,
  cancelRequestedRef,
  getAppliedLiveTitle,
  setAppliedLiveTitle,
  applyStage,
  setChatTitle,
  setMsgs,
  rememberRun,
}: PollParams): Promise<{ result: RunResult | null; cancelled: boolean }> {
  const pollStarted = Date.now();
  let soft404 = 0;

  for (;;) {
    if (cancelRequestedRef.current) return { result: null, cancelled: true };
    if (Date.now() - pollStarted > pollDeadlineMs) {
      throw new Error(
        "Превышено время ожидания сборки (20 мин). Попробуйте повторить запрос.",
      );
    }
    await new Promise((r) => setTimeout(r, 400));
    if (cancelRequestedRef.current) return { result: null, cancelled: true };

    const st = await runsApi.status(runId);
    const body = await st.json().catch(() => ({}));
    if (st.status === 404) {
      soft404 += 1;
      if (soft404 > 8) {
        throw new Error(`run ${runId} не найден (status 404)`);
      }
      continue;
    }
    soft404 = 0;
    if (!st.ok) {
      throw new Error(
        typeof body.detail === "string"
          ? body.detail
          : body.error || st.statusText,
      );
    }

    const stage = body.stage as string | undefined;
    const detail = (body.stage_detail as string | null) || null;
    if (body.status === "cancelled") {
      return { result: null, cancelled: true };
    }
    if (isRunInFlight(body.status)) {
      applyStage(stage, detail);
      const liveTitle = typeof body.title === "string" ? body.title.trim() : "";
      if (
        liveTitle &&
        !isProvisionalChatTitle(liveTitle) &&
        liveTitle !== getAppliedLiveTitle()
      ) {
        setAppliedLiveTitle(liveTitle);
        setChatTitle(liveTitle);
        rememberRun({
          run_id: runId,
          status: "running",
          downloads: {},
          charts_ok: 0,
          figures_ok: 0,
          charts_planned: [],
          figures_planned: [],
          warnings: [],
          output_mode:
            (typeof body.output_mode === "string" && body.output_mode) ||
            outMode ||
            "chat",
          title: liveTitle,
          prior_run_id: priorRunId || undefined,
        });
      }
      const rawSteps = body.steps;
      if (Array.isArray(rawSteps) && rawSteps.length) {
        const hydrated = hydrateCraftFromSteps(rawSteps as CraftStepLogEntry[]);
        if (hydrated.substeps.length || Object.keys(hydrated.skipped).length) {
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
      continue;
    }
    if (body.status === "error") {
      throw new RunFailedError(
        formatRunStatusError(body as Record<string, unknown>, runId),
        {
          runId,
          canResume: Boolean((body as { can_resume?: boolean }).can_resume),
          failedStage:
            typeof (body as { failed_stage?: string }).failed_stage === "string"
              ? (body as { failed_stage: string }).failed_stage
              : null,
        },
      );
    }
    if (outMode === "presentation") {
      const slidesSt = (body.slides_status as string) || "idle";
      if (slidesJobInFlight(slidesSt)) {
        const ss = (body.slides_stage as string) || "starting";
        applyStage(ss.startsWith("slides_") ? ss : `slides_${ss}`, null);
        continue;
      }
      if (slidesJobTerminal(slidesSt)) {
        return { result: body as RunResult, cancelled: false };
      }
    }
    return { result: body as RunResult, cancelled: false };
  }
}
