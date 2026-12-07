import assert from "node:assert/strict";
import test from "node:test";
import {
  artifactRunIds,
  botHistoryResult,
  historyResult,
  messageHasArtifact,
  messagesFromMemory,
  priorRunIdFromMessages,
  restoredBotResult,
  storedOpenLabel,
} from "./priorRun";

test("priorRunIdFromMessages uses the latest bot run, skipping an empty pending bubble", () => {
  const id = priorRunIdFromMessages([
    { role: "user", text: "первый" },
    { role: "bot", text: "готово", result: { run_id: "run_a" } },
    { role: "user", text: "короче" },
    { role: "bot", text: "жду", pending: true },
  ]);
  assert.equal(id, "run_a");
});

test("priorRunIdFromMessages stays on the chat head after the rail shows an older file", () => {
  const id = priorRunIdFromMessages([
    {
      role: "bot",
      result: { run_id: "report_run", chain_head: "chat_head" },
    },
  ]);
  assert.equal(id, "chat_head");
});

test("an isolated carried file does not become the next chat", () => {
  assert.equal(
    priorRunIdFromMessages([
      {
        role: "bot",
        result: { run_id: "source_old", isolated: true },
      },
    ]),
    null,
  );
});

test("priorRunIdFromMessages is empty on a fresh chat", () => {
  assert.equal(priorRunIdFromMessages([]), null);
  assert.equal(
    priorRunIdFromMessages([{ role: "user", text: "только вопрос" }]),
    null,
  );
});

test("messagesFromMemory keeps the chat in order, including a later edit", () => {
  let n = 0;
  const lines = messagesFromMemory(
    [
      {
        run_id: "a",
        chat_prompt: "первый",
        chat_summary: "ответ 1",
      },
      {
        run_id: "b",
        chat_prompt: "переделай введение",
        chat_summary: "Переписал",
        dialogue: [
          { user: "ещё точнее", assistant: "Переписал раздел «Введение»" },
        ],
      },
    ],
    () => `id${(n += 1)}`,
  );
  assert.deepEqual(
    lines.map((line) => line.text),
    [
      "первый",
      "ответ 1",
      "переделай введение",
      "Переписал",
      "ещё точнее",
      "Переписал раздел «Введение»",
    ],
  );
  assert.equal(lines[0].role, "user");
  assert.equal(lines.at(-1)?.role, "bot");
});

test("messagesFromMemory keeps paragraph breaks for the screen", () => {
  let n = 0;
  const lines = messagesFromMemory(
    [
      {
        chat_prompt: "Первая мысль.\n\nВторая мысль.",
        chat_summary: "Касса держится.\n\n- пункт один\n- пункт два",
        chat_opening: "Соберу ответ.\nБез новых чисел.",
      },
    ],
    () => `id${(n += 1)}`,
  );
  assert.equal(lines[0].text, "Первая мысль.\n\nВторая мысль.");
  assert.equal(lines[1].text, "Касса держится.\n\n- пункт один\n- пункт два");
  assert.equal(lines[1].lead, "Соберу ответ.\nБез новых чисел.");
});

test("messagesFromMemory restores the dashboard card from the saved screen", () => {
  let n = 0;
  const lines = messagesFromMemory(
    [
      {
        chat_prompt: "разбери",
        chat_summary: "Выручка 12.",
        dashboard_source:
          "# Данные дашборда\n\n## Заголовок\nПоступления за январь\n\n| А | Б |\n| --- | --- |\n| Минск | 12 |\n",
      },
    ],
    () => `id${(n += 1)}`,
  );
  assert.equal(lines[1].role, "bot");
  assert.equal(lines[1].dashboard?.shots[0]?.name, "Поступления за январь");
  assert.match(lines[1].dashboard?.shots[0]?.markdown || "", /Минск/);
});

test("messagesFromMemory keeps uploaded photos on the user line", () => {
  let n = 0;
  const lines = messagesFromMemory(
    [
      {
        chat_prompt: "смотри",
        chat_summary: "вижу",
        photos: [{ name: "usr_01", url: "/api/runs/a/figures/usr_01.png" }],
      },
    ],
    () => `id${(n += 1)}`,
  );
  assert.equal(lines[0].role, "user");
  assert.deepEqual(lines[0].photos, [
    { name: "usr_01", url: "/api/runs/a/figures/usr_01.png" },
  ]);
  assert.equal(lines[1].photos, undefined);
});

