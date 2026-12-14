/** Deck-only style sheet — packs + hex + fonts + live preview.
 *  With messages in the chat, the same sheet also holds narrative templates.
 */

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import {
  DECK_FONT_OPTIONS,
  FALLBACK_DECK_PACKS,
  applyPackToStyle,
  type DeckStyle,
  type DeckThemePackInfo,
} from "./deckStyle";
import { DECK_TEMPLATE_CARDS, type DeckTemplateCard } from "./deckTemplates";
import {
  hasPreviewPngs,
  previewPngUrls,
  previewSlidesFor,
} from "./deckTemplatePreviews";
import { DeckStylePreview } from "./DeckStylePreview";
import { PreviewSlideFrame } from "./DeckTemplateGallery";
import { useFocusTrap } from "../../shared/useFocusTrap";

type Props = {
  open: boolean;
  style: DeckStyle;
  packs?: DeckThemePackInfo[];
  /** Chat already has messages: templates live in this sheet, not under the composer. */
  withTemplates?: boolean;
  onChange: (next: DeckStyle) => void;
  onClose: () => void;
  onSave?: (style: DeckStyle) => void;
};

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="deck-style-color">
      <span>{label}</span>
      <span className="deck-style-color-row">
        <input
          type="color"
          value={value.length === 7 ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          aria-label={label}
        />
        <input
          type="text"
          value={value}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
    </label>
  );
}

function templateParts(title: string): { pack: string; topic: string } {
  const split = title.split(" — ");
  const pack = split[0]?.trim() || title;
  const topic = split.slice(1).join(" — ").trim();
  return { pack, topic };
}

function selectedTemplate(style: DeckStyle): DeckTemplateCard | null {
  if (style.templateId) {
    return DECK_TEMPLATE_CARDS.find((card) => card.id === style.templateId) || null;
  }
  if (!style.structureId) return null;
  return (
    DECK_TEMPLATE_CARDS.find(
      (card) =>
        card.structureId === style.structureId && card.packId === style.themePack,
    ) || null
  );
}

