/** Reusable DeckCanvas slide text primitives (Head, Bullets, metrics). */

import type { DeckSlide } from "./deckTypes";
import { Editable } from "./deckCanvasHelpers";

/** Julius title-panel KPIs from takeaway (mirrors parse_hero_metrics). */
export function parseHeroMetrics(takeaway: string): { value: string; label: string }[] {
  const raw = (takeaway || "").trim();
  if (!raw) return [];
  const lines = raw.split(/\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 2 && lines.length % 2 === 0) {
    const out: { value: string; label: string }[] = [];
    for (let i = 0; i < lines.length; i += 2) {
      out.push({ value: lines[i], label: lines[i + 1] || "" });
    }
    return out;
  }
  const chunks = raw.replace(/\|/g, "·").split("·").map((c) => c.trim()).filter(Boolean);
  const out: { value: string; label: string }[] = [];
  for (const ch of chunks) {
    const seps = [" — ", " – ", " - ", ": "];
    let paired = false;
    for (const sep of seps) {
      if (ch.includes(sep)) {
        const [left, right] = ch.split(sep, 2);
        if (left?.trim() && right?.trim()) {
          out.push({ value: left.trim(), label: right.trim() });
          paired = true;
          break;
        }
      }
    }
    if (!paired && ch) out.push({ value: ch, label: "" });
  }
  return out.length >= 2 ? out.slice(0, 4) : [];
}

export function lenClass(text: string): string {
  const n = text.trim().split(/\s+/).filter(Boolean).length;
  if (n <= 6) return "is-short";
  if (n <= 12) return "is-mid";
  return "is-long";
}

export function closingNumber(slide: DeckSlide): { value: string; label: string } | null {
  const raw = (slide.takeaway || "").trim();
  if (!raw) return null;
  const line = raw.split("\n").map((s) => s.trim()).filter(Boolean)[0] || "";
  for (const sep of [" — ", " – ", " - "]) {
    if (line.includes(sep)) {
      const [value, label] = line.split(sep);
      if (value.trim() && label.trim() && value.trim().length <= 24) {
        return { value: value.trim(), label: label.trim() };
      }
    }
  }
  if (line.length <= 24) return { value: line, label: "" };
  return null;
}

export function Head({
  slide,
  editing,
  onField,
  compact,
}: {
  slide: DeckSlide;
  editing: boolean;
  onField: (p: Partial<DeckSlide>) => void;
  compact?: boolean;
}) {
  return (
    <header className={`deck-cv-head${compact ? " is-compact" : ""}`}>
      {slide.kicker ? (
        <Editable
          className="deck-cv-kicker"
          value={slide.kicker}
          editing={editing}
          onCommit={(v) => onField({ kicker: v })}
        />
      ) : null}
      <Editable
        className={`deck-cv-h2 ${lenClass(slide.title || "")}`}
        value={slide.title || ""}
        editing={editing}
        multiline
        onCommit={(v) => onField({ title: v })}
      />
      {slide.takeaway ? (
        <Editable
          className="deck-cv-takeaway"
          value={slide.takeaway}
          editing={editing}
          onCommit={(v) => onField({ takeaway: v })}
        />
      ) : null}
    </header>
  );
}

export const MAX_BULLETS = 5;

export function Bullets({
  slide,
  editing,
  onField,
  bands = false,
  interactive = false,
  hoveredBulletIdx = null,
  onHoverBullet,
  highlightedBulletIdx = null,
}: {
  slide: DeckSlide;
  editing: boolean;
  onField: (p: Partial<DeckSlide>) => void;
  bands?: boolean;
  interactive?: boolean;
  hoveredBulletIdx?: number | null;
  onHoverBullet?: (idx: number | null) => void;
  highlightedBulletIdx?: number | null;
}) {
  const bullets = slide.bullets || [];
  if (!bullets.length && !editing) return null;
  return (
    <div className="deck-cv-bullets-wrap">
      <ul className={`deck-cv-bullets${bands ? " deck-cv-bullets--bands" : ""}`}>
        {bullets.map((b, i) => {
          const isActive = hoveredBulletIdx === i || highlightedBulletIdx === i;
          const isDimmed =
            interactive &&
            (hoveredBulletIdx !== null || highlightedBulletIdx !== null) &&
            !isActive;
          const cls = [
            interactive ? "is-bullet-interactive" : "",
            isActive ? "is-active" : "",
            isDimmed ? "is-dimmed" : "",
          ]
            .filter(Boolean)
            .join(" ");

          return (
            <li
              key={i}
              className={cls || undefined}
              onMouseEnter={interactive ? () => onHoverBullet?.(i) : undefined}
              onMouseLeave={interactive ? () => onHoverBullet?.(null) : undefined}
            >
              <div className="deck-cv-bullet-row">
                <Editable
                  value={b}
                  editing={editing}
                  onCommit={(v) => {
                    const next = [...bullets];
                    next[i] = v;
                    onField({ bullets: next });
                  }}
                />
                {editing && bullets.length > 1 ? (
                  <button
                    type="button"
                    className="deck-cv-inline-del"
                    title="Удалить пункт"
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = bullets.filter((_, idx) => idx !== i);
                      onField({ bullets: next });
                    }}
                  >
                    ×
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {editing && bullets.length < MAX_BULLETS ? (
        <div className="deck-cv-bullet-actions">
          <button
            type="button"
            className="deck-cv-inline-add"
            onClick={(e) => {
              e.stopPropagation();
              onField({ bullets: [...bullets, "Новый тезис"] });
            }}
          >
            + Пункт списка
          </button>
        </div>
      ) : null}
    </div>
  );
}
