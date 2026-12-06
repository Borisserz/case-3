/** Mermaid ↔ DiagramIR adapters for all Liber diagram types (visual editor). */

import {
  type DiaEdge,
  type DiaKind,
  type DiaNode,
  type DiagramIR,
  type DiagramTypeId,
  parseMermaidFlowchart,
  serializeMermaidFlowchart,
} from "./diagramIr";

export type ParseDiagramResult = {
  ir: DiagramIR;
  /** Soft recovery note — never «тип не поддерживается». */
  warning: string | null;
};

const TYPE_HEADERS: { type: DiagramTypeId; re: RegExp }[] = [
  { type: "sequence", re: /^sequenceDiagram\b/i },
  { type: "mindmap", re: /^mindmap\b/i },
  { type: "timeline", re: /^timeline\b/i },
  { type: "stateDiagram", re: /^stateDiagram(?:-v2)?\b/i },
  { type: "flowchart", re: /^(?:flowchart|graph)\b/i },
];

function slugId(raw: string, fallback: string): string {
  const s = (raw || "")
    .replace(/[^\wА-Яа-яЁё]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  if (s && /^[A-Za-z]/.test(s)) return s;
  if (s) return `n_${s}`;
  return fallback;
}

function uniqueId(base: string, used: Set<string>): string {
  let id = base || "n";
  if (!used.has(id)) {
    used.add(id);
    return id;
  }
  let i = 2;
  while (used.has(`${id}_${i}`)) i += 1;
  const next = `${id}_${i}`;
  used.add(next);
  return next;
}

function normalizeTypeHint(typeHint?: string | null): DiagramTypeId | null {
  const hint = (typeHint || "").trim();
  if (
    hint === "flowchart" ||
    hint === "sequence" ||
    hint === "mindmap" ||
    hint === "timeline" ||
    hint === "stateDiagram"
  ) {
    return hint;
  }
  if (hint === "state") return "stateDiagram";
  return null;
}

export function detectDiagramType(
  mermaid: string,
  typeHint?: string | null,
): DiagramTypeId {
  const hint = normalizeTypeHint(typeHint);
  const lines = (mermaid || "").replace(/\r\n/g, "\n").split("\n");
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("%%") || line.startsWith("```")) continue;
    for (const row of TYPE_HEADERS) {
      if (row.re.test(line)) {
        // Header wins over a stale/wrong stored type (remake changed family).
        return row.type;
      }
    }
    break;
  }
  if (hint) return hint;
  if (/-->|<-->|-\.->/.test(mermaid || "")) return "flowchart";
  return "flowchart";
}

export function emptyDiagramIr(
  type: DiagramTypeId,
  meta: { id: string; title: string },
): DiagramIR {
  const rootLabel =
    type === "sequence"
      ? "Участник"
      : type === "mindmap"
        ? "Корень"
        : type === "timeline"
          ? "Этап"
          : type === "stateDiagram"
            ? "Состояние"
            : "Шаг";
  return {
    id: meta.id,
    title: meta.title,
    type,
    direction: type === "sequence" || type === "timeline" ? "LR" : "TD",
    nodes: [{ id: "n1", label: rootLabel, kind: "start" }],
    edges: [],
  };
}

export function parseDiagram(
  mermaid: string,
  meta: { id: string; title: string; typeHint?: string | null },
): ParseDiagramResult {
  const type = detectDiagramType(mermaid, meta.typeHint);
  try {
    let ir: DiagramIR;
    switch (type) {
      case "sequence":
        ir = parseSequence(mermaid, meta);
        break;
      case "mindmap":
        ir = parseMindmap(mermaid, meta);
        break;
      case "timeline":
        ir = parseTimeline(mermaid, meta);
        break;
      case "stateDiagram":
        ir = parseState(mermaid, meta);
        break;
      default:
        ir = parseMermaidFlowchart(mermaid, meta);
        break;
    }
    ir.type = type;
    if (!ir.nodes.length) {
      return {
        ir: emptyDiagramIr(type, meta),
        warning: "Схему не разобрали — соберите узлы заново",
      };
    }
    return { ir, warning: null };
  } catch {
    return {
      ir: emptyDiagramIr(type, meta),
      warning: "Схему не разобрали — соберите узлы заново",
    };
  }
}

export function serializeDiagram(ir: DiagramIR): string {
  const type = ir.type || "flowchart";
  switch (type) {
    case "sequence":
      return serializeSequence(ir);
    case "mindmap":
      return serializeMindmap(ir);
    case "timeline":
      return serializeTimeline(ir);
    case "stateDiagram":
      return serializeState(ir);
    default:
      return serializeMermaidFlowchart(ir);
  }
}

