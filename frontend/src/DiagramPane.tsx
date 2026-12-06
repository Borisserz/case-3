/** Diagram body: Mermaid frame + visual editor + legend + download. */

import { lazy, Suspense, useCallback, useMemo, useRef, useState } from "react";
import {
  DiagramFullscreen,
  type DiagramInfo,
} from "./DiagramFullscreen";
import { DiagramZoomView } from "./DiagramZoomView";
import { diagramTypeLabel } from "./diagramLabels";
import { nodeIdsForRole, parseDiagramLegend } from "./diagramLegend";
import {
  downloadDiagramPng,
  downloadDiagramSvg,
  slugDiagramFilename,
} from "./downloadDiagramPng";

const DiagramVisualEditor = lazy(() =>
  import("./DiagramVisualEditor").then((m) => ({
    default: m.DiagramVisualEditor,
  })),
);

function apiErrorText(
  data: { detail?: unknown; error?: unknown },
  fallback: string,
): string {
  if (typeof data.detail === "string" && data.detail.trim()) return data.detail;
  if (typeof data.error === "string" && data.error.trim()) return data.error;
  return fallback || "Не удалось обновить схему";
}

async function readApiJson(res: Response): Promise<{
  detail?: unknown;
  error?: unknown;
  diagrams?: unknown;
  diagram?: unknown;
  undo?: unknown;
}> {
  const text = await res.text();
  if (!text.trim()) return {};
  try {
    const data = JSON.parse(text) as unknown;
    return data && typeof data === "object"
      ? (data as {
          detail?: unknown;
          error?: unknown;
          diagrams?: unknown;
          diagram?: unknown;
          undo?: unknown;
        })
      : {};
  } catch {
    throw new Error("Не удалось обновить схему");
  }
}

export type DiagramUpdateMeta = {
  undo?: { kind?: string; target?: string } | null;
  toast?: string;
};

type Props = {
  diagram?: DiagramInfo | null;
  siblings?: DiagramInfo[];
  onSelectSibling?: (id: string) => void;
  runId?: string | null;
  onDiagramsUpdated?: (
    diagrams: DiagramInfo[],
    meta?: DiagramUpdateMeta,
  ) => void;
  /** Empty-run CTA: regenerate without a current diagram. */
  emptyMode?: boolean;
};

