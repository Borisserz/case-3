/** Soft-repair LLM Mermaid before render (mirrors case3.diagrams.sanitize). */

const CLASS_ASSIGN =
  /^([ \t]*)class(?!Def\b)[ \t]+([A-Za-z][\w,-]*)[ \t]+(.+?)\s*$/i;
const EDGE_LABEL_SPACES = /([-=.~]{2,})\s+\|([^|]+)\|\s+/g;
const SEQ_KEYWORDS =
  /^(participant|actor|note|box|create|destroy|activate|deactivate|rect|loop|alt|opt|par|critical|break|end|autonumber|links?|title|accTitle|accDescr)\b/i;
const SEQ_ARROW = /->|-->|->>|-->>|-x|--x|-\)|--\)/;
const SEQ_KEYWORD_AS =
  /^([ \t]*)(participant|actor)\s+(.+?)\s+as\s+(.+)$/i;
const AS_LINE = /^([ \t]*)(.+?)\s+as\s+(.+)$/i;

function repairSequenceDiagramLines(src: string): string {
  const lines = src.split("\n");
  if (!lines.some((l) => /^\s*sequenceDiagram\b/i.test(l))) {
    return src;
  }
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("%%") || SEQ_ARROW.test(trimmed)) {
        return line;
      }
      const kwMatch = SEQ_KEYWORD_AS.exec(line);
      if (kwMatch) {
        const indent = kwMatch[1] ?? "";
        const kw = kwMatch[2];
        let id = (kwMatch[3] ?? "").trim();
        const alias = (kwMatch[4] ?? "").trim();
        if (/\s/.test(id) && !(id.startsWith('"') && id.endsWith('"'))) {
          id = `"${id}"`;
        }
        return `${indent}${kw} ${id} as ${alias}`;
      }
      if (SEQ_KEYWORDS.test(trimmed)) {
        return line;
      }
      const m = AS_LINE.exec(line);
      if (m) {
        const indent = m[1] ?? "";
        let id = (m[2] ?? "").trim();
        const alias = (m[3] ?? "").trim();
        if (/\s/.test(id) && !(id.startsWith('"') && id.endsWith('"'))) {
          id = `"${id}"`;
        }
        return `${indent}participant ${id} as ${alias}`;
      }
      return line;
    })
    .join("\n");
}

function repairClassAssignLines(src: string): string {
  return src
    .split("\n")
    .flatMap((line) => {
      const m = CLASS_ASSIGN.exec(line);
      if (!m) return [line];
      const indent = m[1] ?? "";
      const rawNodes = m[2] ?? "";
      const rawNames = m[3] ?? "";
      const nodes = rawNodes
        .split(",")
        .map((n) => n.trim().replace(/^:+/, ""))
        .filter(Boolean);
      const names = rawNames
        .trim()
        .split(/\s+/)
        .map((n) => n.replace(/^:+/, ""))
        .filter(Boolean);
      if (names.length === 1 && nodes.length >= 1) {
        return [`${indent}class ${nodes.join(",")} ${names[0]}`];
      }
      if (
        names.length === nodes.length &&
        names.every((n) => /^[A-Za-z][\w-]*$/.test(n))
      ) {
        return nodes.map((node, i) => `${indent}class ${node} ${names[i]}`);
      }
      // Unmappable — drop (:::role / classDef may still style).
      return [];
    })
    .join("\n");
}

const SHORT_ROLE = /(?<=[\]\)\}>])::(?!:)(?=[A-Za-z])/g;
const FLOW_EDGE = /-->|---|-\.->|==>|~~~|--o|o--|--x/;
const FLOW_NODE = /^\s*([A-Za-z][\w-]*)\s*(?:@\{|\[|\(|\{|>|\/)/;
const FLOW_SKIP = new Set([
  "flowchart",
  "subgraph",
  "graph",
  "end",
  "class",
  "classdef",
  "style",
  "direction",
  "linkstyle",
  "click",
]);

const MINDMAP_HDR = /^\s*mindmap\b/i;
const MINDMAP_SKIP = /^\s*(?:%%|classDef\b|class\s|style\s|linkStyle\b|click\b)/i;

function mindmapLineIndent(line: string): number {
  const expanded = line.replace(/\t/g, "  ");
  return expanded.length - expanded.trimStart().length;
}

function mindmapFailingIndex(indents: number[]): number | null {
  if (!indents.length) return null;
  const base = indents[0] ?? 0;
  const levels = [0];
  for (let i = 1; i < indents.length; i++) {
    const rel = (indents[i] ?? 0) - base;
    if (rel <= 0) return i;
    if (!levels.some((lv) => lv < rel)) return i;
    levels.push(rel);
  }
  return null;
}

/** Lift flat mindmap siblings under the first root (Mermaid "No parent could be found"). */
function repairMindmapIndent(src: string): string {
  const lines = src.split(/\r?\n/);
  if (!lines.some((line) => MINDMAP_HDR.test(line))) return src;
  const nodes: { index: number; indent: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const stripped = line.trim();
    if (!stripped || MINDMAP_HDR.test(stripped) || MINDMAP_SKIP.test(stripped)) {
      continue;
    }
    if (stripped === "---") continue;
    nodes.push({ index: i, indent: mindmapLineIndent(line) });
  }
  if (nodes.length < 2) return src;
  const indents = nodes.map((n) => n.indent);
  const base = indents[0] ?? 0;
  let step = 2;
  for (const ind of indents.slice(1)) {
    if (ind > base) {
      step = Math.max(2, ind - base);
      break;
    }
  }
  for (let guard = 0; guard < indents.length * 4; guard++) {
    const bad = mindmapFailingIndex(indents);
    if (bad === null) break;
    const cur = indents[bad] ?? 0;
    indents[bad] = cur <= base ? base + step : cur + step;
  }
  if (mindmapFailingIndex(indents) !== null) return src;
  const out = [...lines];
  nodes.forEach((node, i) => {
    const stripped = (out[node.index] ?? "").trim();
    out[node.index] = `${" ".repeat(indents[i] ?? 0)}${stripped}`;
  });
  return out.join("\n");
}

/** TD/LR with only node declarations lays out as a gap row and draws no arrows. */
function chainEdgelessFlowchart(src: string): string {
  const lines = src.split(/\r?\n/);
  if (!lines.some((line) => /^\s*flowchart\b/i.test(line))) return src;
  if (lines.some((line) => !line.trim().startsWith("%%") && FLOW_EDGE.test(line))) {
    return src;
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (line.trim().startsWith("%%")) continue;
    const match = FLOW_NODE.exec(line);
    if (!match) continue;
    const nodeId = match[1] ?? "";
    if (FLOW_SKIP.has(nodeId.toLowerCase()) || seen.has(nodeId)) continue;
    seen.add(nodeId);
    ids.push(nodeId);
  }
  if (ids.length < 2) return src;
  const edges = ids.slice(0, -1).map((id, i) => `  ${id} --> ${ids[i + 1]}`);
  return `${src.replace(/\s+$/, "")}\n${edges.join("\n")}`;
}

/** Repair broken `class A,B foo bar` lines + sequence diagram participants + edge-label spaces for live Mermaid. */
export function repairMermaidSource(source: string): string {
  let raw = (source || "").trim();
  if (!raw) return raw;
  raw = raw.replace(SHORT_ROLE, ":::");
  raw = repairClassAssignLines(raw);
  raw = repairSequenceDiagramLines(raw);
  raw = raw.replace(EDGE_LABEL_SPACES, "$1|$2| ");
  raw = chainEdgelessFlowchart(raw);
  raw = repairMindmapIndent(raw);
  return raw;
}