/** Palette kinds shown in the visual editor for a diagram family. */
export function kindOptionsForType(
  type: DiagramTypeId,
): { id: DiaKind; label: string }[] {
  if (type === "flowchart") {
    return [
      { id: "start", label: "Старт" },
      { id: "process", label: "Процесс" },
      { id: "decision", label: "Решение" },
      { id: "ok", label: "Успех" },
      { id: "warn", label: "Риск / возврат" },
      { id: "data", label: "Данные" },
    ];
  }
  if (type === "sequence") {
    return [{ id: "process", label: "Участник" }];
  }
  if (type === "mindmap") {
    return [
      { id: "start", label: "Корень" },
      { id: "process", label: "Тема" },
    ];
  }
  if (type === "timeline") {
    return [
      { id: "data", label: "Секция" },
      { id: "process", label: "Событие" },
    ];
  }
  return [
    { id: "start", label: "Начало" },
    { id: "process", label: "Состояние" },
    { id: "ok", label: "Финиш" },
  ];
}

function parseSequence(
  mermaid: string,
  meta: { id: string; title: string },
): DiagramIR {
  const used = new Set<string>();
  const nodes: DiaNode[] = [];
  const edges: DiaEdge[] = [];
  const alias = new Map<string, string>();
  let edgeSeq = 0;

  const ensureActor = (rawId: string, label?: string) => {
    const key = rawId.trim();
    let id = alias.get(key);
    if (id) {
      if (label) {
        const n = nodes.find((x) => x.id === id);
        if (n && (!n.label || n.label === id)) n.label = label;
      }
      return id;
    }
    id = uniqueId(slugId(key, "A"), used);
    alias.set(key, id);
    nodes.push({
      id,
      label: (label || key).trim() || id,
      kind: "process",
    });
    return id;
  };

  for (const raw of (mermaid || "").replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("%%")) continue;
    if (/^sequenceDiagram\b/i.test(line)) continue;
    // Actor ids are word tokens — never swallow arrow dashes (`B-->>A`).
    const part = line.match(
      /^participant\s+([A-Za-z][\w]*)(?:\s+as\s+(.+))?$/i,
    );
    if (part) {
      ensureActor(part[1], (part[2] || part[1]).trim());
      continue;
    }
    const actor = line.match(
      /^actor\s+([A-Za-z][\w]*)(?:\s+as\s+(.+))?$/i,
    );
    if (actor) {
      ensureActor(actor[1], (actor[2] || actor[1]).trim());
      continue;
    }
    const msg = line.match(
      /^([A-Za-z][\w]*)\s*(-->>|->>|-->|--x)\s*([A-Za-z][\w]*)\s*:\s*(.*)$/,
    );
    if (msg) {
      const s = ensureActor(msg[1]);
      const t = ensureActor(msg[3]);
      edges.push({
        id: `e${++edgeSeq}`,
        source: s,
        target: t,
        label: (msg[4] || "").trim() || undefined,
      });
    }
  }

  if (!nodes.length) {
    throw new Error("empty sequence");
  }
  return {
    id: meta.id,
    title: meta.title,
    type: "sequence",
    direction: "LR",
    nodes,
    edges,
  };
}

function serializeSequence(ir: DiagramIR): string {
  const lines = ["sequenceDiagram"];
  for (const n of ir.nodes) {
    const label = (n.label || n.id).replace(/\n/g, " ").trim();
    if (label && label !== n.id) {
      lines.push(`  participant ${n.id} as ${label}`);
    } else {
      lines.push(`  participant ${n.id}`);
    }
  }
  for (const e of ir.edges) {
    const text = (e.label || "").replace(/\n/g, " ").trim() || "…";
    lines.push(`  ${e.source}->>${e.target}: ${text}`);
  }
  return lines.join("\n") + "\n";
}

function parseMindmap(
  mermaid: string,
  meta: { id: string; title: string },
): DiagramIR {
  const used = new Set<string>();
  const nodes: DiaNode[] = [];
  const edges: DiaEdge[] = [];
  const stack: { indent: number; id: string }[] = [];
  let edgeSeq = 0;
  let started = false;

  for (const raw of (mermaid || "").replace(/\r\n/g, "\n").split("\n")) {
    if (/^\s*mindmap\b/i.test(raw.trim()) && !started) {
      started = true;
      continue;
    }
    if (!raw.trim() || raw.trim().startsWith("%%")) continue;
    const indent = raw.match(/^\s*/)?.[0].length ?? 0;
    let label = raw.trim();
    label = label
      .replace(/^\(\((.+)\)\)$/, "$1")
      .replace(/^\[(.+)\]$/, "$1")
      .replace(/^\((.+)\)$/, "$1")
      .replace(/^\{(.+)\}$/, "$1")
      .trim();
    if (!label) continue;
    const id = uniqueId(slugId(label, "t"), used);
    const kind: DiaKind = nodes.length === 0 ? "start" : "process";
    nodes.push({ id, label, kind });
    while (stack.length && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }
    if (stack.length) {
      edges.push({
        id: `e${++edgeSeq}`,
        source: stack[stack.length - 1].id,
        target: id,
      });
    }
    stack.push({ indent, id });
  }

  if (!nodes.length) throw new Error("empty mindmap");
  return {
    id: meta.id,
    title: meta.title,
    type: "mindmap",
    direction: "TD",
    nodes,
    edges,
  };
}

