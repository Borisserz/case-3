/** Live thinking label and micro-beat interval for pending bot messages. */

import { useEffect, type Dispatch, type SetStateAction } from "react";
import type { Msg } from "../domain/liberTypes";
import { appendBotThinking, stageLabel } from "../domain/runHelpers";

export function useThinkingHeartbeat({
  busy,
  msgs,
  setMsgs,
}: {
  busy: boolean;
  msgs: Msg[];
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
}): string | undefined {
  const pendingBot = msgs.find((m) => m.role === "bot" && m.pending);
  const pendingId = pendingBot && pendingBot.role === "bot" ? pendingBot.id : null;
  const pendingStage =
    pendingBot && pendingBot.role === "bot" ? pendingBot.pendingStage : null;
  const pendingDetail =
    pendingBot && pendingBot.role === "bot" ? pendingBot.pendingDetail : null;

  const thinkingLabel =
    pendingBot && pendingBot.role === "bot"
      ? stageLabel(
          pendingBot.pendingStage,
          pendingBot.pendingDetail,
          pendingBot.thinkingMode || "report",
        )
      : undefined;

  useEffect(() => {
    if (!busy || !pendingId) return;
    const t = window.setInterval(() => {
      setMsgs((list) =>
        list.map((msg) => {
          if (msg.id !== pendingId || msg.role !== "bot" || !msg.pending) {
            return msg;
          }
          return appendBotThinking(
            msg,
            msg.pendingStage,
            msg.pendingDetail,
            true,
          );
        }),
      );
    }, 3200);
    return () => window.clearInterval(t);
  }, [busy, pendingDetail, pendingId, pendingStage, setMsgs]);

  return thinkingLabel;
}
