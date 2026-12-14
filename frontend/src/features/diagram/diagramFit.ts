/** Fit a Mermaid preview so the whole graph sits in the frame, not in a corner. */

export const FIT_MIN = 0.05;
export const FIT_MAX = 3.5;
/** Leave a margin so the graph never touches the frame. */
export const FIT_PAD = 0.84;

export type Box = { x: number; y: number; w: number; h: number };

export function computeFitScale(
  contentW: number,
  contentH: number,
  viewW: number,
  viewH: number,
): number {
  if (viewW < 32 || viewH < 32 || contentW <= 0 || contentH <= 0) return 1;
  const raw = Math.min((viewW * FIT_PAD) / contentW, (viewH * FIT_PAD) / contentH);
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const clamped = Math.min(FIT_MAX, Math.max(FIT_MIN, raw));
  // Floor so rounding never pushes the graph back outside the frame.
  return Math.floor(clamped * 100) / 100;
}

/** Fit a slide diagram into its frame: shrink when needed, never enlarge past 1×. */
export function computeContainScale(
  contentW: number,
  contentH: number,
  viewW: number,
  viewH: number,
): number {
  return Math.min(1, computeFitScale(contentW, contentH, viewW, viewH));
}

/**
 * Schema viewer: after the user hits +/- or pinch-zoom, ResizeObserver must not
 * call applyFit again (scrollbar gutter would fight and jitter around ~100%).
 */
export function shouldRefitOnFrameResize(userAdjustedZoom: boolean): boolean {
  return !userAdjustedZoom;
}

/**
 * Mermaid sometimes parks the drawing in the corner of a much larger viewBox.
 * Return a padded content box when that empty margin is large; otherwise null.
 */
export function tightenBox(view: Box, content: Box, pad = 20): Box | null {
  if (view.w <= 0 || view.h <= 0 || content.w <= 8 || content.h <= 8) return null;
  const slackL = content.x - view.x;
  const slackT = content.y - view.y;
  const slackR = view.x + view.w - (content.x + content.w);
  const slackB = view.y + view.h - (content.y + content.h);
  const slack = Math.max(slackL, slackT, slackR, slackB);
  const wide = slack > view.w * 0.12 || slack > view.h * 0.12;
  if (slack < 28 || !wide) return null;
  return {
    x: content.x - pad,
    y: content.y - pad,
    w: content.w + pad * 2,
    h: content.h + pad * 2,
  };
}

function readViewBox(svg: SVGSVGElement): Box | null {
  const vb = svg.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) {
    return { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
  }
  const raw = svg.getAttribute("viewBox");
  if (!raw) return null;
  const parts = raw.trim().split(/[\s,]+/).map(Number);
  if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
    return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
  }
  return null;
}

function readContentBox(svg: SVGSVGElement): Box | null {
  try {
    const g = svg.querySelector(":scope > g");
    const target = (g as SVGGraphicsElement | null) ?? svg;
    const b = target.getBBox();
    if (b.width > 8 && b.height > 8) {
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    }
  } catch {
    /* not laid out yet */
  }
  return null;
}

/** Crop a corner-stranded viewBox. Returns the box the preview should fit. */
export function tightenSvgViewBox(svg: SVGSVGElement): { w: number; h: number } {
  const view = readViewBox(svg);
  const content = readContentBox(svg);
  const tight = view && content ? tightenBox(view, content) : null;
  const box = tight ?? view;
  if (tight) {
    svg.setAttribute("viewBox", `${tight.x} ${tight.y} ${tight.w} ${tight.h}`);
  }
  if (!box || box.w <= 0 || box.h <= 0) {
    return { w: svg.clientWidth || 0, h: svg.clientHeight || 0 };
  }
  return { w: box.w, h: box.h };
}

/** Layout size follows the zoom, so a scaled graph does not sit in an oversized box. */
export function paintDiagramScale(
  svg: SVGSVGElement,
  natW: number,
  natH: number,
  scale: number,
): void {
  if (!(natW > 0) || !(natH > 0) || !(scale > 0)) return;
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  svg.style.width = `${w}px`;
  svg.style.height = `${h}px`;
  svg.style.maxWidth = "none";
  svg.style.maxHeight = "none";
}