function serializeMindmap(ir: DiagramIR): string {
  const children = new Map<string, string[]>();
  const roots = new Set(ir.nodes.map((n) => n.id));
  for (const e of ir.edges) {
    roots.delete(e.target);
    const list = children.get(e.source) || [];
    list.push(e.target);
    children.set(e.source, list);
  }
  const rootIds = [...roots];
  if (!rootIds.length && ir.nodes[0]) rootIds.push(ir.nodes[0].id);
  const lines = ["mindmap"];
  const labelOf = (id: string) =>
    (ir.nodes.find((n) => n.id === id)?.label || id).replace(/\n/g, " ").trim();

  const walk = (id: string, depth: number) => {
    const pad = "  ".repeat(depth + 1);
    const label = labelOf(id);
    if (depth === 0) {
      lines.push(`${pad}root((${label}))`);
    } else {
      lines.push(`${pad}${label}`);
    }
    for (const c of children.get(id) || []) walk(c, depth + 1);
  };
  for (const r of rootIds) walk(r, 0);
  return lines.join("\n") + "\n";
}

function parseTimeline(
  mermaid: string,
  meta: { id: string; title: string },
): DiagramIR {
  const used = new Set<string>();
  const nodes: DiaNode[] = [];
  const edges: DiaEdge[] = [];
  let edgeSeq = 0;
  let sectionId: string | null = null;
  let prevEvent: string | null = null;
  let prevSection: string | null = null;

  const addNode = (label: string, kind: DiaKind) => {
    const id = uniqueId(slugId(label, kind === "data" ? "s" : "e"), used);
    nodes.push({ id, label, kind });
    return id;
  };

  for (const raw of (mermaid || "").replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("%%")) continue;
    if (/^timeline\b/i.test(line)) continue;
    if (/^title\b/i.test(line)) continue;
    const sec = line.match(/^section\s+(.+)$/i);
    if (sec) {
      sectionId = addNode(sec[1].trim(), "data");
      if (prevSection) {
        edges.push({
          id: `e${++edgeSeq}`,
          source: prevSection,
          target: sectionId,
        });
      }
      prevSection = sectionId;
      prevEvent = null;
      continue;
    }
    const eventLabel = line.replace(/\s*:\s*.*$/, "").trim();
    if (!eventLabel) continue;
    const eid = addNode(eventLabel, "process");
    if (sectionId) {
      edges.push({
        id: `e${++edgeSeq}`,
        source: sectionId,
        target: eid,
      });
    } else if (prevEvent) {
      edges.push({
        id: `e${++edgeSeq}`,
        source: prevEvent,
        target: eid,
      });
    }
    prevEvent = eid;
  }

  if (!nodes.length) throw new Error("empty timeline");
  return {
    id: meta.id,
    title: meta.title,
    type: "timeline",
    direction: "LR",
    nodes,
    edges,
  };
}

function serializeTimeline(ir: DiagramIR): string {
  const lines = ["timeline", `  title ${ir.title || "Таймлайн"}`];
  const sections = ir.nodes.filter((n) => n.kind === "data");
  const events = ir.nodes.filter((n) => n.kind !== "data");
  const childOf = new Map<string, string[]>();
  for (const e of ir.edges) {
    const list = childOf.get(e.source) || [];
    list.push(e.target);
    childOf.set(e.source, list);
  }
  if (sections.length) {
    for (const s of sections) {
      lines.push(`  section ${s.label || s.id}`);
      for (const cid of childOf.get(s.id) || []) {
        const ev = ir.nodes.find((n) => n.id === cid);
        if (ev) lines.push(`    ${ev.label || ev.id}`);
      }
    }
  } else {
    lines.push("  section Этапы");
    for (const ev of events) {
      lines.push(`    ${ev.label || ev.id}`);
    }
  }
  return lines.join("\n") + "\n";
}

