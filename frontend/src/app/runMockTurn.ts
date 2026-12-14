/** Standalone mock chat turn runner (no network / no backend). */

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import {
  buildMockReplyMarkdown,
  buildMockResult,
  buildMockTitle,
  streamMockReply,
} from "../api/mockChat";
import type { LiberWorkMode } from "../domain/liberModes";
import type { Msg, RunResult, SourceAttachment } from "../domain/liberTypes";
import { uid } from "../domain/runHelpers";

type RunMockTurnParams = {
  userBody: string;
  workMode: LiberWorkMode;
  attachments: SourceAttachment[];
  photoCount: number;
  pendingId: string;
  cancelRequestedRef: MutableRefObject<boolean>;
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
  setChatTitle: Dispatch<SetStateAction<string | null>>;
  rememberRun: (result: RunResult) => void;
  finishIdle: () => void;
};

export async function runMockTurn({
  userBody,
  workMode,
  attachments,
  photoCount,
  pendingId,
  cancelRequestedRef,
  setMsgs,
  setChatTitle,
  rememberRun,
  finishIdle,
}: RunMockTurnParams): Promise<void> {
  const runId = `mock_${uid()}`;
  const title = buildMockTitle(userBody, workMode);
  const full = buildMockReplyMarkdown({
    runId,
    userText: userBody,
    workMode,
    attachments,
    photoCount,
  });

  setChatTitle(title);

  const controller = new AbortController();
  const stopCheck = window.setInterval(() => {
    if (cancelRequestedRef.current) controller.abort();
  }, 50);

  try {
    const completed = await streamMockReply(
      full,
      (partial) => {
        setMsgs((list) =>
          list.map((msg) => {
            if (msg.id !== pendingId || msg.role !== "bot") return msg;
            return {
              ...msg,
              pending: true,
              waitLabel: undefined,
              text: partial,
            };
          }),
        );
      },
      controller.signal,
    );

    if (!completed || cancelRequestedRef.current) {
      setMsgs((list) =>
        list.map((msg) =>
          msg.id === pendingId && msg.role === "bot"
            ? { ...msg, pending: false, text: msg.text || "Остановлено" }
            : msg,
        ),
      );
      return;
    }

    const result = buildMockResult(
      { runId, userText: userBody, workMode, attachments, photoCount },
      full,
    );
    setMsgs((list) =>
      list.map((msg) =>
        msg.id === pendingId && msg.role === "bot"
          ? {
              ...msg,
              pending: false,
              waitLabel: undefined,
              text: full,
              result,
            }
          : msg,
      ),
    );
    rememberRun(result);
  } finally {
    window.clearInterval(stopCheck);
    finishIdle();
  }
}
