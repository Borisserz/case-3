/** Zoom / pan wrapper around Mermaid SVG for Liber Schema tab. */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  FIT_MAX,
  FIT_MIN,
  computeFitScale,
  paintDiagramScale,
  shouldRefitOnFrameResize,
  tightenSvgViewBox,
} from "./diagramFit";
import { MermaidView } from "./MermaidView";

const STEP = 0.15;

type Props = {
  source: string;
  onSvgReady?: (svg: SVGSVGElement | null) => void;
  className?: string;
  /** Scale up to fill the viewport (capped), without overflowing. */
  fitViewport?: boolean;
  highlightNodeIds?: Set<string> | null;
  onNodeDblClick?: (nodeId: string) => void;
};

function centerScroll(viewport: HTMLElement) {
  const maxX = viewport.scrollWidth - viewport.clientWidth;
  const maxY = viewport.scrollHeight - viewport.clientHeight;
  if (maxX > 1) viewport.scrollLeft = maxX / 2;
  if (maxY > 1) viewport.scrollTop = maxY / 2;
}

export function DiagramZoomView({
  source,
  onSvgReady,
  className,
  fitViewport = false,
  highlightNodeIds = null,
  onNodeDblClick,
}: Props) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const natRef = useRef({ w: 0, h: 0 });
  /** True after +/- or pinch; blocks ResizeObserver from snapping back to fit. */
  const userZoomRef = useRef(false);
  const dragRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
  } | null>(null);
  const onReadyRef = useRef(onSvgReady);
  onReadyRef.current = onSvgReady;

  const applyFit = useCallback(() => {
    const svg = svgRef.current;
    const vp = viewportRef.current;
    userZoomRef.current = false;
    if (!svg || !vp) {
      setScale(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const nat = natRef.current.w > 0 ? natRef.current : tightenSvgViewBox(svg);
    natRef.current = nat;
    const next = computeFitScale(nat.w, nat.h, vp.clientWidth, vp.clientHeight);
    paintDiagramScale(svg, nat.w, nat.h, next);
    setScale(next);
    setPan({ x: 0, y: 0 });
    requestAnimationFrame(() => centerScroll(vp));
  }, []);

  useEffect(() => {
    natRef.current = { w: 0, h: 0 };
    userZoomRef.current = false;
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, [source]);

  const zoomBy = useCallback((delta: number) => {
    userZoomRef.current = true;
    setScale((s) => {
      const next = Math.min(FIT_MAX, Math.max(FIT_MIN, s + delta));
      return Math.round(next * 100) / 100;
    });
  }, []);

  const onWheel = useCallback(
    (e: ReactWheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomBy(e.deltaY > 0 ? -STEP : STEP);
      }
    },
    [zoomBy],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      // Pan whenever zoomed away from 100% (incl. fit < 1 for large graphs).
      if (e.button !== 0 || Math.abs(scale - 1) < 0.02) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    },
    [pan.x, pan.y, scale],
  );

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    setPan({
      x: d.panX + (e.clientX - d.x),
      y: d.panY + (e.clientY - d.y),
    });
  }, []);

  const onPointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    }
    dragRef.current = null;
  }, []);

  const handleSvgReady = useCallback(
    (el: SVGSVGElement | null) => {
      svgRef.current = el;
      if (el) {
        const nat = tightenSvgViewBox(el);
        natRef.current = nat;
        if (fitViewport) applyFit();
        else paintDiagramScale(el, nat.w, nat.h, 1);
      } else {
        natRef.current = { w: 0, h: 0 };
      }
      onReadyRef.current?.(el);
      if (el && fitViewport) {
        // Viewport height can still be 0 on the first pass.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => applyFit());
        });
      }
    },
    [applyFit, fitViewport],
  );

  useEffect(() => {
    if (!fitViewport) return;
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === "undefined") return;
    let t: number | null = null;
    const ro = new ResizeObserver(() => {
      if (t != null) window.clearTimeout(t);
      t = window.setTimeout(() => {
        // Zooming grows the SVG → scrollbar gutter can shrink clientWidth and
        // re-fire RO. Do not applyFit after manual zoom or % jitters at ~100%.
        if (
          !shouldRefitOnFrameResize(userZoomRef.current) ||
          !svgRef.current ||
          vp.clientHeight < 32
        ) {
          return;
        }
        applyFit();
      }, 80);
    });
    ro.observe(vp);
    return () => {
      ro.disconnect();
      if (t != null) window.clearTimeout(t);
    };
  }, [applyFit, fitViewport]);

  useEffect(() => {
    const svg = svgRef.current;
    const nat = natRef.current;
    if (!svg || nat.w <= 0) return;
    paintDiagramScale(svg, nat.w, nat.h, scale);
    const vp = viewportRef.current;
    if (!vp || dragRef.current) return;
    const id = requestAnimationFrame(() => centerScroll(vp));
    return () => cancelAnimationFrame(id);
  }, [scale]);

  return (
    <div className={`diagram-zoom${className ? ` ${className}` : ""}`}>
      <div className="diagram-zoom-bar" role="toolbar" aria-label="Масштаб схемы">
        <button
          type="button"
          className="diagram-zoom-btn"
          aria-label="Уменьшить"
          onClick={() => zoomBy(-STEP)}
          disabled={scale <= FIT_MIN}
        >
          −
        </button>
        <button
          type="button"
          className="diagram-zoom-btn"
          aria-label="Вписать"
          onClick={applyFit}
        >
          {Math.round(scale * 100)}%
        </button>
        <button
          type="button"
          className="diagram-zoom-btn"
          aria-label="Увеличить"
          onClick={() => zoomBy(STEP)}
          disabled={scale >= FIT_MAX}
        >
          +
        </button>
      </div>
      <div
        ref={viewportRef}
        className={`diagram-zoom-viewport${Math.abs(scale - 1) >= 0.02 ? " is-pannable" : ""}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className="diagram-zoom-stage"
          style={{
            transform:
              pan.x !== 0 || pan.y !== 0
                ? `translate(${pan.x}px, ${pan.y}px)`
                : undefined,
          }}
        >
          <MermaidView
            source={source}
            onSvgReady={handleSvgReady}
            highlightNodeIds={highlightNodeIds}
            onNodeDblClick={onNodeDblClick}
          />
        </div>
      </div>
    </div>
  );
}
