/** Handles synchronous photo-edit and chat-revise responses from POST /api/run. */

import type { Dispatch, SetStateAction } from "react";
import type { Msg, RunResult } from "../domain/liberTypes";
import { asString } from "../domain/runHelpers";
import {
  offersNewChat,
  refreshRevisedArtifact,
  refreshSteps,
  reviseChatStaysText,
} from "../domain/reviseRefresh";
import type { ArtifactTab } from "../features/report/ArtifactRail";

export type ReviseOrPhotoTurnArgs = {
  data: Record<string, unknown>;
  pendingId: string;
  setChatTitle: Dispatch<SetStateAction<string | null>>;
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
  setToast: Dispatch<SetStateAction<string | null>>;
  finishIdle: () => void;
  rememberRun: (res: RunResult) => void;
  openReportArtifact: (msgId: string, result: RunResult, tab?: ArtifactTab) => void;
  readLiveMsgs: () => Msg[];
};

export function handleReviseOrPhotoResponse({
  data,
  pendingId,
  setChatTitle,
  setMsgs,
  setToast,
  finishIdle,
  rememberRun,
  openReportArtifact,
  readLiveMsgs,
}: ReviseOrPhotoTurnArgs): boolean {
  // Sync photo-edit response (no poll)
  if (data.mode === "photo_edit" && data.status === "ok") {
    const result = data as unknown as RunResult;
    const caption = asString(data.caption, "Фото изменено");
    setChatTitle(caption.trim() || "Правка фото");
    setMsgs((m) =>
      m.map((msg) => {
        if (msg.id !== pendingId || msg.role !== "bot") return msg;
        return {
          ...msg,
          text: caption,
          pending: false,
          result,
        };
      }),
    );
    setToast("Фото изменено");
    window.setTimeout(() => setToast(null), 2800);
    finishIdle();
    return true;
  }

  if (data.mode === "chat_revise") {
    const line = asString(data.chat, "Сделал.");
    const runId = asString(data.run_id);
    const isolated = data.isolate === true;
    const steps = refreshSteps({
      op: asString(data.op),
      surface: asString(data.surface),
      artifact_run_id: asString(data.artifact_run_id),
      surfaces: Array.isArray(data.surfaces)
        ? (data.surfaces as Array<{
            surface?: string;
            artifact_run_id?: string;
            op?: string;
          }>)
        : [],
    });
    const nextPreviews = Array.isArray(data.previews)
      ? (data.previews as RunResult["previews"])
      : undefined;
    const nextMemorySection =
      typeof data.memory_section === "string" ? data.memory_section : undefined;
    setMsgs((m) =>
      m.map((msg) => {
        if (msg.id !== pendingId || msg.role !== "bot") return msg;
        return {
          ...msg,
          lead: line,
          text: line,
          pending: false,
          offerNewChat: offersNewChat(asString(data.op)),
          result: runId
            ? ({
                run_id: runId,
                isolated,
                output_mode: asString(data.output_mode, "chat"),
                chat_summary: line,
                ...(nextPreviews ? { previews: nextPreviews } : {}),
                ...(nextMemorySection !== undefined
                  ? { memory_section: nextMemorySection }
                  : {}),
              } as RunResult)
            : msg.result,
        };
      }),
    );
    if (!runId || !steps.length) {
      finishIdle();
      return true;
    }
    void (async () => {
      for (const step of steps) {
        await refreshRevisedArtifact(
          runId,
          step.surface,
          pendingId,
          {
            setMsgs,
            rememberRun,
            openReportArtifact,
          },
          step.artifactRunId || asString(data.artifact_run_id),
          {
            remember: !isolated,
            isolated,
            op: step.op || asString(data.op),
            memorySection: nextMemorySection,
            quietCards: reviseChatStaysText(step.op || asString(data.op)),
            readMsgs: () => readLiveMsgs(),
          },
        );
      }
    })().finally(() => finishIdle());
    return true;
  }

  return false;
}
