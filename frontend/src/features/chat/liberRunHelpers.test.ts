/** Node smoke for pure Liber helpers (run: npx tsx --test if available). */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FALLBACK_PALETTES } from "../../domain/liberConstants";
import { LIBER_MODE_PILLS, modeSurfaces } from "../../domain/liberModes";
import {
  effectiveThinkingMode,
  formatRunStatusError,
  isRunInFlight,
  provisionalSessionTitle,
  hideAssemblyGaps,
  isCannedStatus,
  reportLeadText,
  reportReadyText,
  reportTitle,
  rollbackOptimisticRun,
  softMediaFailToast,
  slidesTerminalKind,
  pipelineWatchKind,
  stageLabel,
} from "../../domain/runHelpers";

describe("liber surface copy", () => {
  it("presentation hint keeps diagrams on the deck", () => {
    const presentation = LIBER_MODE_PILLS.find((p) => p.id === "presentation");
    assert.equal(
      presentation?.hint,
      "Только презентация · PPTX и PDF — без отчёта, схемы на слайдах",
    );
  });

  it("fallback sunset swatch is the chart palette, not purple", () => {
    const sunset = FALLBACK_PALETTES.find((p) => p.id === "sunset");
    assert.equal(sunset?.swatches[0], "#EE6677");
    assert.equal(sunset?.swatches.includes("#4A154B"), false);
  });
});

