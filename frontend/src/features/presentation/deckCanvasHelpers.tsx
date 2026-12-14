/** Shared helpers & inline-editable primitives for DeckCanvas. */

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type CSSProperties,
} from "react";
import { apiUrl } from "../../api/client";
import { officeFace } from "./deckStyle";
import type { DeckIR } from "./deckTypes";

export type DeckMediaKind = "chart" | "photo" | "diagram";

function panelForSlide(
  style: DeckIR["style"] | undefined,
  slideIndex: number,
): string {
  const panels = style?.motif?.panels;
  if (panels && panels.length > 0) {
    return panels[slideIndex % panels.length] || panels[0];
  }
  const c = style?.colors || {};
  return c.panel || c.paper || "#f0ede4";
}

function luma(hex: string): number {
  const h = (hex || "").replace("#", "");
  if (h.length !== 6) return 0;
  const ch = (c: number) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  const r = ch(parseInt(h.slice(0, 2), 16));
  const g = ch(parseInt(h.slice(2, 4), 16));
  const b = ch(parseInt(h.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function cssVars(style?: DeckIR["style"], slideIndex = 0): CSSProperties {
  const c = style?.colors || {};
  const f = style?.fonts || {};
  const titleFont = officeFace(f.title || f.display, "title");
  const bodyFont = officeFace(f.body || f.fallback_pptx, "body");
  const accent = c.accent || "#4F6B14";
  const sheet = c.sheet || c.background || "#fffcf7";
  const paper = c.paper || sheet;
  const ink = c.ink || "#14161a";
  const options = [sheet, paper, ink];
  const dark = options.reduce((a, b) => (luma(a) < luma(b) ? a : b));
  const light = options.reduce((a, b) => (luma(a) > luma(b) ? a : b));
  const inkFor = (bg: string) => {
    let choice = luma(bg) >= 0.22 ? dark : light;
    if (Math.abs(luma(choice) - luma(bg)) < 0.12) {
      choice = choice === dark ? light : dark;
    }
    return choice;
  };
  let fieldB = options.reduce((a, b) =>
    Math.abs(luma(a) - luma(accent)) > Math.abs(luma(b) - luma(accent)) ? a : b,
  );
  if (fieldB.toUpperCase() === accent.toUpperCase()) {
    fieldB = luma(accent) >= 0.22 ? dark : light;
  }
  return {
    ["--deck-primary" as string]: c.primary || "#2E4208",
    ["--deck-accent" as string]: c.accent || "#4F6B14",
    ["--deck-ink" as string]: c.ink || "#14161a",
    ["--deck-ink-2" as string]: c.ink2 || "#2c3028",
    ["--deck-muted" as string]: c.muted || "#6A7160",
    ["--deck-paper" as string]: c.paper || "#f0ede4",
    ["--deck-sheet" as string]: c.sheet || c.background || "#fffcf7",
    ["--deck-rule" as string]: c.rule || "#e6e2d8",
    ["--deck-foil" as string]: c.foil || "#b8a36a",
    ["--deck-panel" as string]: panelForSlide(style, slideIndex),
    ["--deck-on-accent" as string]: inkFor(accent),
    ["--deck-field-b" as string]: fieldB,
    ["--deck-on-field-b" as string]: inkFor(fieldB),
    ["--deck-rail" as string]: c.primary || accent,
    ["--deck-on-rail" as string]: inkFor(c.primary || accent),
    ["--deck-font-title" as string]: titleFont,
    ["--deck-font-body" as string]: bodyFont,
  };
}

export type EditFocus = {
  onFocusField: (el: HTMLElement, label: string) => void;
};

export const EditFocusCtx = createContext<EditFocus>({
  onFocusField: () => undefined,
});

export function Editable({
  value,
  className,
  editing,
  multiline,
  label = "Текст",
  onCommit,
}: {
  value: string;
  className?: string;
  editing: boolean;
  multiline?: boolean;
  label?: string;
  onCommit: (next: string) => void;
}) {
  const { onFocusField } = useContext(EditFocusCtx);
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement === el) return;
    if (el.innerText !== value) el.innerText = value;
  }, [value]);

  if (!editing) {
    return <span className={className}>{value}</span>;
  }
  const Tag = multiline ? "div" : "span";
  return (
    <Tag
      ref={ref as never}
      className={`deck-ed ${className || ""}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      data-deck-label={label}
      onFocus={(e) => onFocusField(e.currentTarget, label)}
      onBlur={(e) => {
        const next = (e.currentTarget.innerText || "")
          .replace(/\s+/g, " ")
          .trim();
        if (next !== value) onCommit(next);
      }}
      onKeyDown={(e) => {
        if (!multiline && e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLElement).blur();
        }
      }}
    />
  );
}

export function TableCell({
  tag: Tag,
  value,
  rowIndex,
  colIndex,
  editing,
  onCommit,
}: {
  tag: "th" | "td";
  value: string | number;
  rowIndex: number;
  colIndex: number;
  editing: boolean;
  onCommit: (next: string) => void;
}) {
  const { onFocusField } = useContext(EditFocusCtx);
  const ref = useRef<HTMLTableCellElement | null>(null);
  const valStr = String(value ?? "");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement === el) return;
    if (el.innerText !== valStr) el.innerText = valStr;
  }, [valStr]);

  if (!editing) {
    return <Tag className="deck-cv-table-cell">{valStr}</Tag>;
  }

  const label =
    rowIndex === 0
      ? `Заголовок (${colIndex + 1})`
      : `Ячейка (${rowIndex}, ${colIndex + 1})`;

  return (
    <Tag
      ref={ref as never}
      className={`deck-cv-table-cell deck-ed ${rowIndex === 0 ? "is-header" : ""}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      tabIndex={0}
      data-deck-label={label}
      data-row-idx={rowIndex}
      data-col-idx={colIndex}
      onFocus={(e) => onFocusField(e.currentTarget, label)}
      onBlur={(e) => {
        const next = (e.currentTarget.innerText || "")
          .replace(/\s+/g, " ")
          .trim();
        if (next !== valStr) onCommit(next);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const tbody =
            e.currentTarget.closest("tbody") || e.currentTarget.closest("table");
          const nextRow = tbody?.querySelectorAll("tr")?.[rowIndex + 1];
          const nextCell =
            nextRow?.querySelectorAll<HTMLElement>("th, td")?.[colIndex];
          if (nextCell && (nextCell as HTMLElement).isContentEditable) {
            nextCell.focus();
          } else {
            (e.currentTarget as HTMLElement).blur();
          }
        } else if (e.key === "Tab") {
          const tbody =
            e.currentTarget.closest("tbody") || e.currentTarget.closest("table");
          const allRows = tbody?.querySelectorAll("tr");
          if (!allRows) return;
          if (e.shiftKey) {
            e.preventDefault();
            let targetCell: HTMLElement | null = null;
            if (colIndex > 0) {
              targetCell =
                allRows[rowIndex]?.querySelectorAll<HTMLElement>("th, td")?.[
                  colIndex - 1
                ] ?? null;
            } else if (rowIndex > 0) {
              const prevCells =
                allRows[rowIndex - 1]?.querySelectorAll<HTMLElement>("th, td");
              targetCell =
                prevCells && prevCells.length > 1
                  ? prevCells[prevCells.length - 2]
                  : null;
            }
            targetCell?.focus();
          } else {
            e.preventDefault();
            let targetCell: HTMLElement | null = null;
            const currentCells =
              allRows[rowIndex]?.querySelectorAll<HTMLElement>("th, td");
            if (
              currentCells &&
              colIndex + 1 < currentCells.length &&
              !currentCells[colIndex + 1].classList.contains(
                "deck-cv-table-op-cell",
              )
            ) {
              targetCell = currentCells[colIndex + 1];
            } else if (rowIndex + 1 < allRows.length) {
              targetCell =
                allRows[rowIndex + 1]?.querySelectorAll<HTMLElement>(
                  "th, td",
                )?.[0] ?? null;
            }
            targetCell?.focus();
          }
        }
      }}
    >
      {valStr}
    </Tag>
  );
}

export function mediaUrl(
  runId: string,
  id: string | undefined,
  version?: number,
): string | null {
  if (!id) return null;
  const base = apiUrl(
    `/api/runs/${encodeURIComponent(runId)}/slides/media/${encodeURIComponent(id)}.png`,
  );
  return version ? `${base}?v=${version}` : base;
}

export function mediaKind(id: string): DeckMediaKind {
  if (id.startsWith("cht_")) return "chart";
  if (id.startsWith("dia_")) return "diagram";
  return "photo";
}

export function mediaLabel(kind: DeckMediaKind): string {
  if (kind === "chart") return "Изменить график";
  if (kind === "diagram") return "Изменить схему";
  return "Изменить фото";
}
