/** Live editable twin of deck IR (Julius-style). */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DeckEditToolbar } from "./DeckEditToolbar";
import {
  cssVars,
  EditFocusCtx,
  mediaUrl,
  type DeckMediaKind,
} from "./deckCanvasHelpers";
export { mediaUrl, type DeckMediaKind };
import type { DeckIR, DeckSlide } from "./deckTypes";
import type { DiagramInfo } from "../diagram/DiagramFullscreen";
import { parseHeroMetrics } from "./DeckSlideParts";
import { SlideBody } from "./DeckSlideLayouts";

type Props = {
  runId: string;
  deck: DeckIR;
  index: number;
  editing: boolean;
  saving?: boolean;
  /** Cache-bust for figures/ after regenerate. */
  mediaVersion?: number;
  openMediaId?: string | null;
  /** cht_* → chart type; KPI slots are view-only. */
  chartTypes?: Record<string, string>;
  onMediaClick?: (id: string, kind: DeckMediaKind) => void;
  onDiagramZoom?: (diagram: DiagramInfo) => void;
  onDeckChange: (deck: DeckIR) => void;
  onPatch: (slides: Partial<DeckSlide> & { id: string }[]) => Promise<void>;
  /** Live chart HTML while the edit sheet is open. */
  previewHtml?: string | null;
  /** Mermaid source for dia_* so the slide shows the same scheme as the editor. */
  diagramMermaid?: string | null;
  /** Report palette for the four diagram legend dots. */
  diagramPalette?: string;
};


export function DeckCanvas({
  runId,
  deck,
  index,
  editing,
  saving = false,
  mediaVersion = 0,
  openMediaId = null,
  chartTypes,
  onMediaClick,
  onDiagramZoom,
  onDeckChange,
  onPatch,
  previewHtml = null,
  diagramMermaid = null,
  diagramPalette,
}: Props) {
  const slides = deck.slides || [];
  const slide = slides[Math.min(Math.max(0, index), Math.max(0, slides.length - 1))];
  const brand = deck.style?.brand_mark || "";
  const packId = deck.style?.pack_id || "";
  const darkBleed =
    packId === "botanical" ||
    Boolean(
      deck.style &&
        (deck.style as { motif?: { atmosphere?: string; hero_bleed?: boolean } })
          .motif?.atmosphere === "dark" &&
        (deck.style as { motif?: { hero_bleed?: boolean } }).motif?.hero_bleed,
    );
  const splitTitle =
    !darkBleed &&
    (packId === "relay" ||
      packId === "pastel" ||
      packId === "board" ||
      packId === "signal" ||
      packId === "studio" ||
      packId === "atelier" ||
      packId === "ink" ||
      packId === "voltage" ||
      parseHeroMetrics(slide?.takeaway || "").length >= 2 ||
      Boolean(
        deck.style &&
          typeof (deck.style as { motif?: { split?: number } }).motif?.split ===
            "number",
      ));
  const pending = useRef<(Partial<DeckSlide> & { id: string }) | null>(null);
  const timer = useRef<number | null>(null);
  const [focusLabel, setFocusLabel] = useState("Текст");
  const [focusRect, setFocusRect] = useState<DOMRect | null>(null);
  const [toolbarOn, setToolbarOn] = useState(false);

  const flush = useCallback(async () => {
    // Drain edits typed while a save was in flight.
    for (;;) {
      const p = pending.current;
      pending.current = null;
      if (!p) return;
      await onPatch([p]);
    }
  }, [onPatch]);

  const flushRef = useRef(flush);
  flushRef.current = flush;

  const onField = useCallback(
    (patch: Partial<DeckSlide>) => {
      if (!slide) return;
      const nextSlides = slides.map((s) =>
        s.id === slide.id ? { ...s, ...patch } : s,
      );
      onDeckChange({ ...deck, slides: nextSlides });
      pending.current = {
        ...(pending.current?.id === slide.id ? pending.current : { id: slide.id }),
        ...patch,
        id: slide.id,
      };
      if (timer.current) window.clearTimeout(timer.current);
      // Editable/TableCell commit on blur; flush immediately on next microtask so
      // clicking «Готово» or switching slides never drops the committed edit.
      void Promise.resolve().then(() => flushRef.current());
    },
    [deck, onDeckChange, slide, slides],
  );

  const onFocusField = useCallback((el: HTMLElement, label: string) => {
    setFocusLabel(label);
    setFocusRect(el.getBoundingClientRect());
    setToolbarOn(true);
  }, []);

  useEffect(() => {
    if (!editing) {
      setToolbarOn(false);
      return;
    }
    const onScroll = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && el.classList.contains("deck-ed")) {
        setFocusRect(el.getBoundingClientRect());
      }
    };
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget;
      if (next instanceof HTMLElement && next.closest(".deck-edit-toolbar")) return;
      window.setTimeout(() => {
        const a = document.activeElement;
        if (!(a instanceof HTMLElement) || !a.classList.contains("deck-ed")) {
          setToolbarOn(false);
        }
      }, 0);
    };
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [editing]);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
      void flushRef.current();
    },
    [editing, slide?.id],
  );

  const vars = useMemo(
    () => cssVars(deck.style, index),
    [deck.style, index],
  );
  const focusApi = useMemo(() => ({ onFocusField }), [onFocusField]);
  if (!slide) return null;

  return (
    <EditFocusCtx.Provider value={focusApi}>
      <div
        className={`deck-cv${editing ? " is-editing" : ""}`}
        style={vars}
        data-layout={slide.layout}
        data-pack={packId || undefined}
        data-slide-index={index}
      >
        <SlideBody
          runId={runId}
          slide={slide}
          brand={brand}
          editing={editing}
          onField={onField}
          splitTitle={splitTitle}
          darkBleed={darkBleed}
          motifPanels={deck.style?.motif?.panels}
          mediaVersion={mediaVersion}
          openMediaId={openMediaId}
          chartTypes={chartTypes}
          onMediaClick={onMediaClick}
          onDiagramZoom={onDiagramZoom}
          previewHtml={previewHtml}
          diagramMermaid={diagramMermaid}
          diagramPalette={packId || diagramPalette}
        />
        <div className="deck-cv-footer" aria-hidden>
          {brand}
        </div>
      </div>
      <DeckEditToolbar
        visible={editing && toolbarOn}
        anchor={focusRect}
        label={focusLabel}
        saving={saving}
      />
    </EditFocusCtx.Provider>
  );
}
