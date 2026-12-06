import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Msg } from "./liberTypes";
import {
  browsingComposerHint,
  isBrowsingAway,
  reduceMsgUpdates,
  routeMsgUpdate,
  shouldRestoreLive,
  shouldSyncViewingToGenerating,
  type LiveChatSnapshot,
} from "./liveChatSession";

function bot(id: string, text: string, pending = false): Msg {
  return { id, role: "bot", text, pending };
}

describe("liveChatSession", () => {
  it("detects browse-away only when generating and viewing differ", () => {
    assert.equal(isBrowsingAway(null, "a"), false);
    assert.equal(isBrowsingAway("a", null), false);
    assert.equal(isBrowsingAway("a", "a"), false);
    assert.equal(isBrowsingAway("a", "b"), true);
  });

  it("follows a new run id on the live desk, not when parked elsewhere", () => {
    assert.equal(
      shouldSyncViewingToGenerating({
        newHeadId: "run_b",
        viewingHeadId: "run_a",
        parked: false,
      }),
      true,
    );
    assert.equal(
      shouldSyncViewingToGenerating({
        newHeadId: "run_b",
        viewingHeadId: "run_a",
        parked: true,
      }),
      false,
    );
    assert.equal(
      shouldSyncViewingToGenerating({
        newHeadId: "run_b",
        viewingHeadId: "",
        parked: true,
      }),
      true,
    );
  });

  it("routes live msg updates into the parked session while away", () => {
    const visible: Msg[] = [bot("old", "history B")];
    const parked: LiveChatSnapshot = {
      headId: "run_a",
      msgs: [bot("p1", "", true)],
      chatTitle: "Чат A",
      sourceDraft: null,
    };
    const next = routeMsgUpdate(true, visible, parked, (prev) =>
      prev.map((m) =>
        m.id === "p1" && m.role === "bot" ? { ...m, text: "partial" } : m,
      ),
    );
    assert.equal(next.visible[0]?.text, "history B");
    assert.equal(next.parked?.msgs[0]?.text, "partial");
    assert.equal(next.parked?.headId, "run_a");
  });

  it("updates the visible transcript when not away", () => {
    const visible: Msg[] = [bot("p1", "", true)];
    const next = routeMsgUpdate(false, visible, null, (prev) =>
      prev.map((m) =>
        m.id === "p1" && m.role === "bot" ? { ...m, text: "live" } : m,
      ),
    );
    assert.equal(next.visible[0]?.text, "live");
    assert.equal(next.parked, null);
  });

  it("chains phrase-rollback then send without a second user bubble", () => {
    const optimistic: Msg[] = [
      { id: "u1", role: "user", text: "Нарисуй схему процесса" },
      bot("b1", "", true),
    ];
    // React functional setState chains against the previous result.
    // A stale snapshot (msgsRef) would append on top of the optimistic pair.
    const next = reduceMsgUpdates(optimistic, [
      (list) => list.filter((msg) => msg.id !== "u1" && msg.id !== "b1"),
      (list) => [
        ...list,
        { id: "u2", role: "user", text: "Нарисуй схему процесса" },
        bot("b2", "", true),
      ],
    ]);
    assert.equal(next.filter((msg) => msg.role === "user").length, 1);
    assert.equal(next[0]?.id, "u2");

    const staleAppend = reduceMsgUpdates(optimistic, [
      (list) => [
        ...list,
        { id: "u2", role: "user", text: "Нарисуй схему процесса" },
        bot("b2", "", true),
      ],
    ]);
    assert.equal(staleAppend.filter((msg) => msg.role === "user").length, 2);
  });

  it("restores only the parked generating head", () => {
    const parked: LiveChatSnapshot = {
      headId: "run_a",
      msgs: [bot("p1", "x")],
      chatTitle: "A",
      sourceDraft: null,
    };
    assert.equal(shouldRestoreLive("run_a", parked), true);
    assert.equal(shouldRestoreLive("run_b", parked), false);
    assert.equal(shouldRestoreLive("run_a", null), false);
  });

  it("builds a clear away-composer hint", () => {
    assert.equal(browsingComposerHint(false, "A"), "");
    assert.equal(browsingComposerHint(true, null), "Идёт ответ в другом чате");
    assert.equal(browsingComposerHint(true, "Поступления"), "Идёт ответ в «Поступления»");
  });
});