function TemplateStage({ card }: { card: DeckTemplateCard }) {
  const key = card.previewId || card.structureId;
  const pngs = hasPreviewPngs(key) ? previewPngUrls(key) : [];
  const frames = previewSlidesFor(card.structureId);
  const count = pngs.length || frames.length;
  const [index, setIndex] = useState(0);
  const { pack, topic } = templateParts(card.title);

  useEffect(() => {
    setIndex(0);
  }, [card.id]);

  const at = count ? Math.min(index, count - 1) : 0;
  const go = (next: number) => {
    if (!count) return;
    setIndex(Math.max(0, Math.min(next, count - 1)));
  };

  return (
    <div className="deck-style-stage">
      <p className="deck-style-stage-kicker">{pack}</p>
      <h3 className="deck-style-stage-title">{topic || card.title}</h3>
      <div className="deck-style-stage-frame">
        {pngs[at] ? (
          <img src={pngs[at]} alt="" />
        ) : frames[at] ? (
          <PreviewSlideFrame slide={frames[at]} structureId={card.structureId} />
        ) : null}
      </div>
      {count > 1 ? (
        <div className="deck-style-stage-nav">
          <button
            type="button"
            aria-label="Предыдущий слайд"
            disabled={at <= 0}
            onClick={() => go(at - 1)}
          >
            ‹
          </button>
          <span>
            {String(at + 1).padStart(2, "0")}
            <span aria-hidden> / </span>
            {String(count).padStart(2, "0")}
          </span>
          <button
            type="button"
            aria-label="Следующий слайд"
            disabled={at >= count - 1}
            onClick={() => go(at + 1)}
          >
            ›
          </button>
        </div>
      ) : null}
      {count > 1 ? (
        <div className="deck-style-stage-film" role="tablist" aria-label="Слайды шаблона">
          {(pngs.length ? pngs : frames).map((item, i) => (
            <button
              key={pngs.length ? pngs[i] : `frame-${i}`}
              type="button"
              role="tab"
              aria-selected={i === at}
              aria-label={`Слайд ${i + 1}`}
              className={i === at ? "is-on" : ""}
              onClick={() => go(i)}
            >
              {pngs.length ? (
                <img src={item as string} alt="" />
              ) : (
                <PreviewSlideFrame
                  slide={frames[i]}
                  structureId={card.structureId}
                  compact
                />
              )}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function DeckStyleSheet({
  open,
  style,
  packs = FALLBACK_DECK_PACKS,
  withTemplates = false,
  onChange,
  onClose,
  onSave,
}: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, { active: open });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  const usable = packs.length ? packs : FALLBACK_DECK_PACKS;
  const chosen = withTemplates ? selectedTemplate(style) : null;

  function resetStyle() {
    const pack = usable.find((p) => p.id === "atelier") || usable[0];
    if (!pack) return;
    const next = applyPackToStyle(pack, style);
    onChange(
      withTemplates
        ? { ...next, structureId: undefined, templateId: undefined }
        : next,
    );
  }

  function pickTemplate(card: DeckTemplateCard) {
    const pack =
      usable.find((p) => p.id === card.packId) ||
      FALLBACK_DECK_PACKS.find((p) => p.id === card.packId);
    if (!pack) return;
    onChange({
      ...applyPackToStyle(pack, style),
      structureId: card.structureId,
      templateId: card.id,
    });
  }

  return (
    <div
      ref={dialogRef}
      className="deck-style-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`deck-style-sheet-panel${withTemplates ? " is-desk" : ""}`}
      >
        <header className="deck-style-sheet-head">
          <div>
            <p className="deck-style-eyebrow">презентация · стиль</p>
            <h2 id={titleId}>Стиль презентации</h2>
            <p className="deck-style-hint">
              {withTemplates
                ? "Шаблон и цвет следующей презентации. Текст чата не меняется. Отчёт PDF и DOCX тоже."
                : "Только для слайдов и презентации. Отчёт PDF/DOCX не меняется."}
            </p>
          </div>
          <div className="deck-style-sheet-actions">
            <button type="button" className="deck-style-ghost" onClick={resetStyle}>
              Сбросить
            </button>
            <button
              type="button"
              className="deck-style-save"
              onClick={() => {
                onSave?.(style);
                onClose();
              }}
            >
              Сохранить стиль
            </button>
            <button
              type="button"
              className="deck-style-x"
              onClick={onClose}
              aria-label="Закрыть"
            >
              ×
            </button>
          </div>
        </header>

        {withTemplates ? (
          <div className="deck-style-desk">
            <div className="deck-style-desk-main">
              <p className="deck-style-desk-label">Шаблоны</p>
              <div className="deck-style-tpl-grid" role="list">
                {DECK_TEMPLATE_CARDS.map((card) => {
                  const pack =
                    usable.find((p) => p.id === card.packId) ||
                    FALLBACK_DECK_PACKS.find((p) => p.id === card.packId);
                  const swatches = pack?.swatches || [
                    "#2E4208",
                    "#4F6B14",
                    "#FFFCF7",
                    "#14161a",
                  ];
                  const previewKey = card.previewId || card.structureId;
                  const pngs = hasPreviewPngs(previewKey)
                    ? previewPngUrls(previewKey)
                    : [];
                  const on = style.templateId
                    ? style.templateId === card.id
                    : style.themePack === card.packId &&
                      style.structureId === card.structureId;
                  const { pack: packName, topic } = templateParts(card.title);
                  const strip = pngs.slice(0, 3);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      role="listitem"
                      className={`deck-style-tpl${on ? " is-on" : ""}`}
                      aria-pressed={on}
                      onClick={() => pickTemplate(card)}
                    >
                      <span
                        className="deck-template-thumb"
                        style={
                          {
                            ["--pack-primary"]: swatches[0],
                            ["--pack-accent"]: swatches[1],
                            ["--pack-bg"]: swatches[2],
                            ["--pack-ink"]: swatches[3] || "#14161a",
                          } as CSSProperties
                        }
                      >
                        {pngs[0] ? (
                          <span className="deck-template-thumb-mat">
                            <img
                              className="deck-template-thumb-img"
                              src={pngs[0]}
                              alt=""
                            />
                          </span>
                        ) : null}
                        {on ? (
                          <span className="deck-template-selected-chip">Выбран</span>
                        ) : null}
                      </span>
                      {strip.length >= 2 ? (
                        <span className="deck-style-tpl-strip" aria-hidden>
                          {strip.map((src) => (
                            <img key={src} src={src} alt="" />
                          ))}
                        </span>
                      ) : null}
                      <span className="deck-style-tpl-copy">
                        <span className="deck-style-tpl-topic">
                          {topic || card.title}
                        </span>
                        <span className="deck-style-tpl-pack">{packName}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="deck-style-desk-label">Цвет</p>
              <div className="deck-style-swatches" role="group" aria-label="Цвет">
                {usable.map((p) => {
                  const on = style.themePack === p.id && style.presetId !== "custom";
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`deck-style-swatch${on ? " is-on" : ""}`}
                      aria-pressed={on}
                      onClick={() => onChange(applyPackToStyle(p, style))}
                    >
                      <span className="deck-style-swatch-pip" aria-hidden>
                        {p.swatches.slice(0, 4).map((c) => (
                          <i key={c} style={{ background: c }} />
                        ))}
                      </span>
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="deck-style-colors">
                <ColorField
                  label="Основной"
                  value={style.primary}
                  onChange={(primary) =>
                    onChange({ ...style, primary, presetId: "custom" })
                  }
                />
                <ColorField
                  label="Акцент"
                  value={style.accent}
                  onChange={(accent) =>
                    onChange({ ...style, accent, presetId: "custom" })
                  }
                />
                <ColorField
                  label="Фон"
                  value={style.background}
                  onChange={(background) =>
                    onChange({ ...style, background, presetId: "custom" })
                  }
                />
                <ColorField
                  label="Текст"
                  value={style.text}
                  onChange={(text) =>
                    onChange({ ...style, text, presetId: "custom" })
                  }
                />
              </div>

              <div className="deck-style-fonts">
                <label>
                  <span>Заголовок</span>
                  <select
                    value={style.fontTitle}
                    onChange={(e) =>
                      onChange({
                        ...style,
                        fontTitle: e.target.value,
                        presetId: "custom",
                      })
                    }
                  >
                    {DECK_FONT_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Текст</span>
                  <select
                    value={style.fontBody}
                    onChange={(e) =>
                      onChange({
                        ...style,
                        fontBody: e.target.value,
                        presetId: "custom",
                      })
                    }
                  >
                    {DECK_FONT_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <aside className="deck-style-desk-side">
              {chosen ? (
                <>
                  <TemplateStage card={chosen} />
                  <p className="deck-style-desk-note">Цвет, который уйдёт в сборку</p>
                  <DeckStylePreview style={style} />
                </>
              ) : (
                <>
                  <p className="deck-style-desk-note">
                    Шаблон не выбран. Следующая презентация возьмёт только этот цвет.
                  </p>
                  <DeckStylePreview style={style} />
                </>
              )}
            </aside>
          </div>
        ) : (
          <div className="deck-style-sheet-body">
            <div className="deck-style-controls">
              <div className="deck-style-packs" role="group" aria-label="Шаблон стиля">
                {usable.map((p) => {
                  const on = style.themePack === p.id;
                  const bg = p.swatches[2] || p.swatches[0] || "#f0ede4";
                  const ink = p.swatches[3] || "#14161a";
                  const accent = p.swatches[1] || p.swatches[0] || "#4F6B14";
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`deck-style-pack-card${on ? " on" : ""}`}
                      onClick={() => onChange(applyPackToStyle(p, style))}
                      aria-pressed={on}
                    >
                      <span
                        className={`deck-style-pack-thumb${p.id === "botanical" ? " is-botanical" : ""}${p.id === "relay" || p.id === "pastel" ? " is-split" : ""}${p.id === "ink" || p.id === "voltage" ? " is-ink" : ""}`}
                        style={{
                          background: bg,
                          color: ink,
                          ["--pack-accent" as string]: accent,
                        }}
                      >
                        <span className="deck-style-pack-thumb-bar" />
                        <span className="deck-style-pack-thumb-kicker">{p.label}</span>
                        <span className="deck-style-pack-thumb-title">
                          {p.id === "botanical"
                            ? "Мягкий финал"
                            : p.id === "voltage"
                              ? "Быстрый старт"
                              : p.id === "studio"
                                ? "Рабочая сессия"
                                : p.id === "ink"
                                  ? "Сигнал роста"
                                  : p.id === "relay"
                                    ? "Итоги квартала"
                                    : p.id === "signal"
                                      ? "Главный тезис"
                                      : p.id === "atelier"
                                        ? "Неделя запуска"
                                        : "Отчёт совету"}
                        </span>
                        {p.id === "botanical" ? (
                          <span className="deck-style-pack-thumb-fern" aria-hidden />
                        ) : (
                          <span className="deck-style-pack-thumb-panel" />
                        )}
                      </span>
                      <span className="deck-style-pack-meta">
                        <span className="deck-style-pack-swatches">
                          {p.swatches.slice(0, 4).map((c) => (
                            <i key={c} style={{ background: c }} />
                          ))}
                        </span>
                        <span className="deck-style-pack-name">{p.label}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="deck-style-colors">
                <ColorField
                  label="Основной"
                  value={style.primary}
                  onChange={(primary) =>
                    onChange({ ...style, primary, presetId: "custom" })
                  }
                />
                <ColorField
                  label="Акцент"
                  value={style.accent}
                  onChange={(accent) =>
                    onChange({ ...style, accent, presetId: "custom" })
                  }
                />
                <ColorField
                  label="Фон"
                  value={style.background}
                  onChange={(background) =>
                    onChange({ ...style, background, presetId: "custom" })
                  }
                />
                <ColorField
                  label="Текст"
                  value={style.text}
                  onChange={(text) =>
                    onChange({ ...style, text, presetId: "custom" })
                  }
                />
              </div>

              <div className="deck-style-fonts">
                <label>
                  <span>Заголовок</span>
                  <select
                    value={style.fontTitle}
                    onChange={(e) =>
                      onChange({
                        ...style,
                        fontTitle: e.target.value,
                        presetId: "custom",
                      })
                    }
                  >
                    {DECK_FONT_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Текст</span>
                  <select
                    value={style.fontBody}
                    onChange={(e) =>
                      onChange({
                        ...style,
                        fontBody: e.target.value,
                        presetId: "custom",
                      })
                    }
                  >
                    {DECK_FONT_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
            <DeckStylePreview style={style} />
          </div>
        )}
      </div>
    </div>
  );
}
