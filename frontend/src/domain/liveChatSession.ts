/** Park a generating chat so the user can browse other history rows. */

import type { Msg, RunResult, SourceDraft } from "./liberTypes";

export type LiveChatSnapshot = {
  headId: string;
  msgs: Msg[];
  chatTitle: string | null;
  sourceDraft: SourceDraft | null;
  /** Open this artifact after returning to the live chat. */
  pendingOpen?: { msgId: string; result: RunResult } | null;
};

export type MsgUpdater = Msg[] | ((prev: Msg[]) => Msg[]);

export function isBrowsingAway(
  generatingHeadId: string | null | undefined,
  viewingHeadId: string | null | undefined,
): boolean {
  const gen = (generatingHeadId || "").trim();
  const view = (viewingHeadId || "").trim();
  return Boolean(gen && view && gen !== view);
}

function applyMsgs(prev: Msg[], update: MsgUpdater): Msg[] {
  return typeof update === "function" ? update(prev) : update;
}

/** While away, live pipeline updates patch the parked msgs — not the open chat. */
export function routeMsgUpdate(
  away: boolean,
  visible: Msg[],
  parked: LiveChatSnapshot | null,
  update: MsgUpdater,
): { visible: Msg[]; parked: LiveChatSnapshot | null } {
  if (away && parked) {
    return {
      visible,
      parked: { ...parked, msgs: applyMsgs(parked.msgs, update) },
    };
  }
  return { visible: applyMsgs(visible, update), parked };
}

export function shouldRestoreLive(
  targetRunId: string,
  parked: LiveChatSnapshot | null,
): boolean {
  const id = targetRunId.trim();
  return Boolean(parked && id && parked.headId === id);
}

export function browsingComposerHint(
  away: boolean,
  generatingTitle: string | null | undefined,
): string {
  if (!away) return "";
  const name = (generatingTitle || "").trim();
  if (!name) return "Идёт ответ в другом чате";
  return `Идёт ответ в «${name}»`;
}

export function parkLiveSnapshot(input: {
  headId: string;
  msgs: Msg[];
  chatTitle: string | null;
  sourceDraft: SourceDraft | null;
}): LiveChatSnapshot {
  return {
    headId: input.headId.trim(),
    msgs: input.msgs,
    chatTitle: input.chatTitle,
    sourceDraft: input.sourceDraft,
    pendingOpen: null,
  };
}
