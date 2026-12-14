import assert from "node:assert/strict";
import { test } from "node:test";
import {
  markdownBlockKey,
  renderLightMd,
  renderLightMdBlocks,
  spaceAnswer,
  stabilizeStreamingMd,
  unwrapAnswerTicks,
} from "./lightMd";

test("a chat answer drops backtick quotes and keeps the words", () => {
  const raw = "Лидер — `Минская` область, `факт` 210 против `плана`. **итог** ясен.\n\n```\nПоступления выросли.\n```";
  const plain = unwrapAnswerTicks(raw);
  assert.equal(plain.includes("`"), false);
  assert.match(plain, /Минская/);
  assert.match(plain, /факт/);
  assert.match(plain, /плана/);
  assert.match(plain, /Поступления выросли/);
  assert.match(plain, /\*\*итог\*\*/);
  const html = renderLightMd(plain);
  assert.equal(html.includes("`"), false);
  assert.doesNotMatch(html, /src-code/);
  assert.match(html, /<strong>итог<\/strong>/);
});

test("a glued numbered conclusion becomes separate paragraphs", () => {
  const raw =
    "Выводы: план выполнен. 1. Период — январь. 2. Выполнение плана 112%.";
  const spaced = spaceAnswer(raw);
  assert.match(spaced, /\n\n1\. Период/);
  assert.match(spaced, /\n\n2\. Выполнение/);
  const html = renderLightMd(raw);
  assert.equal((html.match(/<p class="src-p">/g) || []).length, 3);
});

test("tables wrap in scrollable container and query highlight never touches HTML tags", () => {
  const md = "| Поле | Описание |\n| --- | --- |\n| table | строка class |\n";
  const html = renderLightMd(md, "table");
  assert.match(html, /<div class="msg-table-wrap"><table class="msg-table" style="--msg-cols:2">/);
  assert.match(html, /<\/table><\/div>/);
  assert.match(html, /<mark class="src-hit">table<\/mark>/);
  // Attribute class="msg-table" must stay intact!
  assert.match(html, /class="msg-table"/);
});

test("stabilizeStreamingMd prevents unclosed bold/headings/code fences from flickering", () => {
  // Trailing bare heading marker doesn't flash raw "###"
  assert.equal(stabilizeStreamingMd("Итоги\n\n### "), "Итоги");
  // Unclosed bold renders as bold instead of literal "**Вывод"
  const boldHtml = renderLightMd(stabilizeStreamingMd("Текст\n\n**Вывод"));
  assert.match(boldHtml, /<strong>Вывод<\/strong>/);
  // Unclosed code fence closes cleanly
  const codeHtml = renderLightMd(stabilizeStreamingMd("Пример:\n\n```ts\nconst x = 1;"));
  assert.match(codeHtml, /<pre class="src-code"><code>/);
});

test("renderLightMdBlocks splits top-level blocks and keeps code fences intact", () => {
  const md = "## Заголовок\n\nПервый абзац.\n\n```py\na = 1\n\nb = 2\n```\n\n- раз\n- два";
  const blocks = renderLightMdBlocks(md);
  assert.equal(blocks.length, 4);
  assert.match(blocks[0], /^<h3 class="src-h">/);
  assert.match(blocks[1], /^<p class="src-p">/);
  assert.match(blocks[2], /^<pre class="src-code">/);
  assert.match(blocks[3], /^<ul class="src-ul">/);
});

test("a table stays its own block while the sentence after it is still streaming", () => {
  const md = "Ввод.\n| A | B |\n| --- | --- |\n| 1 | 2 |\nИтог растёт";
  const blocks = renderLightMdBlocks(md);
  assert.equal(blocks.length, 3);
  assert.match(blocks[0], /Ввод/);
  assert.match(blocks[1], /^<div class="msg-table-wrap">/);
  assert.doesNotMatch(blocks[1], /Итог/);
  assert.match(blocks[2], /Итог растёт/);
  const grown = renderLightMdBlocks(`${md} дальше`);
  assert.equal(markdownBlockKey(blocks[1], 1, 0), markdownBlockKey(grown[1], 1, 0));
  // The sentence under the grid grows every token. Its key stays, so React
  // does not destroy that node and yank the header above it.
  assert.equal(markdownBlockKey(blocks[2], 2, 0), markdownBlockKey(grown[2], 2, 0));
  assert.notEqual(markdownBlockKey(blocks[0], 0, 0), markdownBlockKey(blocks[2], 2, 0));
});

test("a table row without a closing pipe still joins the table", () => {
  const md = [
    "| Регион | Факт | План |",
    "| --- | --- | --- |",
    "| Брестская | 10 | 12 |",
    "| Минск | 23 414,38 | 47 680,67",
  ].join("\n");
  const html = renderLightMd(md);
  assert.match(html, /<td>Минск<\/td><td>23 414,38<\/td><td>47 680,67<\/td>/);
  assert.doesNotMatch(html, /\| Минск \|/);
});

test("stabilizeStreamingMd hides partial table rows and unconfirmed headers during streaming", () => {
  assert.equal(
    stabilizeStreamingMd("| Регион | Факт |\n| --- | --- |\n| Минск | 184"),
    "| Регион | Факт |\n| --- | --- |",
  );
  assert.equal(stabilizeStreamingMd("Итоги\n\n| Регион | Факт |"), "Итоги");
  assert.equal(
    stabilizeStreamingMd("Итоги\n\n| Регион | Факт |\n| ---"),
    "Итоги",
  );
  // A finished header line usually arrives with the newline already on it.
  // The blank tail must not leave raw pipes on screen. Once the separator
  // is complete, the header stays — dropping it again yanks the grid.
  assert.equal(stabilizeStreamingMd("Итоги\n\n| Регион | Факт |\n"), "Итоги");
  assert.equal(
    stabilizeStreamingMd("Итоги\n\n| Регион | Факт |\n| --- | --- |\n"),
    "Итоги\n\n| Регион | Факт |\n| --- | --- |",
  );
  assert.match(
    stabilizeStreamingMd("| A | B |\n| --- | --- |\n| 1 | 2 |\n"),
    /\| 1 \| 2 \|/,
  );
});