test("messagesFromMemory and botHistoryResult restore inline chart/diagram previews", () => {
  let n = 0;
  const lines = messagesFromMemory(
    [
      {
        run_id: "run_chart",
        output_mode: "chat",
        chat_prompt: "Построй график по лидерам",
        chat_summary: "Построил график.",
        previews: [
          {
            url: "/api/runs/run_chart/previews/cht_01.png",
          },
          {
            id: "dia_01",
            kind: "diagram",
            url: "/api/runs/run_chart/previews/dia_01.png",
          },
        ],
      },
    ],
    () => `id${(n += 1)}`,
  );
  const botLine = lines[1];
  assert.equal(botLine?.role, "bot");
  assert.equal(botLine?.runId, "run_chart");
  assert.equal(botLine?.outputMode, "chat");
  assert.equal(botLine?.previews?.[0]?.id, "cht_01");
  assert.equal(botLine?.previews?.[0]?.kind, "chart");

  const res = botHistoryResult(botLine!, "fallback_run");
  assert.equal(res?.run_id, "run_chart");
  assert.equal(res?.output_mode, "chat");
  assert.equal(res?.previews?.length, 2);
  assert.equal(res?.charts_ok, 1);
});

test("messagesFromMemory keeps an edited photo under the later reply", () => {
  let n = 0;
  const lines = messagesFromMemory(
    [
      {
        run_id: "run_photo",
        output_mode: "chat",
        chat_prompt: "нарисуй красную машину",
        chat_summary: "Собрал картинку.",
        previews: [
          { id: "fig_01", kind: "figure", url: "/api/runs/run_photo/figures/fig_01.png?v=1" },
        ],
        dialogue: [
          {
            user: "сделай её синей",
            assistant: "Меняю фото. Исходный снимок остаётся основой.",
            previews: [
              { id: "fig_01", kind: "figure", url: "/api/runs/run_photo/figures/fig_01.png?v=2" },
            ],
          },
        ],
      },
    ],
    () => `id${(n += 1)}`,
  );
  const generated = lines[1];
  const edited = lines.at(-1);
  assert.equal(generated?.previews?.[0]?.url, "/api/runs/run_photo/figures/fig_01.png?v=1");
  assert.equal(edited?.role, "bot");
  assert.equal(edited?.previews?.[0]?.url, "/api/runs/run_photo/figures/fig_01.png?v=2");
  assert.equal(edited?.outputMode, "chat");
  const shown = botHistoryResult(edited!, "fallback_run");
  assert.equal(shown?.previews?.[0]?.id, "fig_01");
  assert.equal(shown?.output_mode, "chat");
});

test("a report turn keeps its file when the same run also has a chart", () => {
  const statuses = new Map<string, import("./liberTypes").RunResult>([
    [
      "run_rep",
      {
        run_id: "run_rep",
        status: "ok",
        output_mode: "report",
        downloads: { pdf: "/api/runs/run_rep/files/source.pdf" },
        charts_ok: 1,
        figures_ok: 0,
        charts_planned: ["cht_01"],
        figures_planned: [],
        warnings: [],
        preview: { title: "Отчёт", blocks: [{ type: "paragraph", text: "Текст" }] },
      },
    ],
    [
      "run_deck",
      {
        run_id: "run_deck",
        status: "ok",
        output_mode: "presentation",
        downloads: { pptx: "/api/runs/run_deck/files/deck.pptx" },
        charts_ok: 1,
        figures_ok: 0,
        charts_planned: ["cht_02"],
        figures_planned: [],
        warnings: [],
        slides_status: "ok",
        slide_pngs: ["/api/runs/run_deck/slides/png/slide_01.png"],
      },
    ],
  ]);
  const report = restoredBotResult(
    {
      role: "bot",
      runId: "run_rep",
      outputMode: "report",
      previews: [{ id: "cht_01", kind: "chart", url: "/c.png" }],
    },
    statuses,
    "run_chat",
  );
  assert.equal(report?.downloads.pdf, "/api/runs/run_rep/files/source.pdf");
  assert.equal(report?.output_mode, "report");
  assert.equal(report?.previews?.[0]?.id, "cht_01");
  assert.equal(messageHasArtifact(report), true);
  const deck = restoredBotResult(
    {
      role: "bot",
      runId: "run_deck",
      outputMode: "presentation",
      previews: [
        { id: "cht_02", kind: "chart", url: "/c2.png" },
        { id: "dia_01", kind: "diagram", url: "/d.png" },
      ],
    },
    statuses,
    "run_chat",
  );
  assert.equal(deck?.downloads.pptx, "/api/runs/run_deck/files/deck.pptx");
  assert.equal(deck?.slide_pngs?.[0], "/api/runs/run_deck/slides/png/slide_01.png");
  assert.equal(messageHasArtifact(deck), true);
  const later = restoredBotResult(
    {
      role: "bot",
      runId: "run_chat",
      outputMode: "chat",
      previews: [{ id: "cht_03", kind: "chart", url: "/c3.png" }],
    },
    statuses,
    "run_chat",
  );
  assert.equal(later?.output_mode, "chat");
  assert.equal(later?.downloads.pdf, undefined);
  assert.equal(messageHasArtifact(later), false);
  assert.deepEqual(artifactRunIds([
    { id: "u", role: "user", text: "сделай отчёт" },
    { id: "b1", role: "bot", text: "готово", runId: "run_rep", outputMode: "report" },
    { id: "b2", role: "bot", text: "слайды", runId: "run_deck", outputMode: "presentation" },
    { id: "b3", role: "bot", text: "график", runId: "run_chat", outputMode: "chat" },
  ]), ["run_rep", "run_deck"]);
});