describe("liberRunHelpers", () => {
  it("stageLabel charts detail", () => {
    assert.equal(stageLabel("charts", "cht_01"), "Рисую график…");
    assert.equal(stageLabel("latex"), "Собираю PDF…");
    assert.equal(stageLabel("queued"), "В очереди…");
    assert.equal(stageLabel("queued", "Жду прогон holder"), "Жду прогон holder");
  });

  it("slides terminal kind unblocks a deck wait", () => {
    assert.equal(slidesTerminalKind("running"), null);
    assert.equal(slidesTerminalKind("llm_retry"), null);
    assert.equal(slidesTerminalKind("ok"), "done");
    assert.equal(slidesTerminalKind("error"), "error");
    assert.equal(slidesTerminalKind("cancelled"), "cancelled");
  });

  it("queued run stays in flight", () => {
    assert.equal(isRunInFlight("queued"), true);
    assert.equal(isRunInFlight("running"), true);
    assert.equal(isRunInFlight("ok"), false);
  });

  it("stageLabel scales by thinking mode", () => {
    assert.match(stageLabel("llm", null, "diagram"), /схем/i);
    assert.match(stageLabel("diagram_repair", null, "diagram"), /схем/i);
    assert.equal(stageLabel("llm", null, "presentation"), "");
    assert.equal(stageLabel("llm", null, "report"), "");
    assert.doesNotMatch(stageLabel("llm", null, "presentation"), /собираю презентац|думаю над структур/i);
    assert.doesNotMatch(stageLabel("llm", null, "report"), /собираю документ|думаю над структур/i);
    assert.doesNotMatch(stageLabel("llm", null, "presentation"), /структуру слайд/i);
    assert.doesNotMatch(stageLabel("slides_llm", null, "presentation"), /структуру слайд/i);
    assert.match(stageLabel("slides_render", null, "presentation"), /слайд/i);
  });

  it("reportReadyText keeps text already on screen", () => {
    assert.equal(
      reportReadyText({ chat_summary: "  Итог  " } as never, "Уже видно начало ответа"),
      "Уже видно начало ответа",
    );
    assert.equal(
      reportReadyText(
        { chat_summary: "Уже видно начало ответа и конец" } as never,
        "Уже видно начало ответа",
      ),
      "Уже видно начало ответа и конец",
    );
    assert.equal(reportReadyText({ chat_summary: "  Итог  " } as never), "Итог");
    assert.equal(isCannedStatus("Думаю над структурой…"), true);
    assert.equal(isCannedStatus("Ок, собираем презентацию (графиков: 1)…"), true);
    assert.equal(
      reportReadyText({
        output_mode: "presentation",
        chat_summary: "Ок, собираем презентацию (графиков: 1)…",
      } as never),
      "",
    );
    assert.equal(
      reportReadyText({ chat_summary: "Готовый разбор" } as never, "Думаю над структурой…"),
      "Готовый разбор",
    );
    assert.equal(reportReadyText(undefined, " streamed "), "streamed");
    assert.equal(reportReadyText(), "Отчёт готов");
  });

  it("reportReadyText handles insufficient_data", () => {
    assert.equal(
      reportReadyText({
        insufficient_data: true,
        chat_summary: "Недостаточно данных для отчета.",
      } as never),
      "Недостаточно данных для отчета.",
    );
    assert.match(
      reportReadyText({
        insufficient_data: true,
      } as never),
      /недостаточно данных/i,
    );
  });

  it("reportLeadText hides duplicate lead for plain chat", () => {
    assert.equal(
      reportLeadText(
        {
          output_mode: "chat",
          chat_opening: "Вот анализ по данным.",
        } as never,
        "Вот анализ по данным.",
      ),
      undefined,
    );
    assert.equal(
      reportLeadText(
        {
          output_mode: "report",
          chat_opening: "Собираю отчёт по данным.",
        } as never,
        "Отчёт готов",
      ),
      "Собираю отчёт по данным.",
    );
  });

  it("reportReadyText is honest when diagram mode has zero diagrams", () => {
    assert.match(
      reportReadyText({
        output_mode: "diagram",
        diagrams: [],
      } as never),
      /не собралась|Ещё вариант/i,
    );
  });

  it("hides a shortcomings block and keeps the document line", () => {
    const shown = hideAssemblyGaps(
      [
        "Готов: отчёт.",
        "",
        "Недостатки",
        "Планировалось 4 графика, собрано только 2; недостающие графики — 2.",
        "",
        "Подробности — в полном документе (превью / PDF).",
        "",
        "Графиков не собралось: 2 из 4.",
      ].join("\n"),
    );
    assert.equal(shown.includes("Недостатки"), false);
    assert.equal(shown.includes("Планировалось"), false);
    assert.equal(/не собрал/i.test(shown), false);
    assert.equal(shown.includes("Готов"), true);
    assert.equal(shown.includes("Подробности"), true);
    const chart = hideAssemblyGaps(
      "Вот график по данным.\n\n![График: Факт и План](chart)\n\nСравнение факта и плана.",
    );
    assert.equal(chart.includes("!["), false);
    assert.equal(chart.includes("(chart)"), false);
    assert.equal(chart.includes("Вот график"), true);
    assert.equal(chart.includes("Сравнение"), true);
    const placeholder = hideAssemblyGaps(
      "Построил график.\n\n![График продаж](https://via.placeholder.com/600x400?text=x)\n\nВывод: молоко впереди.",
    );
    assert.equal(placeholder.includes("!["), false);
    assert.equal(placeholder.toLowerCase().includes("placeholder"), false);
    assert.equal(placeholder.includes("Построил"), true);
    assert.equal(placeholder.includes("молоко"), true);
    const chatMiss = hideAssemblyGaps(
      "Сравниваю продажи по регионам. График наглядно демонстрирует снижение.\n\nНе удалось нарисовать график по этим данным. Проверь, что в таблице есть числа для сравнения.",
    );
    assert.match(chatMiss, /Не удалось нарисовать график/);
    assert.match(chatMiss, /Сравниваю продажи/);
    const legacyMiss = hideAssemblyGaps(
      "Сравниваю продажи.\n\nГрафик не собрался — в чате нет PNG. Уточни пример или числа из Source.",
    );
    assert.match(legacyMiss, /График не собрался|Не удалось нарисовать/);
  });

  it("softMediaFailToast is suppressed for executive presentation mode", () => {
    assert.equal(
      softMediaFailToast({
        failed_charts: ["cht_01"],
        failed_figures: [],
      }),
      null,
    );
    assert.equal(softMediaFailToast({ warnings: [] }), null);
  });

  it("reportTitle prefers preview.title", () => {
    assert.equal(
      reportTitle({
        run_id: "r1",
        preview: { title: "  Board Update  " },
      } as never),
      "Board Update",
    );
    assert.equal(
      reportTitle({ run_id: "r2", output_mode: "diagram" } as never),
      "Схема · r2",
    );
    assert.equal(
      reportTitle({
        run_id: "r3",
        output_mode: "chat",
        title: "Поступления за январь 2025 года",
        chat_summary: "дай мне название данных\n\nРазбор.",
      } as never),
      "Поступления за январь 2025 года",
    );
    assert.equal(
      reportTitle({
        run_id: "r4",
        output_mode: "chat",
        chat_summary: "Выручка выросла с 10 до 12.\n\n| a | b |",
      } as never),
      "Новый чат",
    );
  });

  it("provisionalSessionTitle is Новый чат until LLM names it", () => {
    assert.equal(provisionalSessionTitle("report"), "Новый чат");
    assert.equal(provisionalSessionTitle("diagram"), "Новый чат");
    assert.equal(provisionalSessionTitle("presentation"), "Новый чат");
    assert.equal(provisionalSessionTitle(null), "Новый чат");
  });

  it("modeSurfaces gates artifacts by Liber mode", () => {
    const report = modeSurfaces("report");
    assert.equal(report.showReportPreview, true);
    assert.equal(report.showDiagram, true);
    assert.equal(report.showPresentation, false);

    const diagram = modeSurfaces("diagram");
    assert.equal(diagram.showReportPreview, false);
    assert.equal(diagram.showReportPdf, false);
    assert.equal(diagram.showDiagram, true);
    assert.equal(diagram.showPresentation, false);
    assert.equal(diagram.showSource, false);

    const deck = modeSurfaces("presentation");
    assert.equal(deck.showReportPreview, false);
    assert.equal(deck.showDiagram, false);
    assert.equal(deck.showPresentation, true);

    const chat = modeSurfaces("chat");
    assert.equal(chat.showDiagram, true);
    assert.equal(chat.showReportPdf, false);
    assert.equal(chat.showSource, false);
  });

  it("formatRunStatusError includes chart + TeX tail", () => {
    const msg = formatRunStatusError(
      {
        error: "latexmk failed",
        failed_charts: ["cht_02"],
        failed_figures: [],
        latex_log_tail: "a\n! Misplaced &\nend",
      },
      "run_x",
    );
    assert.match(msg, /latexmk failed/);
    assert.match(msg, /график cht_02/);
    assert.match(msg, /TeX:/);
    assert.match(msg, /Misplaced/);
    assert.match(msg, /run run_x/);
  });

  it("pipelineWatchKind settles a dead run and waits for a live deck", () => {
    assert.equal(pipelineWatchKind("error"), "error");
    assert.equal(pipelineWatchKind("cancelled"), "cancelled");
    assert.equal(pipelineWatchKind("running"), null);
    assert.equal(pipelineWatchKind("ok", null, "report"), "done");
    assert.equal(pipelineWatchKind("ok", "running", "presentation"), null);
    assert.equal(pipelineWatchKind("ok", "idle", "presentation"), null);
    assert.equal(pipelineWatchKind("ok", "error", "presentation"), "error");
    assert.equal(pipelineWatchKind("ok", "ok", "presentation"), "done");
  });

  it("effectiveThinkingMode respects workMode and server output_mode", () => {
    assert.equal(effectiveThinkingMode(null), "chat");
    assert.equal(effectiveThinkingMode("report"), "report");
    assert.equal(effectiveThinkingMode("diagram"), "diagram");
    assert.equal(effectiveThinkingMode("presentation"), "presentation");
    assert.equal(effectiveThinkingMode(null, "diagram"), "diagram");
    assert.equal(effectiveThinkingMode("report", "chat"), "chat");
    assert.match(stageLabel("queued", null, "chat"), /изучаю|чат|запрос/i);
    assert.match(stageLabel("llm", null, "chat"), /ответ/i);
  });

  it("rollbackOptimisticRun removes unstarted user and pending bot messages", () => {
    const msgs = [
      { id: "u0", role: "user" as const, text: "старое" },
      { id: "b0", role: "bot" as const, text: "ответ" },
      { id: "u1", role: "user" as const, text: "не ушло" },
      { id: "b1", role: "bot" as const, text: "", pending: true },
    ];
    const next = rollbackOptimisticRun(msgs, "u1", "b1");
    assert.deepEqual(
      next.map((m) => m.id),
      ["u0", "b0"],
    );
  });
});
