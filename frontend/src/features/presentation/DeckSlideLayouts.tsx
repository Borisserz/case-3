/** Layout renderers for DeckCanvas (MediaSlot + SlideBody). */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { LiveChart } from "../report/LiveChart";
import { MermaidView } from "../diagram/MermaidView";
import { diagramLegendStrokes } from "./deckStyle";
import {
  Editable,
  mediaKind,
  mediaLabel,
  mediaUrl,
  TableCell,
  type DeckMediaKind,
} from "./deckCanvasHelpers";
import type { DeckKpi, DeckSlide } from "./deckTypes";
import type { DiagramInfo } from "../diagram/DiagramFullscreen";
import { parseMermaidFlowchart } from "../diagram/diagramIr";
import { matchBulletToNodeIds, matchNodeToBulletIndex } from "../diagram/diagramSlideSync";
import { chartTypeAllowsEdit } from "../../domain/chartTypeFit";
import {
  addTableCol,
  addTableRow,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  deleteTableCol,
  deleteTableRow,
  ensureTableRows,
  updateTableCell,
} from "../../domain/tableSlideEdit";
import {
  Bullets,
  closingNumber,
  Head,
  lenClass,
  parseHeroMetrics,
} from "./DeckSlideParts";

export function MediaSlot({
  runId,
  mediaId,
  editing,
  open,
  version,
  hero,
  chartType,
  onMediaClick,
  onDiagramZoom,
  highlightNodeIds,
  onNodeHover,
  previewHtml,
  diagramMermaid,
  children,
}: {
  runId: string;
  mediaId: string | undefined;
  editing: boolean;
  open?: boolean;
  version?: number;
  hero?: boolean;
  chartType?: string;
  onMediaClick?: (id: string, kind: DeckMediaKind) => void;
  onDiagramZoom?: () => void;
  highlightNodeIds?: Set<string> | null;
  onNodeHover?: (nodeId: string | null) => void;
  previewHtml?: string | null;
  diagramMermaid?: string | null;
  children?: ReactNode;
}) {
  const img = mediaUrl(runId, mediaId, version);
  const live = Boolean(previewHtml && open && mediaId?.startsWith("cht_"));
  const diagram = Boolean(diagramMermaid && mediaId?.startsWith("dia_"));
  const [diagramBroken, setDiagramBroken] = useState(false);
  useEffect(() => {
    setDiagramBroken(false);
  }, [diagramMermaid, mediaId]);
  const effectiveId = mediaId || "usr_01";
  const kind = mediaKind(effectiveId);
  const kpiLocked =
    kind === "chart" && !chartTypeAllowsEdit(chartType || "");
  const clickable = Boolean(editing && onMediaClick && !kpiLocked);
  const className = `deck-cv-media${hero ? " deck-cv-media-hero" : ""}${
    clickable ? " is-editable" : ""
  }${open ? " is-open" : ""}${kpiLocked && editing ? " is-kpi-locked" : ""}`;
  // Live Mermaid can fail after a frontend rebuild (stale hashed chunk → HTML
  // MIME error). Prefer the already-rendered slide PNG when that happens.
  const body = live ? (
    <div className="deck-cv-live">
      <LiveChart html={previewHtml || ""} compact />
    </div>
  ) : diagram && !diagramBroken ? (
    <div className="deck-cv-diagram-live">
      <MermaidView
        source={diagramMermaid || ""}
        className="is-slide"
        fitParent
        highlightNodeIds={highlightNodeIds}
        onNodeHover={onNodeHover}
        onError={(err) => {
          if (err && img) setDiagramBroken(true);
        }}
      />
    </div>
  ) : img ? (
    <img src={img} alt="" />
  ) : diagram ? (
    <div className="deck-cv-diagram-live">
      <MermaidView
        source={diagramMermaid || ""}
        className="is-slide"
        fitParent
        highlightNodeIds={highlightNodeIds}
        onNodeHover={onNodeHover}
      />
    </div>
  ) : (
    <div className="deck-cv-empty deck-cv-empty--clickable">
      <span className="deck-cv-empty-icon" aria-hidden>📷</span>
      <span>{editing ? "+ Добавить фото" : "Медиа"}</span>
    </div>
  );
  if (clickable) {
    return (
      <div
        role="button"
        tabIndex={0}
        className={className}
        aria-label={mediaLabel(kind)}
        aria-pressed={open}
        onClick={() => onMediaClick?.(effectiveId, kind)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onMediaClick?.(effectiveId, kind);
          }
        }}
      >
        {body}
        <span className="deck-cv-media-hint" aria-hidden>
          {mediaId ? "Изменить" : "+ Добавить"}
        </span>
        {children}
      </div>
    );
  }
  return (
    <div
      className={className}
      onClick={
        diagram && onDiagramZoom
          ? (e) => {
              e.stopPropagation();
              onDiagramZoom();
            }
          : undefined
      }
    >
      {body}
      {children}
    </div>
  );
}