export function DiagramPane({
  diagram = null,
  siblings,
  onSelectSibling,
  runId,
  onDiagramsUpdated,
  emptyMode = false,
}: Props) {
  const paneSvgRef = useRef<SVGSVGElement | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<string | null>(null);
  const mermaidSrc = diagram?.mermaid || "";

  const legend = useMemo(
    () => parseDiagramLegend(mermaidSrc),
    [mermaidSrc],
  );
  const typeRu = diagramTypeLabel(diagram?.type);

  const highlightNodeIds = useMemo(() => {
    if (!activeRole) return null;
    return nodeIdsForRole(mermaidSrc, activeRole);
  }, [activeRole, mermaidSrc]);

  const onPaneSvg = useCallback((el: SVGSVGElement | null) => {
    paneSvgRef.current = el;
  }, []);

  const doDownloadPng = useCallback(
    async (el: SVGSVGElement | null) => {
      if (!el || !diagram) {
        setErr("Схема ещё не готова");
        return;
      }
      setBusy(true);
      setErr(null);
      try {
        await downloadDiagramPng(
          el,
          slugDiagramFilename(diagram.title, diagram.id, "png"),
        );
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [diagram],
  );

  const doDownloadSvg = useCallback(
    async (el: SVGSVGElement | null) => {
      if (!diagram) {
        setErr("Схема ещё не готова");
        return;
      }
      setBusy(true);
      setErr(null);
      try {
        if (el) {
          await downloadDiagramSvg(
            el,
            slugDiagramFilename(diagram.title, diagram.id, "svg"),
          );
          return;
        }
        if (!runId) {
          setErr("Схема ещё не готова");
          return;
        }
        const a = document.createElement("a");
        a.href = `/api/runs/${encodeURIComponent(runId)}/diagrams/${encodeURIComponent(diagram.id)}/svg`;
        a.download = slugDiagramFilename(diagram.title, diagram.id, "svg");
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [diagram, runId],
  );

  const doRegenerate = useCallback(async () => {
    if (!runId) {
      setErr("Сначала откройте сохранённый материал");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const body: {
        preferred_type?: string;
        diagram_id?: string;
      } = {};
      const openType = (diagram?.type || "").trim();
      if (openType) body.preferred_type = openType;
      if (diagram?.id) body.diagram_id = diagram.id;
      else if (siblings?.[0]?.type) {
        body.preferred_type = siblings[0].type;
        if (siblings[0].id) body.diagram_id = siblings[0].id;
      }
      const res = await fetch(
        `/api/runs/${encodeURIComponent(runId)}/diagrams/regenerate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(apiErrorText(data, res.statusText));
      const next = Array.isArray(data.diagrams) ? data.diagrams : [];
      if (!next.length) {
        throw new Error("Модель не вернула схему — попробуйте ещё раз");
      }
      onDiagramsUpdated?.(next as DiagramInfo[], {
        undo: data.undo ?? null,
        toast: "Новый вариант схемы",
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [diagram, onDiagramsUpdated, runId, siblings]);

  const saveDiagram = useCallback(
    async (mermaid: string, title: string) => {
      if (!runId || !diagram) return;
      setBusy(true);
      setErr(null);
      try {
        const res = await fetch(
          `/api/runs/${encodeURIComponent(runId)}/diagrams/${encodeURIComponent(diagram.id)}/edit`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mermaid, title }),
          },
        );
        const data = await readApiJson(res);
        if (!res.ok) throw new Error(apiErrorText(data, res.statusText));
        const saved =
          data.diagram && typeof data.diagram === "object"
            ? (data.diagram as DiagramInfo)
            : null;
        if (saved?.id) {
          const list = Array.isArray(data.diagrams)
            ? (data.diagrams as DiagramInfo[])
            : siblings
              ? siblings.map((d) => (d.id === saved.id ? { ...d, ...saved } : d))
              : [saved];
          onDiagramsUpdated?.(list, {
            undo: data.undo ?? null,
            toast: "Схема сохранена",
          });
        } else if (Array.isArray(data.diagrams)) {
          onDiagramsUpdated?.(data.diagrams as DiagramInfo[], {
            undo: data.undo ?? null,
            toast: "Схема сохранена",
          });
        }
        setEditorOpen(false);
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [diagram, onDiagramsUpdated, runId, siblings],
  );

  if (emptyMode || !diagram) {
    return (
      <div className="diagram-pane is-premium is-empty">
        <header className="diagram-pane-hero">
          <div className="diagram-pane-hero-text">
            <p className="diagram-pane-eyebrow">Схема</p>
            <h3 className="diagram-pane-title">Схемы пока нет</h3>
          </div>
          <div className="diagram-pane-actions">
            <button
              type="button"
              className="btn primary"
              disabled={busy || !runId}
              onClick={() => void doRegenerate()}
            >
              {busy ? "…" : "Собрать схему"}
            </button>
          </div>
        </header>
        {err ? (
          <p className="diagram-pane-err" role="alert">
            {err}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="diagram-pane is-premium">
      {siblings && siblings.length > 1 && onSelectSibling ? (
        <div className="diagram-pane-siblings" role="tablist" aria-label="Схемы">
          {siblings.map((d) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={d.id === diagram.id}
              className={`diagram-pane-sib${d.id === diagram.id ? " is-active" : ""}`}
              onClick={() => {
                setActiveRole(null);
                onSelectSibling(d.id);
              }}
            >
              {d.title || d.id}
            </button>
          ))}
        </div>
      ) : null}

      <header className="diagram-pane-hero">
        <div className="diagram-pane-hero-text">
          <p className="diagram-pane-eyebrow">
            <span className="diagram-pane-type">{typeRu}</span>
          </p>
          <h3 className="diagram-pane-title">{diagram.title}</h3>
        </div>
        <div className="diagram-pane-actions">
          <button
            type="button"
            className="btn ghost"
            disabled={busy || !runId}
            title="Редактировать блоки схемы"
            onClick={() => {
              setErr(null);
              setEditorOpen(true);
            }}
          >
            Изменить
          </button>
          <button
            type="button"
            className="btn ghost"
            disabled={busy || !runId}
            title="Сгенерировать новый вариант схемы"
            onClick={() => void doRegenerate()}
          >
            {busy ? "…" : "Ещё вариант"}
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => setFullscreen(true)}
          >
            На весь экран
          </button>
          <button
            type="button"
            className="btn ghost"
            disabled={busy}
            onClick={() => void doDownloadSvg(paneSvgRef.current)}
          >
            {busy ? "…" : "Скачать SVG"}
          </button>
          <button
            type="button"
            className="btn primary diagram-pane-png"
            disabled={busy}
            onClick={() => void doDownloadPng(paneSvgRef.current)}
          >
            {busy ? "…" : "Скачать PNG"}
          </button>
        </div>
      </header>

      {err ? (
        <p className="diagram-pane-err" role="alert">
          {err}
        </p>
      ) : null}

      <div
        className="diagram-pane-canvas"
        onDoubleClick={() => {
          if (!busy && runId) {
            setErr(null);
            setEditorOpen(true);
          }
        }}
        title="Двойной клик — изменить"
      >
        <DiagramZoomView
          source={mermaidSrc}
          onSvgReady={onPaneSvg}
          className="is-premium is-centered"
          fitViewport
          highlightNodeIds={highlightNodeIds}
        />
      </div>

      {legend.length > 0 ? (
        <ul className="diagram-legend is-interactive" aria-label="Легенда ролей">
          {legend.map((item) => {
            const on = activeRole === item.role;
            return (
              <li key={item.role}>
                <button
                  type="button"
                  className={`diagram-legend-item${on ? " is-active" : ""}`}
                  aria-pressed={on}
                  title={
                    on
                      ? "Снять подсветку"
                      : `Подсветить: ${item.label}`
                  }
                  onClick={() =>
                    setActiveRole((r) => (r === item.role ? null : item.role))
                  }
                >
                  <span
                    className="diagram-legend-swatch"
                    style={{ background: item.fill }}
                    aria-hidden
                  />
                  <span className="diagram-legend-label">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {fullscreen ? (
        <DiagramFullscreen
          diagram={diagram}
          onClose={() => setFullscreen(false)}
        />
      ) : null}

      {editorOpen ? (
        <Suspense fallback={null}>
          <DiagramVisualEditor
            open
            diagramId={diagram.id}
            title={diagram.title}
            mermaid={diagram.mermaid}
            diagramType={diagram.type}
            busy={busy}
            error={err}
            onCancel={() => setEditorOpen(false)}
            onSave={(mermaid, title) => void saveDiagram(mermaid, title)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
