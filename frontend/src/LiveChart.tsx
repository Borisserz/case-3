/**
 * Live Chart.js component:
 * - Structured `config` renders directly onto a native <canvas> using bundled `chart.js/auto`.
 * - Legacy `html` fragments render inside a strict `sandbox="allow-scripts"` iframe (opaque origin,
 *   no `allow-same-origin`, strict CSP) with bundled `chart.umd.min.js` — never executing scripts
 *   in the parent document.
 */

import { useEffect, useId, useRef, useState } from "react";
import DOMPurify from "dompurify";

type Props = {
  html?: string;
  config?: Record<string, unknown> | null;
  title?: string;
  className?: string;
  showBadge?: boolean;
  compact?: boolean;
};

type ChartStatic = {
  defaults: {
    devicePixelRatio: number;
    animation: boolean | object;
    responsive: boolean;
    maintainAspectRatio: boolean;
    font: { family?: string; size?: number; weight?: string | number };
    color: string;
    plugins: Record<string, unknown>;
    elements: Record<string, unknown>;
    interaction: Record<string, unknown>;
    scale: Record<string, unknown>;
  };
  getChart?: (
    c: HTMLCanvasElement,
  ) => { resize: () => void; update: (m?: string) => void; destroy: () => void } | undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new (ctx: HTMLCanvasElement, cfg: any): { destroy: () => void };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
};

const LIVE_CSS = `
html, body {
  margin: 0;
  padding: 0;
  background: #fff;
  overflow: hidden;
}
.live-chart-mount {
  width: 100%;
  margin: 0 auto;
  padding: 12px 14px 14px;
  box-sizing: border-box;
  font-family: "Segoe UI", "DejaVu Sans", sans-serif;
  color: var(--chart-ink, #0F3D3E);
  --kpi-value: var(--chart-accent, #4F6B14);
  --kpi-label: var(--chart-muted, #6A7160);
  --kpi-ink: var(--chart-ink, #2E4208);
  --chart-ink: #2E4208;
  --chart-accent: #4F6B14;
  --chart-muted: #6A7160;
  background: #fff;
  overflow: visible;
}
.live-chart-mount .liber-live-box {
  position: relative;
  width: 100%;
  max-width: 100%;
  aspect-ratio: 11 / 5.6;
  margin: 0 auto;
  overflow: visible;
}
.live-chart-mount .liber-live-box.is-hbar { aspect-ratio: 11 / 4.2; }
.live-chart-mount .liber-live-box.is-donut { aspect-ratio: 1 / 1; max-width: min(100%, 360px); }
.live-chart-mount .liber-live-box canvas {
  display: block;
  width: 100% !important;
  height: 100% !important;
  max-width: none;
  max-height: none;
}
.live-chart-mount .chart-card { display: flex; flex-direction: column; gap: 14px; width: 100%; }
.live-chart-mount .chart-kpi-header { display: flex; flex-direction: column; gap: 4px; padding: 0 4px 8px; }
.live-chart-mount .chart-kpi-header .eyebrow {
  font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase;
  color: var(--chart-muted, #6A7160);
}
.live-chart-mount .chart-kpi-header .big {
  font-size: 34px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.05;
  color: var(--kpi-value, var(--chart-accent, #5A6E28));
}
.live-chart-mount .chart-kpi-header .context {
  font-size: 14px; font-weight: 500; color: var(--kpi-label, var(--chart-muted, #6A7160));
}
.live-chart-mount .donut-layout {
  display: grid;
  grid-template-columns: minmax(160px, 280px) minmax(140px, 1fr);
  gap: 14px 22px;
  align-items: center;
  width: 100%;
}
.live-chart-mount .donut-viz {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  max-width: 280px;
  margin: 0;
}
.live-chart-mount .donut-viz > canvas {
  display: block;
  position: relative;
  z-index: 0;
  width: 100% !important;
  height: 100% !important;
  max-width: none;
  max-height: none;
}
.live-chart-mount .donut-center {
  position: absolute; inset: 0;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  pointer-events: none; text-align: center; z-index: 1;
}
.live-chart-mount .donut-center .pct {
  font-size: 30px; font-weight: 700; letter-spacing: -0.03em; line-height: 1;
  color: var(--kpi-ink, var(--chart-ink, #2E4208));
}
.live-chart-mount .donut-center .lbl {
  margin-top: 6px; font-size: 12px; font-weight: 600;
  color: var(--kpi-label, var(--chart-muted, #6A7160)); max-width: 120px;
}
.live-chart-mount .valued-legend {
  list-style: none; margin: 0; padding: 2px 0;
  display: flex; flex-direction: column; gap: 12px;
}
.live-chart-mount .valued-legend li,
.live-chart-mount .valued-legend__row {
  display: grid;
  grid-template-columns: 14px minmax(0, 1fr) auto auto;
  gap: 8px 12px; align-items: center;
  font-size: 15px; font-weight: 500; color: var(--chart-ink, #0F3D3E);
}
.live-chart-mount .valued-legend__row:first-child .valued-legend__label,
.live-chart-mount .valued-legend li:first-child .valued-legend__label {
  font-weight: 700; color: var(--chart-ink, #0F3D3E);
}
.live-chart-mount .valued-legend__swatch {
  width: 12px; height: 12px; border-radius: 999px; flex-shrink: 0;
  box-shadow: inset 0 0 0 1px rgba(15, 61, 62, 0.12);
}
.live-chart-mount .valued-legend__label {
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--chart-ink, #0F3D3E); opacity: 0.92;
}
.live-chart-mount .valued-legend__pct {
  font-variant-numeric: tabular-nums; font-weight: 700;
  color: var(--kpi-ink, var(--chart-ink, #2E4208)); min-width: 2.8em; text-align: right;
}
.live-chart-mount .valued-legend__abs {
  font-variant-numeric: tabular-nums; font-weight: 600;
  color: var(--chart-ink, #0F3D3E); opacity: 0.72;
  min-width: 2.6em; text-align: right;
}
.live-chart-mount .kpi {
  display: flex; flex-direction: column; justify-content: center;
  min-height: 180px; text-align: center; gap: 8px; padding: 16px 10px;
}
.live-chart-mount .kpi .value {
  font-size: 52px; font-weight: 700;
  color: var(--kpi-value, var(--chart-accent, #5A6E28));
  letter-spacing: -0.03em; line-height: 1;
}
.live-chart-mount .kpi .label {
  font-size: 15px; color: var(--kpi-label, var(--chart-muted, #3D5C60));
  margin-top: 4px; font-weight: 600;
}
.live-chart-mount .kpi-row {
  display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; align-items: stretch;
}
.live-chart-mount .kpi-row .kpi { min-height: 140px; flex: 1 1 130px; }
@media (max-width: 520px) {
  .live-chart-mount .donut-layout { grid-template-columns: 1fr; }
}
`;

