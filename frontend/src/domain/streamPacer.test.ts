import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createStreamPacer } from "./streamPacer";

function makeManualClock() {
  let nowMs = 1000;
  let nextId = 1;
  const queue = new Map<number, (ts: number) => void>();
  return {
    now: () => nowMs,
    scheduleFrame: (cb: (ts: number) => void) => {
      const id = nextId++;
      queue.set(id, cb);
      return id;
    },
    cancelFrame: (id: number) => {
      queue.delete(id);
    },
    step(ms: number) {
      nowMs += ms;
      const entries = Array.from(queue.entries());
      queue.clear();
      for (const [, cb] of entries) {
        cb(nowMs);
      }
    },
    pendingCount: () => queue.size,
  };
}

describe("streamPacer", () => {
  it("reveals text smoothly at calm reading pace instead of dumping all at once", () => {
    const clock = makeManualClock();
    const emitted: string[] = [];
    const pacer = createStreamPacer({
      baseCps: 80,
      onUpdate: (v) => emitted.push(v),
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    const full = "Аналитика показывает устойчивый рост показателей за первый квартал текущего года.";
    pacer.pushTarget(full);

    // First frame after 16ms (~1-2 chars, not all 80 chars!)
    clock.step(16);
    const first = pacer.getVisible();
    assert.ok(first.length >= 1 && first.length < 10, `got ${first.length}`);
    assert.equal(full.startsWith(first), true);

    // Advance several 20ms frames — grows monotonically
    for (let i = 0; i < 15; i += 1) {
      clock.step(20);
    }
    const mid = pacer.getVisible();
    assert.ok(mid.length > first.length);
    assert.ok(mid.length < full.length);
    assert.equal(full.startsWith(mid), true);
    pacer.stop();
  });

  it("keeps already shown words when the final text only drops a leading newline", () => {
    const clock = makeManualClock();
    const emitted: string[] = [];
    const pacer = createStreamPacer({
      baseCps: 80,
      onUpdate: (v) => emitted.push(v),
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    const raw = "\n\nВыручка составила 120 млн руб. Дальше идёт продолжение ответа.";
    const finalText = raw.trim();
    pacer.pushTarget(raw);
    for (let i = 0; i < 12; i += 1) {
      clock.step(25);
    }
    const shown = pacer.getVisible().trimStart();
    assert.ok(shown.startsWith("Выручка"), `expected visible answer, got ${JSON.stringify(pacer.getVisible())}`);
    assert.ok(shown.length < finalText.length);
    const beforeReplace = emitted.length;

    pacer.replaceTarget(finalText);
    const afterReplace = pacer.getVisible();
    assert.ok(
      afterReplace.startsWith("Выручка"),
      `replace cleared the bubble: ${JSON.stringify(afterReplace)}`,
    );
    assert.equal(
      emitted.slice(beforeReplace).some((snap) => snap.trim() === ""),
      false,
    );

    const done = pacer.markDone(finalText);
    clock.step(16);
    assert.ok(
      pacer.getVisible().startsWith(afterReplace.slice(0, Math.min(8, afterReplace.length))),
      `markDone rewound visible text to ${JSON.stringify(pacer.getVisible())}`,
    );
    assert.notEqual(pacer.getVisible(), finalText);
    for (let i = 0; i < 40 && pacer.isDraining(); i += 1) {
      clock.step(30);
    }
    return done.then(() => {
      assert.equal(pacer.getVisible(), finalText);
      assert.equal(
        emitted.slice(beforeReplace).some((snap) => snap.trim() === ""),
        false,
      );
    });
  });

  it("keeps the shown sentence when a later correction only changes a number", () => {
    const clock = makeManualClock();
    const emitted: string[] = [];
    const pacer = createStreamPacer({
      baseCps: 68,
      onUpdate: (v) => emitted.push(v),
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    const raw =
      "Выручка за январь составила 120 млн руб. Итог положительный по всем регионам, включая Минск и Брест, без исключения из отчёта.";
    const corrected = raw.replace("120", "125");
    pacer.pushTarget(raw);
    for (let i = 0; i < 80 && !pacer.getVisible().includes("Брест"); i += 1) {
      clock.step(25);
    }
    const before = pacer.getVisible();
    assert.ok(before.includes("120"), `number not on screen yet: ${JSON.stringify(before)}`);
    assert.ok(before.includes("Брест"), `tail not on screen yet: ${JSON.stringify(before)}`);

    const atReplace = emitted.length;
    pacer.replaceTarget(corrected);
    const after = pacer.getVisible();
    assert.equal(after, before, `shown text was rewritten: ${JSON.stringify(after)}`);
    assert.equal(
      emitted.slice(atReplace).some((snap) => !snap.startsWith(before)),
      false,
    );

    pacer.markDone(corrected);
    clock.step(16);
    assert.ok(pacer.getVisible().startsWith(before));
    pacer.stop();
  });

  it("keeps the shown answer when a later payload is a different text", () => {
    const clock = makeManualClock();
    const pacer = createStreamPacer({
      baseCps: 80,
      onUpdate: () => {},
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });
    pacer.pushTarget(
      "Выручка за январь составила 120 млн руб. Итог положительный по всем регионам.",
    );
    for (let i = 0; i < 40; i += 1) clock.step(30);
    assert.ok(pacer.getVisible().length > 40);
    const before = pacer.getVisible();
    pacer.replaceTarget("Совсем другой ответ про кассу и остатки.");
    assert.equal(pacer.getVisible(), before);
    pacer.markDone("Совсем другой ответ про кассу и остатки.");
    clock.step(20);
    assert.ok(pacer.getVisible().startsWith(before));
    pacer.stop();
  });

  it("handles replaceTarget from common prefix without resetting visible text to zero", () => {
    const clock = makeManualClock();
    const emitted: string[] = [];
    const pacer = createStreamPacer({
      baseCps: 100,
      onUpdate: (v) => emitted.push(v),
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    pacer.pushTarget("Выручка за январь составила 120 млн руб. Итог положительный.");
    for (let i = 0; i < 15; i += 1) {
      clock.step(25);
    }
    const beforeReplace = pacer.getVisible();
    assert.ok(beforeReplace.length > 15);

    // Grounding tweaks only the tail; prefix "Выручка за январь " stays identical.
    pacer.replaceTarget("Выручка за январь составила 125 млн руб.");
    const afterReplace = pacer.getVisible();
    assert.ok(
      afterReplace.startsWith("Выручка за январь "),
      `expected common prefix preserved, got: ${afterReplace}`,
    );
    pacer.stop();
  });

  it("drains remaining text smoothly on markDone and resolves the returned promise", async () => {
    const clock = makeManualClock();
    const emitted: string[] = [];
    const pacer = createStreamPacer({
      baseCps: 80,
      onUpdate: (v) => emitted.push(v),
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    const text = "Краткий итог: план перевыполнен по всем регионам без исключения.";
    let settled = false;
    const donePromise = pacer.markDone(text).then(() => {
      settled = true;
    });

    // Not instantaneously settled on first frame
    clock.step(16);
    assert.equal(settled, false);
    assert.ok(pacer.getVisible().length < text.length);

    // Step until drained
    for (let i = 0; i < 60 && pacer.isDraining(); i += 1) {
      clock.step(30);
    }
    await donePromise;
    assert.equal(settled, true);
    assert.equal(pacer.getVisible(), text);
  });

  it("never splits UTF-16 surrogate pairs (emoji)", () => {
    const clock = makeManualClock();
    const emitted: string[] = [];
    const pacer = createStreamPacer({
      baseCps: 60, // ~1 UTF-16 unit per 16ms frame
      onUpdate: (v) => emitted.push(v),
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    pacer.pushTarget("🚀📊✅");
    for (let i = 0; i < 12; i += 1) {
      clock.step(16);
      const vis = pacer.getVisible();
      if (vis.length > 0) {
        const lastCode = vis.charCodeAt(vis.length - 1);
        const isHighSurrogate = lastCode >= 0xd800 && lastCode <= 0xdbff;
        assert.equal(isHighSurrogate, false, `dangling high surrogate in ${JSON.stringify(vis)}`);
      }
    }
    pacer.stop();
  });

  it("reveals immediately when instant=true (reduced motion)", async () => {
    const clock = makeManualClock();
    const emitted: string[] = [];
    const pacer = createStreamPacer({
      instant: true,
      onUpdate: (v) => emitted.push(v),
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    pacer.pushTarget("Быстрый текст");
    assert.equal(pacer.getVisible(), "Быстрый текст");
    assert.equal(clock.pendingCount(), 0);
    await pacer.markDone("Быстрый текст!");
    assert.equal(pacer.getVisible(), "Быстрый текст!");
  });

  it("reveals a markdown table in one shot, without partial pipes or row-by-row growth", async () => {
    const clock = makeManualClock();
    const emitted: string[] = [];
    const pacer = createStreamPacer({
      baseCps: 80,
      onUpdate: (v) => emitted.push(v),
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    const tableMd = [
      "Вводная строка.",
      "",
      "| Область | Факт | План |",
      "| --- | --- | --- |",
      "| Минск | 184 520 | 180 000 |",
      "| Брест | 57 846 | 60 000 |",
      "",
      "Итог положительный.",
    ].join("\n");

    const donePromise = pacer.markDone(tableMd);
    for (let i = 0; i < 80 && pacer.isDraining(); i += 1) {
      clock.step(30);
    }
    await donePromise;
    assert.equal(pacer.getVisible(), tableMd);

    // None of the intermediate frames may expose a half-typed "| ..." table line
    for (const snap of emitted) {
      const lines = snap.split("\n");
      for (let idx = 0; idx < lines.length; idx += 1) {
        const line = lines[idx];
        if (!/^\s*\|/.test(line)) continue;
        assert.match(line, /^\s*\|.+\|\s*$/, `partial pipe line leaked: ${JSON.stringify(line)} in ${JSON.stringify(snap)}`);
      }
      const headerIdx = lines.indexOf("| Область | Факт | План |");
      if (headerIdx >= 0) {
        assert.equal(lines[headerIdx + 1], "| --- | --- | --- |", `header appeared without separator: ${JSON.stringify(snap)}`);
      }
    }

    const withHeader = emitted.findIndex((s) => s.includes("| --- | --- | --- |"));
    const withRow1 = emitted.findIndex((s) => s.includes("| Минск | 184 520 | 180 000 |"));
    const withRow2 = emitted.findIndex((s) => s.includes("| Брест | 57 846 | 60 000 |"));
    assert.ok(withHeader >= 0);
    assert.equal(withHeader, withRow1);
    assert.equal(withRow1, withRow2);
    const introOnly = emitted.findIndex(
      (s) => s.includes("Вводная строка.") && !s.includes("| Область"),
    );
    assert.ok(introOnly >= 0 && introOnly < withHeader);
    assert.ok(
      emitted
        .filter((s) => s.includes("| Область"))
        .every((s) => s.includes("| Минск |") && s.includes("| Брест |")),
    );
  });

  it("holds an open table until it closes, then reveals every row at once", () => {
    const clock = makeManualClock();
    const emitted: string[] = [];
    const pacer = createStreamPacer({
      baseCps: 120,
      onUpdate: (v) => emitted.push(v),
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    pacer.pushTarget("Данные:\n\n| Регион | Факт |\n| --- | --- |\n| Минск | 184");
    for (let i = 0; i < 20; i += 1) {
      clock.step(30);
    }
    assert.equal(pacer.getVisible(), "Данные:\n\n");

    pacer.pushTarget("Данные:\n\n| Регион | Факт |\n| --- | --- |\n| Минск | 184 520 |\n");
    for (let i = 0; i < 10; i += 1) {
      clock.step(30);
    }
    assert.equal(pacer.getVisible(), "Данные:\n\n");

    const closed =
      "Данные:\n\n| Регион | Факт |\n| --- | --- |\n| Минск | 184 520 |\n| Брест | 57 846 |\n\nИтог.";
    const beforeClose = emitted.length;
    pacer.pushTarget(closed);
    for (let i = 0; i < 8; i += 1) {
      clock.step(30);
    }
    const revealed = emitted.slice(beforeClose).find((s) => s.includes("| Регион |"));
    assert.ok(revealed, "table never appeared");
    assert.ok(revealed.includes("| Минск | 184 520 |"));
    assert.ok(revealed.includes("| Брест | 57 846 |"));
    assert.equal(
      emitted.some((s) => s.includes("| Регион |") && !s.includes("| Брест |")),
      false,
    );
    assert.equal(emitted.some((s) => s.endsWith("| Минск | 184")), false);
    pacer.stop();
  });

  it("does not stall standalone non-table pipe text on markDone", async () => {
    const clock = makeManualClock();
    const pacer = createStreamPacer({
      baseCps: 80,
      onUpdate: () => {},
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });
    const text = "| заметка без таблицы";
    const p = pacer.markDone(text);
    for (let i = 0; i < 40 && pacer.isDraining(); i += 1) {
      clock.step(30);
    }
    await p;
    assert.equal(pacer.getVisible(), text);
  });

  it("does not close the answer while a table is held, so the wait row stays out of the table slot", async () => {
    const clock = makeManualClock();
    const closed: boolean[] = [];
    const pacer = createStreamPacer({
      baseCps: 400,
      onUpdate: (_v, meta) => {
        if (meta) closed.push(meta.textClosed);
      },
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    pacer.pushTarget("Пауза.");
    for (let i = 0; i < 30 && pacer.isDraining(); i += 1) clock.step(30);
    assert.equal(pacer.getVisible(), "Пауза.");
    assert.equal(closed.at(-1), false);

    pacer.pushTarget("Пауза.\n\n| Регион | Факт |\n| --- | --- |\n| Минск | 184");
    for (let i = 0; i < 20; i += 1) clock.step(30);
    assert.equal(pacer.getVisible().includes("| Регион"), false);
    assert.equal(closed.some(Boolean), false);
    assert.equal(closed.at(-1), false);

    const done = pacer.markDone(
      "Пауза.\n\n| Регион | Факт |\n| --- | --- |\n| Минск | 184 520 |\n\nИтог.",
    );
    for (let i = 0; i < 40 && pacer.isDraining(); i += 1) clock.step(30);
    await done;
    assert.equal(closed.at(-1), true);
  });

  it("reports draining=true while typing and draining=false when caught up", async () => {
    const clock = makeManualClock();
    const states: boolean[] = [];
    const pacer = createStreamPacer({
      baseCps: 80,
      onUpdate: (_v, meta) => {
        if (meta) states.push(meta.draining);
      },
      now: clock.now,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
    });

    const text = "Короткий вывод по данным таблицы.";
    const p = pacer.markDone(text);
    for (let i = 0; i < 50 && pacer.isDraining(); i += 1) {
      clock.step(30);
    }
    await p;
    assert.ok(states.length >= 2);
    assert.equal(states[0], true);
    assert.equal(states[states.length - 1], false);
  });
});