function decodeStateLabel(raw: string): string {
  const name = raw.trim().replace(/^["']|["']$/g, "");
  if (!name || name === "[*]") return name;
  // Old editor slugs: n_Черновик / n_В_доставке
  const slug = name.match(/^n_(.+)$/i);
  if (slug) return slug[1].replace(/_/g, " ").trim() || name;
  // Junk terminals from a prior [*] bug
  if (/^start(?:_\d+)?$/i.test(name) || /^end(?:_\d+)?$/i.test(name)) {
    return "[*]";
  }
  return name;
}

function stateRef(label: string): string {
  const text = (label || "").replace(/\n/g, " ").trim();
  if (!text) return "State";
  if (text === "[*]") return "[*]";
  // Mermaid accepts quoted labels; required for Cyrillic / spaces / punctuation.
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(text)) {
    return `"${text.replace(/"/g, "'")}"`;
  }
  return text;
}

function parseState(
  mermaid: string,
  meta: { id: string; title: string },
): DiagramIR {
  const used = new Set<string>();
  const nodes: DiaNode[] = [];
  const edges: DiaEdge[] = [];
  let edgeSeq = 0;
  let startId: string | null = null;
  let endId: string | null = null;

  const ensureTerminal = (role: "start" | "end") => {
    if (role === "start") {
      if (!startId) {
        startId = uniqueId("start", used);
        nodes.push({ id: startId, label: "Начало", kind: "start" });
      }
      return startId;
    }
    if (!endId) {
      endId = uniqueId("end", used);
      nodes.push({ id: endId, label: "Конец", kind: "ok" });
    }
    return endId;
  };

  const ensure = (raw: string, role: "source" | "target") => {
    const decoded = decodeStateLabel(raw);
    if (decoded === "[*]") {
      return ensureTerminal(role === "source" ? "start" : "end");
    }
    const existing = nodes.find(
      (n) =>
        n.label === decoded ||
        n.id === raw.trim() ||
        n.id === decoded ||
        decodeStateLabel(n.id) === decoded,
    );
    if (existing) return existing.id;
    const id = uniqueId(slugId(decoded, "s"), used);
    nodes.push({
      id,
      label: decoded,
      kind:
        decoded.toLowerCase().includes("end") || decoded === "Done"
          ? "ok"
          : "process",
    });
    return id;
  };

  for (const raw of (mermaid || "").replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("%%")) continue;
    if (/^stateDiagram(?:-v2)?\b/i.test(line)) continue;
    // state "Label" as id
    const alias = line.match(/^state\s+(".*?"|'.*?'|\S+)\s+as\s+(\S+)\s*$/i);
    if (alias) {
      const label = decodeStateLabel(alias[1]);
      const asId = alias[2].replace(/^["']|["']$/g, "");
      if (label && label !== "[*]") {
        const existing = nodes.find((n) => n.id === asId || n.label === label);
        if (existing) {
          existing.label = label;
          if (!used.has(existing.id)) used.add(existing.id);
        } else {
          const id = used.has(asId) ? uniqueId(slugId(label, "s"), used) : asId;
          used.add(id);
          nodes.push({ id, label, kind: "process" });
        }
      }
      continue;
    }
    if (/^\[\*\]\s*$/.test(line)) {
      ensureTerminal("start");
      continue;
    }
    const m = line.match(/^(.+?)\s*-->\s*(.+?)(?:\s*:\s*(.*))?$/);
    if (!m) continue;
    const s = ensure(m[1], "source");
    const t = ensure(m[2], "target");
    edges.push({
      id: `e${++edgeSeq}`,
      source: s,
      target: t,
      label: (m[3] || "").trim() || undefined,
    });
  }

  if (!nodes.length) throw new Error("empty state");
  return {
    id: meta.id,
    title: meta.title,
    type: "stateDiagram",
    direction: "TD",
    nodes,
    edges,
  };
}

function serializeState(ir: DiagramIR): string {
  const lines = ["stateDiagram-v2"];
  const byId = new Map(ir.nodes.map((n) => [n.id, n]));
  const isStart = (id: string) => byId.get(id)?.kind === "start";
  const isEnd = (id: string) => {
    const n = byId.get(id);
    if (!n) return false;
    if (n.kind === "ok" && !ir.edges.some((e) => e.source === id)) return true;
    return n.label === "Конец" && !ir.edges.some((e) => e.source === id);
  };
  const token = (id: string) => {
    if (isStart(id)) return "[*]";
    if (isEnd(id)) return "[*]";
    const n = byId.get(id);
    return stateRef(n?.label || id);
  };

  for (const e of ir.edges) {
    const mid = e.label ? ` : ${e.label.replace(/\n/g, " ").trim()}` : "";
    lines.push(`  ${token(e.source)} --> ${token(e.target)}${mid}`);
  }
  for (const n of ir.nodes) {
    if (n.kind === "start" || isEnd(n.id)) continue;
    if (ir.edges.some((e) => e.source === n.id || e.target === n.id)) continue;
    lines.push(`  ${stateRef(n.label || n.id)}`);
  }
  return lines.join("\n") + "\n";
}
