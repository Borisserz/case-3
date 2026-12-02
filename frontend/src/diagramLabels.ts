/** RU labels for Mermaid diagram types (Liber UI). */

const TYPE_RU: Record<string, string> = {
  flowchart: "Процесс",
  sequence: "Диалог",
  mindmap: "Карта",
  timeline: "Таймлайн",
  stateDiagram: "Состояния",
  state: "Состояния",
};

const TYPE_BLURB: Record<string, string> = {
  flowchart: "шаги и ветки решения",
  sequence: "кто кому пишет",
  mindmap: "дерево тем от корня",
  timeline: "этапы во времени",
  stateDiagram: "статусы и переходы",
  state: "статусы и переходы",
};

export function diagramTypeLabel(type?: string | null): string {
  const t = (type || "").trim();
  if (!t) return "Схема";
  return TYPE_RU[t] || t;
}

/** Short RU description for a Mermaid type id. */
export function diagramTypeBlurb(type?: string | null): string {
  const t = (type || "").trim();
  return TYPE_BLURB[t] || "";
}