test("a past report or deck can be opened from its run id", () => {
  const report = historyResult(
    { role: "bot", text: "Готово", runId: "run_rep", outputMode: "report" },
    "head",
  );
  assert.equal(report?.run_id, "run_rep");
  assert.equal(report?.output_mode, "report");
  assert.equal(storedOpenLabel(report?.output_mode), "Открыть отчёт");
  const deck = historyResult(
    { role: "bot", text: "Слайды", runId: "run_deck", outputMode: "presentation" },
    "head",
  );
  assert.equal(storedOpenLabel(deck?.output_mode), "Открыть презентацию");
  assert.equal(
    historyResult({ role: "bot", text: "привет", runId: "run_chat", outputMode: "chat" }, "head"),
    undefined,
  );
});

test("a reopened text chat keeps the latest run for the next message", () => {
  let n = 0;
  const lines = messagesFromMemory(
    [
      {
        run_id: "run_a",
        output_mode: "chat",
        chat_prompt: "сколько касса",
        chat_summary: "Касса 12.",
      },
      {
        run_id: "run_b",
        output_mode: "chat",
        chat_prompt: "а вчера",
        chat_summary: "Вчера было 9.",
        dialogue: [{ user: "уточни", assistant: "Имелась в виду касса за вчера." }],
      },
    ],
    () => `id${(n += 1)}`,
  );
  const msgs = lines.map((line) =>
    line.role === "bot"
      ? { role: "bot" as const, result: restoredBotResult(line, new Map(), "run_b") }
      : { role: "user" as const },
  );
  assert.equal(priorRunIdFromMessages(msgs), "run_b");
  const last = msgs.at(-1);
  assert.equal(last?.role, "bot");
  assert.equal(messageHasArtifact(last && "result" in last ? last.result : undefined), false);
});

test("a later chat answer stays the chain head after a report is reopened", () => {
  const statuses = new Map<string, import("./liberTypes").RunResult>([
    [
      "run_rep",
      {
        run_id: "run_rep",
        status: "ok",
        output_mode: "report",
        downloads: { pdf: "/api/runs/run_rep/files/source.pdf" },
        charts_ok: 0,
        figures_ok: 0,
        charts_planned: [],
        figures_planned: [],
        warnings: [],
        preview: { title: "Отчёт", blocks: [{ type: "paragraph", text: "Текст" }] },
      },
    ],
  ]);
  const report = restoredBotResult(
    { runId: "run_rep", outputMode: "report" },
    statuses,
    "run_chat",
  );
  const chat = restoredBotResult(
    { runId: "run_chat", outputMode: "chat" },
    statuses,
    "run_chat",
  );
  assert.equal(
    priorRunIdFromMessages([
      { role: "bot", result: report },
      { role: "user" },
      { role: "bot", result: chat },
    ]),
    "run_chat",
  );
  assert.equal(messageHasArtifact(chat), false);
  assert.equal(report?.downloads.pdf, "/api/runs/run_rep/files/source.pdf");
});

test("messagesFromMemory restores attached documents on user turns", () => {
  let n = 0;
  const lines = messagesFromMemory(
    [
      {
        run_id: "run_doc",
        chat_prompt: "Сравни отчёт и заметку",
        chat_summary: "Сравнил.",
        attachments: [
          {
            name: "отчёт.pdf",
            title: "отчёт.pdf",
            fileName: "отчёт.pdf",
            text: "Текст PDF",
            viewMode: "document",
            previewUrl: "/api/source/files/ing_1/preview",
            originalUrl: "/api/source/files/ing_1/original",
            format: "pdf",
          },
          {
            name: "заметка.txt",
            text: "Текст заметки",
          },
        ],
      },
    ],
    () => `id${(n += 1)}`,
  );
  assert.equal(lines[0].role, "user");
  assert.equal(lines[0].attachments?.length, 2);
  assert.equal(lines[0].attachments?.[0]?.viewMode, "document");
  assert.equal(lines[0].attachments?.[0]?.previewUrl, "/api/source/files/ing_1/preview");
  assert.equal(lines[0].attachments?.[1]?.fileName, "заметка.txt");
});
