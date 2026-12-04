import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Msg } from "./liberTypes";
import {
  browsingComposerHint,
  isBrowsingAway,
  routeMsgUpdate,
  shouldRestoreLive,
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
