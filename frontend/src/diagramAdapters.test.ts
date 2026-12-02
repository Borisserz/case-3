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
