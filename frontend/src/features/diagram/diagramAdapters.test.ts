import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  detectDiagramType,
  parseDiagram,
  serializeDiagram,
} from "./diagramAdapters";

describe("diagramAdapters", () => {
  it("detects all five headers", () => {
    assert.equal(detectDiagramType("flowchart TD\nA-->B"), "flowchart");
    assert.equal(detectDiagramType("sequenceDiagram\nA->>B: hi"), "sequence");
    assert.equal(detectDiagramType("mindmap\n  root"), "mindmap");
    assert.equal(detectDiagramType("timeline\n  section A\n    e1"), "timeline");
    assert.equal(
      detectDiagramType("stateDiagram-v2\n[*] --> A"),
      "stateDiagram",
    );
  });

  it("prefers hint when body is ambiguous", () => {
    assert.equal(detectDiagramType("A --> B", "sequence"), "sequence");
  });

  it("prefers Mermaid header over a conflicting typeHint", () => {
    assert.equal(
      detectDiagramType("flowchart TD\n  A --> B\n", "sequence"),
      "flowchart",
    );
    assert.equal(
      detectDiagramType("sequenceDiagram\n  A->>B: hi\n", "flowchart"),
      "sequence",
    );
  });

  it("opens remade dialogue flowchart in the visual editor", () => {
    const src = `flowchart TD
  A(["Старт: «нужен счёт#quot;"]):::start
  B("Менеджер"):::process
  C("Склад"):::process
  D(Счёт):::ok
  A --> B --> C --> D
`;
    const { ir, warning } = parseDiagram(src, {
      id: "dia_01",
      title: "Диалог оформления счёта",
      typeHint: "sequence",
    });
    assert.equal(warning, null);
    assert.equal(ir.type, "flowchart");
    assert.equal(ir.nodes.length, 4);
    assert.equal(ir.edges.length, 3);
    assert.match(ir.nodes[0].label, /нужен счёт»/);
  });

  it("round-trips flowchart", () => {
    const src = "flowchart TD\n  A[Start]:::start --> B{Go?}:::decision\n";
    const { ir, warning } = parseDiagram(src, {
      id: "dia_01",
      title: "T",
      typeHint: "flowchart",
    });
    assert.equal(warning, null);
    assert.equal(ir.type, "flowchart");
    assert.ok(ir.nodes.length >= 2);
    const out = serializeDiagram(ir);
    assert.match(out, /^flowchart\b/m);
    const again = parseDiagram(out, { id: "dia_01", title: "T" });
    assert.equal(again.ir.nodes.length, ir.nodes.length);
  });

  it("round-trips sequence", () => {
    const src =
      "sequenceDiagram\n  participant A as Алиса\n  participant B as Боб\n  A->>B: Привет\n  B-->>A: Ок\n";
    const { ir, warning } = parseDiagram(src, {
      id: "dia_01",
      title: "Диалог",
      typeHint: "sequence",
    });
    assert.equal(warning, null);
    assert.equal(ir.type, "sequence");
    assert.equal(ir.nodes.length, 2);
    assert.ok(ir.nodes.every((n) => n.id === "A" || n.id === "B"));
    assert.ok(ir.nodes.some((n) => /Алиса|A/.test(n.label)));
    assert.ok(ir.edges.some((e) => /Привет/.test(e.label || "")));
    assert.ok(ir.edges.some((e) => e.source === "B" && e.target === "A"));
    const out = serializeDiagram(ir);
    assert.match(out, /^sequenceDiagram/m);
    assert.match(out, /->>|-->>/);
    assert.doesNotMatch(out, /B_/);
  });

  it("round-trips mindmap", () => {
    const src = "mindmap\n  root((Касса))\n    Приход\n      Нал\n    Расход\n";
    const { ir, warning } = parseDiagram(src, {
      id: "dia_01",
      title: "Карта",
      typeHint: "mindmap",
    });
    assert.equal(warning, null);
    assert.equal(ir.type, "mindmap");
    assert.ok(ir.nodes.length >= 3);
    const out = serializeDiagram(ir);
    assert.match(out, /^mindmap/m);
    assert.match(out, /Касса|Приход/);
  });

  it("round-trips timeline", () => {
    const src =
      "timeline\n  title План\n  section Январь\n    Старт : открыли\n    Проверка\n  section Февраль\n    Итог\n";
    const { ir, warning } = parseDiagram(src, {
      id: "dia_01",
      title: "Таймлайн",
      typeHint: "timeline",
    });
    assert.equal(warning, null);
    assert.equal(ir.type, "timeline");
    assert.ok(ir.nodes.length >= 2);
    const out = serializeDiagram(ir);
    assert.match(out, /^timeline/m);
    assert.match(out, /section/);
  });

  it("round-trips stateDiagram", () => {
    const src =
      "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Done : ок\n  Done --> [*]\n";
    const { ir, warning } = parseDiagram(src, {
      id: "dia_01",
      title: "Состояния",
      typeHint: "stateDiagram",
    });
    assert.equal(warning, null);
    assert.equal(ir.type, "stateDiagram");
    assert.ok(ir.nodes.length >= 2);
    const out = serializeDiagram(ir);
    assert.match(out, /^stateDiagram/m);
    assert.match(out, /-->/);
  });

  it("keeps Cyrillic state labels and a single end [*] on round-trip", () => {
    const src = `stateDiagram-v2
  [*] --> Черновик
  Черновик --> Подтверждён
  Подтверждён --> В_доставке
  В_доставке --> Доставлен
  Подтверждён --> Отменён
  Отменён --> [*]
  Доставлен --> [*]
`;
    const { ir } = parseDiagram(src, {
      id: "dia_01",
      title: "Схема состояний заказа",
      typeHint: "stateDiagram",
    });
    const labels = ir.nodes.map((n) => n.label);
    assert.ok(labels.includes("Черновик"));
    assert.ok(labels.includes("Подтверждён"));
    assert.equal(ir.nodes.filter((n) => n.kind === "start").length, 1);
    assert.equal(ir.nodes.filter((n) => n.kind === "ok").length, 1);
    assert.ok(!labels.some((l) => /^n_/.test(l) || /^start(?:_\d+)?$/.test(l)));

    const out = serializeDiagram(ir);
    assert.match(out, /\[\*] -->/);
    assert.match(out, /--> \[\*]/);
    assert.doesNotMatch(out, /\bn_/);
    assert.doesNotMatch(out, /\bstart_\d+\b/);
    assert.match(out, /Черновик|\"Черновик\"/);
  });

  it("recovers labels from corrupted n_ / start_N mermaid", () => {
    const src = `stateDiagram-v2
  [*] --> n_Черновик
  n_Черновик --> n_Подтверждён
  n_Подтверждён --> n_Отменён
  n_Отменён --> start_2
  n_Подтверждён --> n_Доставлен
  n_Доставлен --> start_3
`;
    const { ir } = parseDiagram(src, {
      id: "dia_01",
      title: "Схема состояний заказа",
      typeHint: "stateDiagram",
    });
    assert.ok(ir.nodes.some((n) => n.label === "Черновик"));
    assert.ok(ir.nodes.some((n) => n.label === "Подтверждён"));
    assert.ok(!ir.nodes.some((n) => /^start(?:_\d+)?$/.test(n.label)));
    assert.ok(!ir.nodes.some((n) => n.label.startsWith("n_")));
  });

  it("never fatals on unknown body — empty editable IR", () => {
    const { ir, warning } = parseDiagram("%%% broken", {
      id: "dia_01",
      title: "X",
      typeHint: "mindmap",
    });
    assert.equal(ir.type, "mindmap");
    assert.ok(ir.nodes.length >= 1);
    assert.ok(warning);
    assert.doesNotMatch(warning, /не поддерж/i);
  });
});