export function SlideBody({
  runId,
  slide,
  brand,
  editing,
  onField,
  splitTitle,
  darkBleed,
  motifPanels,
  mediaVersion,
  openMediaId,
  chartTypes,
  onMediaClick,
  onDiagramZoom,
  previewHtml,
  diagramMermaid,
  diagramPalette,
}: {
  runId: string;
  slide: DeckSlide;
  brand: string;
  editing: boolean;
  onField: (patch: Partial<DeckSlide>) => void;
  splitTitle?: boolean;
  darkBleed?: boolean;
  motifPanels?: string[];
  mediaVersion?: number;
  openMediaId?: string | null;
  chartTypes?: Record<string, string>;
  onMediaClick?: (id: string, kind: DeckMediaKind) => void;
  onDiagramZoom?: (diagram: DiagramInfo) => void;
  previewHtml?: string | null;
  diagramMermaid?: string | null;
  diagramPalette?: string;
}) {
  const layout = slide.layout;
  const mid = slide.chart_id || slide.media_id;
  const img = mediaUrl(runId, mid, mediaVersion);
  const panels = motifPanels || [];

  const [hoveredBulletIdx, setHoveredBulletIdx] = useState<number | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const diagramIr = useMemo(() => {
    if (!diagramMermaid) return null;
    try {
      return parseMermaidFlowchart(diagramMermaid, {
        id: slide.media_id || "dia_01",
        title: slide.title || "Схема",
      });
    } catch {
      return null;
    }
  }, [diagramMermaid, slide.media_id, slide.title]);

  const highlightNodeIds = useMemo(() => {
    if (hoveredBulletIdx === null || !diagramIr || !slide.bullets?.[hoveredBulletIdx]) {
      return null;
    }
    return matchBulletToNodeIds(
      slide.bullets[hoveredBulletIdx],
      hoveredBulletIdx,
      diagramIr.nodes,
      slide.bullets.length,
      slide.bullet_node_map,
    );
  }, [hoveredBulletIdx, diagramIr, slide.bullets, slide.bullet_node_map]);

  const highlightedBulletIdx = useMemo(() => {
    if (!hoveredNodeId || !diagramIr || !slide.bullets) return null;
    return matchNodeToBulletIndex(hoveredNodeId, diagramIr.nodes, slide.bullets, slide.bullet_node_map);
  }, [hoveredNodeId, diagramIr, slide.bullets, slide.bullet_node_map]);

  const handleDiagramZoom = useCallback(() => {
    if (!onDiagramZoom || !diagramMermaid) return;
    const did = String(slide.media_id || "dia_01");
    onDiagramZoom({
      id: did,
      title: slide.title || slide.caption || "Схема процесса",
      mermaid: diagramMermaid,
    });
  }, [onDiagramZoom, diagramMermaid, slide.media_id, slide.title, slide.caption]);

  if (layout === "title") {
    if (darkBleed && img) {
      return (
        <div className="deck-cv-inner deck-cv-title deck-cv-title--bleed">
          {img ? (
            <div className="deck-cv-bleed" aria-hidden>
              <img src={img} alt="" />
              <div className="deck-cv-bleed-veil" />
            </div>
          ) : null}
          {editing ? (
            <button
              type="button"
              className="deck-cv-bleed-edit-btn"
              onClick={() => onMediaClick?.(mid || "usr_01", "photo")}
              title="Изменить фото обложки"
            >
              📷 Изменить фото
            </button>
          ) : null}
          <div className="deck-cv-title-main deck-cv-title-main--bleed">
            <div className="deck-cv-brand">{brand}</div>
            {slide.kicker ? (
              <Editable
                className="deck-cv-kicker"
                value={slide.kicker}
                editing={editing}
                onCommit={(v) => onField({ kicker: v })}
              />
            ) : null}
            <Editable
              className={`deck-cv-h1 ${lenClass(slide.title || "")}`}
              value={slide.title || ""}
              editing={editing}
              multiline
              label="Заголовок"
              onCommit={(v) => onField({ title: v })}
            />
            {slide.takeaway ? (
              <Editable
                className="deck-cv-takeaway"
                value={slide.takeaway}
                editing={editing}
                multiline
                label="Вывод"
                onCommit={(v) => onField({ takeaway: v })}
              />
            ) : null}
            {slide.subtitle ? (
              <Editable
                className="deck-cv-sub"
                value={slide.subtitle}
                editing={editing}
                label="Подзаголовок"
                onCommit={(v) => onField({ subtitle: v })}
              />
            ) : null}
          </div>
        </div>
      );
    }
    if (splitTitle) {
      return (
        <div className="deck-cv-inner deck-cv-title deck-cv-title--split">
          <div className="deck-cv-title-main">
            <div className="deck-cv-brand">{brand}</div>
            {slide.kicker ? (
              <Editable
                className="deck-cv-kicker"
                value={slide.kicker}
                editing={editing}
                onCommit={(v) => onField({ kicker: v })}
              />
            ) : null}
            <Editable
              className={`deck-cv-h1 ${lenClass(slide.title || "")}`}
              value={slide.title || ""}
              editing={editing}
              multiline
              label="Заголовок"
              onCommit={(v) => onField({ title: v })}
            />
            {slide.subtitle ? (
              <Editable
                className="deck-cv-sub"
                value={slide.subtitle}
                editing={editing}
                label="Подзаголовок"
                onCommit={(v) => onField({ subtitle: v })}
              />
            ) : null}
            {(slide.bullets || []).length ? (
              <div className="deck-cv-pills">
                {(slide.bullets || []).slice(0, 4).map((b, i) => (
                  <span key={i} className="deck-cv-pill">{b}</span>
                ))}
              </div>
            ) : null}
          </div>
          <aside className="deck-cv-title-panel">
            {(() => {
              const metrics = parseHeroMetrics(slide.takeaway || "");
              if (metrics.length >= 2 && !editing) {
                return (
                  <div className="deck-cv-hero-metrics">
                    {metrics.map((m, i) => (
                      <div className="deck-cv-hero-metric" key={i}>
                        <span className="deck-cv-hero-idx">{String(i + 1).padStart(2, "0")}</span>
                        <div className="deck-cv-hero-val">{m.value}</div>
                        {m.label ? (
                          <div className="deck-cv-hero-lab">{m.label}</div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                );
              }
              return slide.takeaway ? (
                <Editable
                  className="deck-cv-takeaway"
                  value={slide.takeaway}
                  editing={editing}
                  multiline
                  label="Вывод"
                  onCommit={(v) => onField({ takeaway: v })}
                />
              ) : null;
            })()}
          </aside>
        </div>
      );
    }
    if (!splitTitle) {
      return (
        <div className="deck-cv-inner deck-cv-title deck-cv-title--field">
          <div className="deck-cv-title-copy">
            <div className="deck-cv-brand">{brand}</div>
            {slide.kicker ? (
              <Editable
                className="deck-cv-kicker"
                value={slide.kicker}
                editing={editing}
                onCommit={(v) => onField({ kicker: v })}
              />
            ) : null}
            <Editable
              className={`deck-cv-h1 ${lenClass(slide.title || "")}`}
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
            {slide.subtitle ? (
              <Editable
                className="deck-cv-sub"
                value={slide.subtitle}
                editing={editing}
                onCommit={(v) => onField({ subtitle: v })}
              />
            ) : null}
          </div>
          <div className="deck-cv-title-rail" aria-hidden />
        </div>
      );
    }
    return (
      <div className="deck-cv-inner deck-cv-title">
        <div className="deck-cv-brand">{brand}</div>
        {slide.kicker ? (
          <Editable
            className="deck-cv-kicker"
            value={slide.kicker}
            editing={editing}
            onCommit={(v) => onField({ kicker: v })}
          />
        ) : null}
        <Editable
          className={`deck-cv-h1 ${lenClass(slide.title || "")}`}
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
        {slide.subtitle ? (
          <Editable
            className="deck-cv-sub"
            value={slide.subtitle}
            editing={editing}
            onCommit={(v) => onField({ subtitle: v })}
          />
        ) : null}
      </div>
    );
  }

  if (layout === "section") {
    return (
      <div className="deck-cv-inner deck-cv-section">
        <div className="deck-cv-brand">{brand}</div>
        <div className="deck-cv-section-main">
          <Editable
            className={`deck-cv-h1 ${lenClass(slide.title || "")}`}
            value={slide.title || ""}
            editing={editing}
            multiline
            onCommit={(v) => onField({ title: v })}
          />
        </div>
        <aside className="deck-cv-section-panel is-sentence">
          {slide.subtitle ? (
            <Editable
              className="deck-cv-section-line"
              value={slide.subtitle}
              editing={editing}
              multiline
              onCommit={(v) => onField({ subtitle: v })}
            />
          ) : null}
        </aside>
      </div>
    );
  }

  if (layout === "quote") {
    return (
      <div className="deck-cv-inner">
        <div className="deck-cv-brand">{brand}</div>
        <Head slide={slide} editing={editing} onField={onField} />
        <blockquote className="deck-cv-quote">
          <Editable
            className="deck-cv-quote-text"
            value={slide.definition || ""}
            editing={editing}
            multiline
            label="Цитата"
            onCommit={(v) => onField({ definition: v })}
          />
          {editing || slide.term ? (
            <Editable
              className="deck-cv-quote-who"
              value={slide.term || ""}
              editing={editing}
              label="Источник"
              onCommit={(v) => onField({ term: v })}
            />
          ) : null}
          {editing || slide.body ? (
            <Editable
              className="deck-cv-quote-note"
              value={slide.body || ""}
              editing={editing}
              multiline
              label="Пояснение"
              onCommit={(v) => onField({ body: v })}
            />
          ) : null}
        </blockquote>
      </div>
    );
  }

  if (layout === "callout") {
    return (
      <div className="deck-cv-inner deck-cv-title deck-cv-title--field">
        <div className="deck-cv-title-copy">
        <div className="deck-cv-brand">{brand}</div>
          <Editable
            className="deck-cv-callout-term"
            value={slide.term || ""}
            editing={editing}
            onCommit={(v) => onField({ term: v })}
          />
          <Editable
            className="deck-cv-callout-def"
            value={slide.definition || ""}
            editing={editing}
            multiline
            onCommit={(v) => onField({ definition: v })}
          />
          {slide.body ? (
            <Editable
              className="deck-cv-body"
              value={slide.body}
              editing={editing}
              multiline
              onCommit={(v) => onField({ body: v })}
            />
          ) : null}
        </div>
        <div className="deck-cv-title-rail" aria-hidden />
      </div>
    );
  }

  if (layout === "table_hero") {
    const rawRows = slide.rows || [];
    const rows = editing ? ensureTableRows(rawRows.length > 0 ? rawRows : undefined) : rawRows;
    return (
      <div className="deck-cv-inner">
        <div className="deck-cv-brand">{brand}</div>
        <Head slide={slide} editing={editing} onField={onField} compact />
        <div className="deck-cv-table-wrapper">
          <table className="deck-cv-table">
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => {
                    const Tag = ri === 0 ? "th" : "td";
                    return (
                      <TableCell
                        key={ci}
                        tag={Tag}
                        value={cell}
                        rowIndex={ri}
                        colIndex={ci}
                        editing={editing}
                        onCommit={(nextVal) => {
                          const next = updateTableCell(rows, ri, ci, nextVal);
                          onField({ rows: next });
                        }}
                      />
                    );
                  })}
                  {editing ? (
                    <td className="deck-cv-table-op-cell">
                      {ri > 0 && rows.length > 2 ? (
                        <button
                          type="button"
                          className="deck-cv-inline-del"
                          title="Удалить строку"
                          onClick={(e) => {
                            e.stopPropagation();
                            const next = deleteTableRow(rows, ri);
                            onField({ rows: next });
                          }}
                        >
                          ×
                        </button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editing ? (
          <div className="deck-cv-table-actions">
            <button
              type="button"
              className="deck-cv-inline-add"
              disabled={rows.length >= MAX_TABLE_ROWS}
              onClick={(e) => {
                e.stopPropagation();
                if (rows.length >= MAX_TABLE_ROWS) return;
                const next = addTableRow(rows);
                onField({ rows: next });
              }}
            >
              + Строка таблицы
            </button>
            <button
              type="button"
              className="deck-cv-inline-add"
              disabled={ (rows[0]?.length || 0) >= MAX_TABLE_COLS }
              onClick={(e) => {
                e.stopPropagation();
                if ((rows[0]?.length || 0) >= MAX_TABLE_COLS) return;
                const next = addTableCol(rows);
                onField({ rows: next });
              }}
            >
              + Колонка
            </button>
            {rows[0]?.length > 2 ? (
              <button
                type="button"
                className="deck-cv-inline-del-col"
                title="Удалить последнюю колонку"
                onClick={(e) => {
                  e.stopPropagation();
                  const next = deleteTableCol(rows, rows[0].length - 1);
                  onField({ rows: next });
                }}
              >
                − Колонка
              </button>
            ) : null}
          </div>
        ) : null}
        {slide.caption ? (
          <Editable
            className="deck-cv-cap"
            value={slide.caption}
            editing={editing}
            onCommit={(v) => onField({ caption: v })}
          />
        ) : null}
      </div>
    );
  }

  if (layout === "card_row") {
    const cards = slide.cards || [];
    const headSlide =
      slide.subtitle && !slide.takeaway
        ? { ...slide, takeaway: slide.subtitle }
        : slide;
    return (
      <div className="deck-cv-inner">
        <div className="deck-cv-brand">{brand}</div>
        <Head slide={headSlide} editing={editing} onField={onField} />
        <div
          className="deck-cv-narr-grid"
          style={{ ["--narr-cols" as string]: Math.max(1, Math.min(3, cards.length || 1)) }}
        >
          {cards.map((c, i) => {
            const pastel =
              panels.length > 0 ? panels[i % panels.length] : undefined;
            return (
              <article
                className="deck-cv-narr-card"
                key={i}
                style={pastel ? { background: pastel } : undefined}
              >
                {c.kicker ? (
                  <Editable
                    className="deck-cv-narr-kicker"
                    value={c.kicker}
                    editing={editing}
                    onCommit={(v) => {
                      const next = cards.map((x) => ({ ...x }));
                      next[i] = { ...next[i], kicker: v };
                      onField({ cards: next });
                    }}
                  />
                ) : null}
                <Editable
                  className="deck-cv-narr-title"
                  value={c.title || ""}
                  editing={editing}
                  onCommit={(v) => {
                    const next = cards.map((x) => ({ ...x }));
                    next[i] = { ...next[i], title: v };
                    onField({ cards: next });
                  }}
                />
                {c.body ? (
                  <Editable
                    className="deck-cv-narr-body"
                    value={c.body}
                    editing={editing}
                    multiline
                    onCommit={(v) => {
                      const next = cards.map((x) => ({ ...x }));
                      next[i] = { ...next[i], body: v };
                      onField({ cards: next });
                    }}
                  />
                ) : null}
              </article>
            );
          })}
        </div>
        {slide.caption ? (
          <Editable
            className="deck-cv-narr-gate"
            value={slide.caption}
            editing={editing}
            onCommit={(v) => onField({ caption: v })}
          />
        ) : null}
      </div>
    );
  }

  if (layout === "kpi_row" || layout === "scorecard") {
    const kpis = slide.kpis || [];
    return (
      <div className="deck-cv-inner">
        <div className="deck-cv-brand">{brand}</div>
        <Head slide={slide} editing={editing} onField={onField} />
        <div
          className={`deck-cv-kpi-grid${layout === "scorecard" ? " is-score" : ""}`}
          style={{ ["--kpi-cols" as string]: Math.max(1, Math.min(4, kpis.length)) }}
        >
          {kpis.map((k, i) => {
            const pastel =
              panels.length > 0 ? panels[i % panels.length] : undefined;
            return (
            <div
              className={`deck-cv-kpi${pastel ? " is-pastel" : ""}`}
              key={i}
              style={
                pastel
                  ? { background: pastel, borderColor: "transparent" }
                  : undefined
              }
            >
              <Editable
                className="deck-cv-kpi-val"
                value={k.value || ""}
                editing={editing}
                onCommit={(v) => {
                  const next = kpis.map((x) => ({ ...x }));
                  next[i] = { ...next[i], value: v };
                  onField({ kpis: next });
                }}
              />
              <Editable
                className="deck-cv-kpi-lab"
                value={k.label || ""}
                editing={editing}
                onCommit={(v) => {
                  const next = kpis.map((x) => ({ ...x }));
                  next[i] = { ...next[i], label: v };
                  onField({ kpis: next });
                }}
              />
              {k.hint ? (
                <Editable
                  className="deck-cv-kpi-hint"
                  value={k.hint}
                  editing={editing}
                  multiline
                  onCommit={(v) => {
                    const next = kpis.map((x) => ({ ...x }));
                    next[i] = { ...next[i], hint: v };
                    onField({ kpis: next });
                  }}
                />
              ) : null}
              {k.delta ? (
                <div className="deck-cv-kpi-foot">
                  <Editable
                    className="deck-cv-kpi-delta"
                    value={k.delta}
                    editing={editing}
                    onCommit={(v) => {
                      const next = kpis.map((x) => ({ ...x }));
                      next[i] = { ...next[i], delta: v };
                      onField({ kpis: next });
                    }}
                  />
                </div>
              ) : null}
            </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (layout === "stat_hero") {
    const kpis = slide.kpis || [];
    const kpi = kpis[0];
    const setKpi = (patch: Partial<DeckKpi>) => {
      if (!kpis.length) return;
      onField({
        kpis: kpis.map((item, i) => (i === 0 ? { ...item, ...patch } : { ...item })),
      });
    };
    return (
      <div className="deck-cv-inner deck-cv-stat deck-cv-stat--field">
        <div className="deck-cv-stat-fig">
          <div className="deck-cv-brand">{brand}</div>
          {slide.kicker ? (
            <Editable
              className="deck-cv-kicker"
              value={slide.kicker}
              editing={editing}
              onCommit={(v) => onField({ kicker: v })}
            />
          ) : null}
          {slide.title ? (
            <Editable
              className="deck-cv-h2"
              value={slide.title}
              editing={editing}
              multiline
              onCommit={(v) => onField({ title: v })}
            />
          ) : null}
          <Editable
            className="deck-cv-stat-val"
            value={kpi?.value || ""}
            editing={editing}
            label="Число"
            onCommit={(v) => setKpi({ value: v })}
          />
          <Editable
            className="deck-cv-stat-lab"
            value={kpi?.label || ""}
            editing={editing}
            label="Подпись числа"
            onCommit={(v) => setKpi({ label: v })}
          />
          {editing || kpi?.delta ? (
            <Editable
              className="deck-cv-stat-delta"
              value={kpi?.delta || ""}
              editing={editing}
              label="Дельта"
              onCommit={(v) => setKpi({ delta: v })}
            />
          ) : null}
          {editing || kpi?.hint ? (
            <Editable
              className="deck-cv-stat-hint"
              value={kpi?.hint || ""}
              editing={editing}
              multiline
              label="Пояснение"
              onCommit={(v) => setKpi({ hint: v })}
            />
          ) : null}
        </div>
        <div className="deck-cv-stat-notes">
          <Bullets slide={slide} editing={editing} onField={onField} bands />
        </div>
      </div>
    );
  }

  if (layout === "timeline") {
    const cards = slide.cards || [];
    return (
      <div className="deck-cv-inner">
        <div className="deck-cv-brand">{brand}</div>
        <Head slide={slide} editing={editing} onField={onField} />
        <ol className="deck-cv-timeline">
          {cards.map((c, i) => (
            <li key={i}>
              <span className="deck-cv-time-num">{String(i + 1).padStart(2, "0")}</span>
              <span className="deck-cv-time">{c.kicker || ""}</span>
              <Editable
                className="deck-cv-time-title"
                value={c.title || ""}
                editing={editing}
                onCommit={(v) => {
                  const next = cards.map((x) => ({ ...x }));
                  next[i] = { ...next[i], title: v };
                  onField({ cards: next });
                }}
              />
              {c.body ? (
                <Editable
                  className="deck-cv-time-body"
                  value={c.body}
                  editing={editing}
                  multiline
                  onCommit={(v) => {
                    const next = cards.map((x) => ({ ...x }));
                    next[i] = { ...next[i], body: v };
                    onField({ cards: next });
                  }}
                />
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (layout === "compare") {
    const cards = (slide.cards || []).slice(0, 2);
    return (
      <div className="deck-cv-inner deck-cv-compare-stage">
        <div className="deck-cv-brand">{brand}</div>
        <Head slide={slide} editing={editing} onField={onField} />
        <div className="deck-cv-compare deck-cv-compare--fields">
          {cards.map((c, i) => (
            <article key={i} className={i === 0 ? "is-a" : "is-b"}>
              {editing || c.kicker ? (
                <Editable
                  className="deck-cv-compare-k"
                  value={c.kicker || ""}
                  editing={editing}
                  label="Кикер колонки"
                  onCommit={(v) => {
                    const next = cards.map((x) => ({ ...x }));
                    next[i] = { ...next[i], kicker: v };
                    onField({ cards: next });
                  }}
                />
              ) : null}
              <Editable
                className="deck-cv-compare-t"
                value={c.title || ""}
                editing={editing}
                label="Заголовок колонки"
                onCommit={(v) => {
                  const next = cards.map((x) => ({ ...x }));
                  next[i] = { ...next[i], title: v };
                  onField({ cards: next });
                }}
              />
              {editing || c.body ? (
                <Editable
                  className="deck-cv-compare-b"
                  value={c.body || ""}
                  editing={editing}
                  multiline
                  label="Текст колонки"
                  onCommit={(v) => {
                    const next = cards.map((x) => ({ ...x }));
                    next[i] = { ...next[i], body: v };
                    onField({ cards: next });
                  }}
                />
              ) : null}
              <p className="deck-cv-compare-i">{String(i + 1).padStart(2, "0")}</p>
            </article>
          ))}
        </div>
      </div>
    );
  }

  if (layout === "chart_hero" || (layout === "media_hero" && String(slide.media_id || "").startsWith("dia_"))) {
    const line = slide.caption || slide.takeaway || "";
    const isDiagram = layout !== "chart_hero";
    const legend = diagramLegendStrokes(diagramPalette);
    const mermaidSrc = (diagramMermaid || "").trim();
    const isFlowchart = !mermaidSrc || /^(?:flowchart|graph)\b/i.test(mermaidSrc);
    const roleMeta: { key: keyof typeof legend; label: string }[] = [
      { key: "start", label: "Старт" },
      { key: "decision", label: "Решение" },
      { key: "ok", label: "Успех" },
      { key: "warn", label: "Риск" },
    ];
    const usedRoles = isFlowchart
      ? roleMeta.filter((r) =>
          mermaidSrc
            ? new RegExp(`:::${r.key}\\b|classDef\\s+${r.key}\\b`, "i").test(mermaidSrc)
            : true,
        )
      : [];
    return (
      <div className={`deck-cv-inner deck-cv-chart-field${isDiagram ? " is-diagram" : ""}`}>
        <aside className="deck-cv-chart-rail">
          {brand ? <div className="deck-cv-brand">{brand}</div> : null}
          <Head slide={slide} editing={editing} onField={onField} compact />
          {line && line.trim() !== (slide.title || "").trim() ? (
            <div className="deck-cv-chart-line">{line}</div>
          ) : null}
          {isDiagram && usedRoles.length > 0 ? (
            <ul className="deck-cv-dia-legend">
              {usedRoles.map((r) => (
                <li key={r.key}><i style={{ background: legend[r.key] }} />{r.label}</li>
              ))}
            </ul>
          ) : null}
        </aside>
        <MediaSlot
          runId={runId}
          mediaId={mid}
          editing={editing}
          open={Boolean(mid && openMediaId === mid)}
          version={mediaVersion}
          hero
          chartType={mid ? chartTypes?.[mid] : undefined}
          onMediaClick={onMediaClick}
          onDiagramZoom={handleDiagramZoom}
          highlightNodeIds={highlightNodeIds}
          onNodeHover={setHoveredNodeId}
          previewHtml={previewHtml}
          diagramMermaid={diagramMermaid}
        />
      </div>
    );
  }

  if (layout === "media_hero") {
    const line = slide.caption || slide.takeaway || "";
    return (
      <div className="deck-cv-inner deck-cv-chart-field">
        <aside className="deck-cv-chart-rail">
          {brand ? <div className="deck-cv-brand">{brand}</div> : null}
          <Head slide={slide} editing={editing} onField={onField} compact />
          {line && line.trim() !== (slide.title || "").trim() ? (
            <div className="deck-cv-chart-line">{line}</div>
          ) : null}
        </aside>
        <MediaSlot
          runId={runId}
          mediaId={mid}
          editing={editing}
          open={Boolean(mid && openMediaId === mid)}
          version={mediaVersion}
          hero
          chartType={mid ? chartTypes?.[mid] : undefined}
          onMediaClick={onMediaClick}
        />
      </div>
    );
  }

  if (layout === "chart_split" || layout === "media_split") {
    const splitDiagram = layout === "media_split" && String(slide.media_id || "").startsWith("dia_");
    const legend = diagramLegendStrokes(diagramPalette);
    const mermaidSrc = (diagramMermaid || "").trim();
    const isFlowchart = !mermaidSrc || /^(?:flowchart|graph)\b/i.test(mermaidSrc);
    const roleMeta: { key: keyof typeof legend; label: string }[] = [
      { key: "start", label: "Старт" },
      { key: "decision", label: "Решение" },
      { key: "ok", label: "Успех" },
      { key: "warn", label: "Риск" },
    ];
    const usedRoles = isFlowchart
      ? roleMeta.filter((r) =>
          mermaidSrc
            ? new RegExp(`:::${r.key}\\b|classDef\\s+${r.key}\\b`, "i").test(mermaidSrc)
            : true,
        )
      : [];
    return (
      <div className={`deck-cv-inner deck-cv-chart-field${splitDiagram ? " is-diagram" : ""}`}>
        <div className="deck-cv-chart-copy">
          {brand ? <div className="deck-cv-brand">{brand}</div> : null}
          <Head slide={slide} editing={editing} onField={onField} />
          <Bullets
            slide={slide}
            editing={editing}
            onField={onField}
            bands
            interactive={Boolean(splitDiagram && diagramMermaid)}
            hoveredBulletIdx={hoveredBulletIdx}
            onHoverBullet={setHoveredBulletIdx}
            highlightedBulletIdx={highlightedBulletIdx}
          />
          {splitDiagram && usedRoles.length > 0 ? (
            <ul className="deck-cv-dia-legend">
              {usedRoles.map((r) => (
                <li key={r.key}><i style={{ background: legend[r.key] }} />{r.label}</li>
              ))}
            </ul>
          ) : null}
        </div>
        <MediaSlot
          runId={runId}
          mediaId={mid}
          editing={editing}
          open={Boolean(mid && openMediaId === mid)}
          version={mediaVersion}
          hero
          chartType={mid ? chartTypes?.[mid] : undefined}
          onMediaClick={onMediaClick}
          onDiagramZoom={handleDiagramZoom}
          highlightNodeIds={highlightNodeIds}
          onNodeHover={setHoveredNodeId}
          previewHtml={previewHtml}
          diagramMermaid={diagramMermaid}
        />
      </div>
    );
  }

  if (layout === "closing" && darkBleed) {
    return (
      <div className="deck-cv-inner deck-cv-title deck-cv-title--bleed">
        {img ? (
          <div className="deck-cv-bleed" aria-hidden>
            <img src={img} alt="" />
            <div className="deck-cv-bleed-veil" />
          </div>
        ) : null}
        {editing ? (
          <button
            type="button"
            className="deck-cv-bleed-edit-btn"
            onClick={() => onMediaClick?.(mid || "usr_01", "photo")}
            title="Изменить фото слайда"
          >
            📷 Изменить фото
          </button>
        ) : null}
        <div className="deck-cv-title-main deck-cv-title-main--bleed">
          <div className="deck-cv-brand">{brand}</div>
          <Head slide={slide} editing={editing} onField={onField} />
          <Bullets slide={slide} editing={editing} onField={onField} />
        </div>
      </div>
    );
  }

  if (layout === "closing") {
    const number = closingNumber(slide);
    const decision = (slide.bullets || []).map((b) => b.trim()).filter(Boolean).join(" ");
    const hasBullets = (slide.bullets || []).some((b) => b.trim());
    return (
      <div className="deck-cv-inner deck-cv-closing deck-cv-closing--split">
        <div className="deck-cv-close-a">
          <div className="deck-cv-brand">{brand}</div>
          {number ? (
            <>
              <div className="deck-cv-close-num">{number.value}</div>
              {number.label ? (
                <div className="deck-cv-close-lab">{number.label}</div>
              ) : null}
              {slide.title ? (
                <Editable
                  className="deck-cv-h2"
                  value={slide.title}
                  editing={editing}
                  multiline
                  onCommit={(v) => onField({ title: v })}
                />
              ) : null}
            </>
          ) : (
            <Head slide={slide} editing={editing} onField={onField} />
          )}
        </div>
        <div className="deck-cv-close-b">
          {hasBullets ? (
            <Bullets slide={slide} editing={editing} onField={onField} bands />
          ) : (
            <div className="deck-cv-close-decision">{decision || slide.title || ""}</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="deck-cv-inner">
      <div className="deck-cv-brand">{brand}</div>
      <Head slide={slide} editing={editing} onField={onField} />
      <Bullets
        slide={slide}
        editing={editing}
        onField={onField}
        bands={layout === "bullets"}
      />
    </div>
  );
}
