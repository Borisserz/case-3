import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildMockReplyMarkdown,
  buildMockResult,
  buildMockTitle,
  streamMockReply,
} from "./mockChat.ts";

describe("mockChat", () => {
  it("builds a reply reflecting user prompt, attachments, and mode", () => {
    const md = buildMockReplyMarkdown({
      runId: "mock_1",
      userText: "Собери отчёт по продажам",
      workMode: "presentation",
      attachments: [{ title: "sales.md", fileName: "sales.md", text: "12345" }],
      photoCount: 1,
    });
    assert.equal(md.includes("Собери отчёт по продажам"), true);
    assert.equal(md.includes("sales.md"), true);
    assert.equal(md.includes("Изображения: 1"), true);
    assert.equal(md.includes("Презентация"), true);
  });

  it("streams chunks and stops cleanly on AbortSignal", async () => {
    const controller = new AbortController();
    const seen: string[] = [];
    const ok = await streamMockReply(
      "раз два три четыре",
      (partial) => {
        seen.push(partial);
        if (seen.length >= 2) controller.abort();
      },
      controller.signal,
      0,
    );
    assert.equal(ok, false);
    assert.equal(seen.length, 2);
  });

  it("produces valid RunResult with title", () => {
    const res = buildMockResult(
      { runId: "mock_2", userText: "Тестовый вопрос", workMode: null },
      "Готово",
    );
    assert.equal(res.status, "ok");
    assert.equal(res.output_mode, "chat");
    assert.equal(buildMockTitle("Тестовый вопрос", null), "Тестовый вопрос");
  });
});