function liveDpr(): number {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  if (dpr >= 2) return 3;
  return Math.max(2, Math.ceil(dpr));
}

/** Wrap inline Chart.js script in an IIFE so top-level `const ctx` never collides. */
export function wrapChartScriptIife(code: string): string {
  const body = (code || "").trim();
  if (!body) return "";
  return `(() => {\n${body}\n})();`;
}

function escapeScriptClose(js: string): string {
  return js.replace(/<\/script/gi, "<\\/script");
}

function splitMarkupAndScripts(fragment: string, uid: string): {
  markup: string;
  styles: string;
  scripts: string[];
} {
  const low = (fragment || "").toLowerCase();
  let kind: "hbar" | "donut" | "plain" = "plain";
  if (low.includes("indexaxis")) kind = "hbar";
  if (
    low.includes("doughnut") ||
    low.includes("donut-layout") ||
    low.includes("donut-viz")
  ) {
    kind = "donut";
  }
  const boxClass =
    kind === "hbar"
      ? "liber-live-box is-hbar"
      : kind === "donut"
        ? "liber-live-box is-donut"
        : "liber-live-box";

  let out = (fragment || "").replace(/#mount\b/g, ".live-chart-mount");

  if (kind === "donut" && /donut-center/i.test(out)) {
    out = out.replace(/const\s+centerText\s*=\s*\{[\s\S]*?\};/g, "");
    out = out.replace(/,?\s*plugins\s*:\s*\[\s*centerText\s*\]/gi, "");
  }

  const styles: string[] = [];
  out = out.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, css: string) => {
    if (css.trim()) styles.push(css);
    return "";
  });

  const scripts: string[] = [];
  out = out.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, (_m, code: string) => {
    if (code.trim()) scripts.push(code);
    return "";
  });

  const idMap = new Map<string, string>();
  let canvasN = 0;
  out = out.replace(
    /<canvas\b([^>]*)>([\s\S]*?)<\/canvas>/gi,
    (_m, attrs: string, inner: string) => {
      canvasN += 1;
      const oldId = /\bid\s*=\s*(['"])([^'"]+)\1/i.exec(attrs)?.[2];
      const newId = `${uid}-c${canvasN}`;
      if (oldId) idMap.set(oldId, newId);
      let a = String(attrs)
        .replace(/\sid\s*=\s*(['"])[^'"]*\1/gi, "")
        .replace(/\swidth\s*=\s*(['"]?)[^'"\s>]*\1/gi, "")
        .replace(/\sheight\s*=\s*(['"]?)[^'"\s>]*\1/gi, "")
        .replace(/\sstyle\s*=\s*(['"])[\s\S]*?\1/gi, "");
      a = ` id="${newId}"${a}`;
      if (kind === "donut") {
        return `<canvas${a}>${inner}</canvas>`;
      }
      return `<div class="${boxClass}"><canvas${a}>${inner}</canvas></div>`;
    },
  );

  const wrappedScripts = scripts.map((raw) => {
    let body = raw;
    for (const [oldId, newId] of idMap) {
      body = body.split(`getElementById('${oldId}')`).join(`getElementById('${newId}')`);
      body = body.split(`getElementById("${oldId}")`).join(`getElementById("${newId}")`);
    }
    return wrapChartScriptIife(body);
  });

  const safeMarkup =
    typeof window !== "undefined" && DOMPurify.isSupported
      ? DOMPurify.sanitize(out, {
          ADD_TAGS: ["canvas"],
          ADD_ATTR: ["id", "class", "style", "aria-label", "role"],
          FORBID_TAGS: ["script", "iframe", "object", "embed", "form", "link", "meta", "base"],
        })
      : out;

  return {
    markup: safeMarkup,
    styles: styles.join("\n").replace(/<\/style/gi, ""),
    scripts: wrappedScripts,
  };
}

const CHART_PATCH_BOOTSTRAP = `
(function () {
  var Chart = window.Chart;
  if (!Chart) return;
  function liveDpr() {
    var dpr = window.devicePixelRatio || 1;
    return dpr >= 2 ? 3 : Math.max(2, Math.ceil(dpr));
  }
  Chart.defaults.devicePixelRatio = liveDpr();
  Chart.defaults.animation = false;
  Chart.defaults.responsive = true;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.font.family = '"Segoe UI", "DejaVu Sans", sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.font.weight = "500";
  Chart.defaults.color = "#3D5C60";
  var plugins = Chart.defaults.plugins || {};
  if (plugins.legend && plugins.legend.labels) {
    plugins.legend.labels.boxWidth = 12;
    plugins.legend.labels.padding = 12;
    plugins.legend.labels.usePointStyle = true;
  }
  if (plugins.tooltip) {
    plugins.tooltip.enabled = true;
    plugins.tooltip.backgroundColor = "rgba(26,52,48,0.92)";
    plugins.tooltip.titleFont = { weight: "600", size: 12 };
    plugins.tooltip.bodyFont = { size: 12 };
    plugins.tooltip.padding = 10;
    plugins.tooltip.cornerRadius = 8;
  }
  var el = Chart.defaults.elements || {};
  if (el.bar) { el.bar.borderRadius = 5; el.bar.borderSkipped = false; }
  if (el.line) el.line.borderWidth = 2.5;
  if (el.point) { el.point.radius = 5; el.point.hoverRadius = 8; el.point.hitRadius = 12; }
  Chart.defaults.interaction = { mode: "nearest", intersect: true };
  var scale = Chart.defaults.scale || {};
  if (scale.grid) { scale.grid.color = "rgba(26,74,75,0.08)"; scale.grid.drawBorder = false; }

  function forceLiveOptions(cfg) {
    if (!cfg || typeof cfg !== "object") return cfg;
    cfg.options = cfg.options || {};
    cfg.options.responsive = true;
    cfg.options.maintainAspectRatio = false;
    cfg.options.animation = false;
    cfg.options.devicePixelRatio = liveDpr();
    var type = String(cfg.type || "").toLowerCase();
    var isDonut = type === "doughnut" || type === "pie";
    var isHbar = cfg.options.indexAxis === "y";
    var isScatter = type === "scatter";
    var datasets = Array.isArray(cfg.data && cfg.data.datasets) ? cfg.data.datasets : [];
    cfg.options.interaction = isDonut || isScatter
      ? { mode: "nearest", intersect: true }
      : isHbar
        ? { mode: "index", intersect: false, axis: "y" }
        : { mode: "index", intersect: false, axis: "x" };
    cfg.options.plugins = cfg.options.plugins || {};
    var multiSeries = datasets.length >= 2;
    var hasNamed = multiSeries && datasets.some(function (d) { return typeof (d && d.label) === "string" && d.label.trim().length > 0; });
    var legendPrev = cfg.options.plugins.legend || {};
    cfg.options.plugins.legend = Object.assign({}, legendPrev, {
      display: isDonut ? false : hasNamed || legendPrev.display === true,
      position: legendPrev.position || "bottom",
      labels: Object.assign({}, typeof legendPrev.labels === "object" ? legendPrev.labels : {}, {
        usePointStyle: true,
        boxWidth: 10,
        padding: 14
      })
    });
    return cfg;
  }

  var Orig = Chart;
  function Patched(ctx, cfg) {
    return new Orig(ctx, forceLiveOptions(cfg));
  }
  Patched.prototype = Orig.prototype;
  Object.keys(Orig).forEach(function (k) { Patched[k] = Orig[k]; });
  if (Orig.getChart) Patched.getChart = function (c) { return Orig.getChart(c); };
  window.Chart = Patched;
})();
`;

function buildSandboxedSrcDoc(
  html: string,
  uid: string,
  compact: boolean,
  chartUmdSource: string,
): string {
  const { markup, styles, scripts } = splitMarkupAndScripts(html, uid);
  const compactStyle = compact
    ? ".live-chart-mount { min-height: 180px; padding: 8px 10px 10px; }"
    : "";
  const scriptBlock = scripts.map(escapeScriptClose).join("\n");
  const umdSafe = escapeScriptClose(chartUmdSource);

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:;" />
<style>${LIVE_CSS}\n${compactStyle}\n${styles}</style>
</head>
<body>
<div class="live-chart-mount">${markup}</div>
<script>${umdSafe}</script>
<script>${CHART_PATCH_BOOTSTRAP}</script>
<script>
(function () {
  var mount = document.querySelector(".live-chart-mount");
  function sizeCanvases() {
    if (!mount) return;
    mount.querySelectorAll("canvas").forEach(function (el) {
      var box = el.closest(".liber-live-box, .donut-viz") || el.parentElement;
      if (!box) return;
      var r = box.getBoundingClientRect();
      if (r.width >= 8 && r.height >= 8) {
        el.style.width = Math.round(r.width) + "px";
        el.style.height = Math.round(r.height) + "px";
      }
    });
  }
  function reportHeight() {
    if (!mount) return;
    var h = Math.ceil(mount.getBoundingClientRect().height);
    if (h > 0) {
      window.parent.postMessage({ type: "liber-chart-height", uid: ${JSON.stringify(uid)}, height: h }, "*");
    }
  }
  requestAnimationFrame(function () {
    sizeCanvases();
    try {
      ${scriptBlock}
    } catch (err) {
      var p = document.createElement("p");
      p.textContent = err && err.message ? String(err.message) : "Chart.js error";
      p.style.cssText = "margin:0;padding:16px;text-align:center;color:#6A7160;font-size:13px;";
      if (mount) { mount.textContent = ""; mount.appendChild(p); }
    }
    reportHeight();
    setTimeout(reportHeight, 80);
    setTimeout(reportHeight, 260);
    if (typeof ResizeObserver !== "undefined" && mount) {
      new ResizeObserver(reportHeight).observe(mount);
    }
  });
})();
</script>
</body>
</html>`;
}

let chartUmdPromise: Promise<string> | null = null;

function loadChartUmdSource(): Promise<string> {
  if (!chartUmdPromise) {
    chartUmdPromise = fetch("/vendor/chart.umd.min.js").then(async (res) => {
      if (!res.ok) throw new Error(`Chart.js load failed (${res.status})`);
      return res.text();
    });
  }
  return chartUmdPromise;
}

export function LiveChart({
  html = "",
  config = null,
  title = "Живой график",
  className = "",
  showBadge = false,
  compact = false,
}: Props) {
  const reactId = useId().replace(/:/g, "");
  const canvasUid = `liber${reactId}`;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frameHeight, setFrameHeight] = useState(compact ? 220 : 280);
  const [configError, setConfigError] = useState<string | null>(null);
  const [srcDoc, setSrcDoc] = useState("");

  const hasConfig = Boolean(config && typeof config === "object");
  const hasHtml = Boolean(html.trim());

  useEffect(() => {
    if (hasConfig || !hasHtml) {
      setSrcDoc("");
      return;
    }
    let cancelled = false;
    setConfigError(null);
    void loadChartUmdSource()
      .then((umd) => {
        if (!cancelled) {
          setSrcDoc(buildSandboxedSrcDoc(html, canvasUid, compact, umd));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setConfigError(err instanceof Error ? err.message : "Chart.js load error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [canvasUid, compact, hasConfig, hasHtml, html]);

  useEffect(() => {
    if (!srcDoc) return;
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      const data = ev.data as { type?: string; uid?: string; height?: number } | null;
      if (
        data?.type === "liber-chart-height" &&
        data.uid === canvasUid &&
        typeof data.height === "number" &&
        Number.isFinite(data.height) &&
        data.height >= 80 &&
        data.height <= 1400
      ) {
        setFrameHeight(Math.ceil(data.height));
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [canvasUid, srcDoc]);

  useEffect(() => {
    if (!hasConfig || !config || !canvasRef.current) return;
    let cancelled = false;
    let instance: { destroy: () => void } | null = null;
    setConfigError(null);

    void (async () => {
      try {
        const mod = await import("chart.js/auto");
        if (cancelled || !canvasRef.current) return;
        const Chart = mod.default as unknown as ChartStatic;
        const nextCfg = {
          ...config,
          options: {
            ...(typeof config.options === "object" && config.options ? config.options : {}),
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            devicePixelRatio: liveDpr(),
          },
        };
        instance = new Chart(canvasRef.current, nextCfg);
      } catch (err) {
        if (!cancelled) {
          setConfigError(err instanceof Error ? err.message : "Chart.js error");
        }
      }
    })();

    return () => {
      cancelled = true;
      instance?.destroy();
    };
  }, [config, hasConfig]);

  if (!hasConfig && !hasHtml) {
    return (
      <div className={`live-chart is-empty ${className}`.trim()}>
        <p className="live-chart-empty">Нет данных графика</p>
      </div>
    );
  }

  return (
    <div
      className={`live-chart is-inline${compact ? " is-compact" : ""} ${className}`.trim()}
      title={title}
    >
      {showBadge ? (
        <div className="live-chart-badge" aria-hidden>
          <span>Live</span>
          <span className="live-chart-badge-sep">·</span>
          <span>Chart.js</span>
        </div>
      ) : null}

      {hasConfig ? (
        configError ? (
          <p className="live-chart-empty">{configError}</p>
        ) : (
          <div className="live-chart-mount" style={{ height: compact ? 220 : 280 }}>
            <canvas ref={canvasRef} aria-label={title} />
          </div>
        )
      ) : configError ? (
        <p className="live-chart-empty">{configError}</p>
      ) : srcDoc ? (
        <iframe
          ref={iframeRef}
          className="live-chart-frame"
          title={title}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          style={{
            width: "100%",
            height: `${frameHeight}px`,
            border: 0,
            display: "block",
            background: "#fff",
            borderRadius: "12px",
          }}
        />
      ) : (
        <p className="live-chart-empty">Загрузка графика…</p>
      )}
    </div>
  );
}
