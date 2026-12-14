/** Figure/chart/diagram/photo block + inline edit sheets for ReportBody. */

import type { CSSProperties, Dispatch, SetStateAction } from "react";
import { chartTypeAllowsEdit } from "../../domain/chartTypeFit";
import type { PreviewBlock } from "../../domain/reportPreview";
import { useConfirm } from "../../shared/ConfirmModal";
import type { DiagramInfo } from "../diagram/DiagramFullscreen";
import { MermaidView } from "../diagram/MermaidView";
import { ChartCard } from "./ChartCard";
import {
  ChartEditSheet,
  type ChartEditDraft,
  type ChartEditRequest,
  type PaletteInfo,
} from "./ChartEditSheet";
import { ChartLivePane } from "./ChartLivePane";
import { chartTypeChipLabel } from "./ChartTypePreview";
import { ImageEditModal, type ImageEditRequest } from "./ImageEditModal";
import { bustFromUrl } from "./reportTableNumeric";

type FigureBlock = Extract<PreviewBlock, { type: "figure" }>;

type Props = {
  block: FigureBlock;
  n: number;
  delayStyle: CSSProperties;
  runId?: string;
  diagrams?: DiagramInfo[];
  palettes: PaletteInfo[];
  catalogTypes: string[];
  defaultPalette: string;
  canEditFigure: boolean;
  canEditImage: boolean;
  openMediaId: string | null;
  editingFigureId: string | null;
  editError: string | null;
  editErrorFigureId: string | null;
  draftById: Record<string, ChartEditDraft>;
  sheetPreviewHtmlById: Record<string, string | null>;
  setDraftById: Dispatch<SetStateAction<Record<string, ChartEditDraft>>>;
  setSheetPreviewHtmlById: Dispatch<
    SetStateAction<Record<string, string | null>>
  >;
  setLightbox: (v: { url: string; caption: string } | null) => void;
  onActiveBlockId?: (id: string | null) => void;
  onOpenMediaId?: (id: string | null) => void;
  onJumpToPdf?: (info: {
    id: string;
    figureIndex: number;
    pdfPage?: number;
    caption?: string;
  }) => void;
  onJumpToDiagram?: (diagramId: string) => void;
  onEditFigure?: (req: ChartEditRequest) => Promise<boolean> | boolean;
  onEditImage?: (req: ImageEditRequest) => Promise<boolean> | boolean;
  onUploadFigure?: (
    figureId: string,
    file: File,
    caption?: string,
  ) => Promise<boolean> | boolean;
  onDeleteFigure?: (figureId: string) => Promise<boolean> | boolean;
};

export function ReportFigureBlock({
  block: b,
  n,
  delayStyle,
  runId,
  diagrams,
  palettes,
  catalogTypes,
  defaultPalette,
  canEditFigure,
  canEditImage,
  openMediaId,
  editingFigureId,
  editError,
  editErrorFigureId,
  draftById,
  sheetPreviewHtmlById,
  setDraftById,
  setSheetPreviewHtmlById,
  setLightbox,
  onActiveBlockId,
  onOpenMediaId,
  onJumpToPdf,
  onJumpToDiagram,
  onEditFigure,
  onEditImage,
  onUploadFigure,
  onDeleteFigure,
}: Props) {
  const confirm = useConfirm();
  const isChart = b.kind === "chart";
  const isDiagram = b.kind === "diagram" || b.id.startsWith("dia_");
  const dia =
    isDiagram && diagrams ? diagrams.find((d) => d.id === b.id) : undefined;
  const isPhoto = !isChart && !isDiagram;
  const label = isChart ? "Рис." : isDiagram ? "Схема" : "Илл.";
  const caption = b.caption ? `${label} ${n}: ${b.caption}` : `${label} ${n}`;
  const isEditing = editingFigureId === b.id;
  const canTuneChart =
    isChart && canEditFigure && chartTypeAllowsEdit(b.chartType);
  const sheetOpen = canTuneChart && openMediaId === b.id;
  const imageOpen = isPhoto && canEditImage && openMediaId === b.id;
  const sheetError =
    (sheetOpen || imageOpen) && editErrorFigureId === b.id ? editError : null;
  const intent =
    sheetOpen && draftById[b.id] && !isEditing ? draftById[b.id] : null;
  const jumpPdf = () => {
    onJumpToPdf?.({
      id: b.id,
      figureIndex: n,
      pdfPage: b.pdfPage,
      caption,
    });
  };
  const jumpDiagram = () => {
    onJumpToDiagram?.(b.id);
  };

  const figInner = (
    <>
      <div className="report-fig-frame">
        {isChart && runId ? (
          <ChartLivePane
            runId={runId}
            chartId={b.id}
            caption={b.caption || caption}
            fallbackUrl={b.url}
            version={bustFromUrl(b.url)}
            htmlOverride={sheetOpen ? sheetPreviewHtmlById[b.id] ?? null : null}
            disabled={isEditing}
            onJumpToPdf={onJumpToPdf ? jumpPdf : undefined}
          />
        ) : isDiagram && dia?.mermaid ? (
          <button
            type="button"
            className="report-fig-link report-fig-diagram-link"
            onClick={() => {
              if (isDiagram && onJumpToDiagram) jumpDiagram();
              else if (onJumpToPdf) jumpPdf();
              else setLightbox({ url: b.url || "", caption });
            }}
            aria-label={
              isDiagram && onJumpToDiagram
                ? `Открыть схему ${caption}`
                : onJumpToPdf
                  ? `Показать ${caption} в PDF`
                  : `Открыть ${caption}`
            }
            disabled={isEditing}
          >
            <MermaidView
              source={dia.mermaid}
              className="is-report-diagram-preview"
            />
          </button>
        ) : b.url ? (
          <button
            type="button"
            className="report-fig-link"
            onClick={() => {
              if (isDiagram && onJumpToDiagram) jumpDiagram();
              else if (onJumpToPdf) jumpPdf();
              else setLightbox({ url: b.url!, caption });
            }}
            aria-label={
              isDiagram && onJumpToDiagram
                ? `Открыть схему ${caption}`
                : onJumpToPdf
                  ? `Показать ${caption} в PDF`
                  : `Открыть ${caption}`
            }
            disabled={isEditing}
          >
            <img src={b.url} alt={b.caption || b.id} loading="lazy" />
          </button>
        ) : (
          <div className="report-fig-missing">
            {isDiagram ? "Схема недоступна" : "Изображение недоступно"}
          </div>
        )}
        {intent && (
          <div
            className="report-fig-intent"
            style={
              intent.wash
                ? {
                    background: `linear-gradient(135deg, ${intent.wash}33, transparent 65%)`,
                  }
                : undefined
            }
            aria-hidden
          >
            <span className="report-fig-intent-badge">
              будет: {chartTypeChipLabel(intent.chartType) || intent.chartType}
              {intent.paletteLabel ? ` · ${intent.paletteLabel}` : ""}
            </span>
            <span className="report-fig-intent-note">после сохранения</span>
          </div>
        )}
        {b.url && !isEditing && (
          <button
            type="button"
            className="report-fig-zoom"
            title="Увеличить"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setLightbox({ url: b.url!, caption });
            }}
          >
            ↗
          </button>
        )}
        {isEditing && (
          <div
            className={`report-fig-busy${isPhoto ? " is-photo" : ""}`}
            aria-live="polite"
          >
            {isPhoto ? (
              <div className="fig-photo-spin" aria-hidden>
                <div className="fig-photo-frame">
                  <div className="fig-photo-shutter" />
                  <div className="fig-photo-grain" />
                </div>
              </div>
            ) : (
              <div className="fig-press" aria-hidden>
                <div className="fig-press-sheet">
                  <i className="fig-press-bar" style={{ width: "72%" }} />
                  <i className="fig-press-bar" style={{ width: "88%" }} />
                  <i className="fig-press-bar short" style={{ width: "54%" }} />
                  <div className="fig-press-plot">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
                <div className="fig-press-roller" />
              </div>
            )}
            <p className="fig-press-label">
              {isPhoto
                ? "Генерирую фото…"
                : isDiagram
                  ? "Пересобираю схему…"
                  : "Пересобираю график…"}
            </p>
            <p className="fig-press-hint">
              {isPhoto ? "Фото и PDF" : isDiagram ? "Схема и PDF" : "График и PDF"}
            </p>
          </div>
        )}
      </div>

      <div className="report-fig-cap-row">
        <figcaption
          className={`report-caption report-fig-cap${onJumpToPdf || (isDiagram && onJumpToDiagram) ? " is-jump" : ""}`}
          title={
            isDiagram && onJumpToDiagram
              ? "Клик → перейти к схеме"
              : b.chartType
                ? `Тип: ${b.chartType}${onJumpToPdf ? " · клик → PDF" : ""}`
                : onJumpToPdf
                  ? "Клик → страница PDF"
                  : undefined
          }
          onClick={
            !isEditing
              ? (e) => {
                  e.preventDefault();
                  if (isDiagram && onJumpToDiagram) jumpDiagram();
                  else if (onJumpToPdf) jumpPdf();
                }
              : undefined
          }
          role={onJumpToPdf || (isDiagram && onJumpToDiagram) ? "link" : undefined}
          tabIndex={onJumpToPdf || (isDiagram && onJumpToDiagram) ? 0 : undefined}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              if (isDiagram && onJumpToDiagram) jumpDiagram();
              else if (onJumpToPdf) jumpPdf();
            }
          }}
        >
          {caption}
        </figcaption>
        {((isChart && canEditFigure) || (isPhoto && canEditImage)) &&
        !sheetOpen &&
        !imageOpen ? (
          <span className="report-fig-actions">
            {canTuneChart || (isPhoto && canEditImage) ? (
              <button
                type="button"
                className="report-media-edit-btn"
                onClick={() => {
                  onActiveBlockId?.(null);
                  onOpenMediaId?.(b.id);
                }}
              >
                Править
              </button>
            ) : null}
            {isChart && onDeleteFigure ? (
              <button
                type="button"
                className="report-media-edit-btn is-delete"
                onClick={() => {
                  const name = (b.caption || caption).trim();
                  void (async () => {
                    const ok = await confirm({
                      title: "Удалить график?",
                      eyebrow: "отчёт",
                      message: name
                        ? `График «${name}» пропадёт из отчёта. Текст раздела останется.`
                        : "График пропадёт из отчёта. Текст раздела останется.",
                      confirmLabel: "Удалить",
                      danger: true,
                    });
                    if (ok) {
                      await onDeleteFigure(b.id);
                    }
                  })();
                }}
              >
                Удалить
              </button>
            ) : null}
          </span>
        ) : isDiagram && onJumpToDiagram ? (
          <button
            type="button"
            className="report-media-edit-btn"
            title="Открыть схему"
            onClick={() => {
              jumpDiagram();
            }}
          >
            Схема
          </button>
        ) : null}
      </div>

      {sheetOpen && onEditFigure && (
        <ChartEditSheet
          open
          trapFocus={false}
          figureId={b.id}
          runId={runId}
          caption={b.caption || caption}
          palettes={palettes}
          catalogTypes={catalogTypes}
          initialPalette={
            (b.palette && b.palette !== "auto" ? b.palette : defaultPalette) ||
            "atelier"
          }
          initialType={b.chartType || ""}
          busy={isEditing}
          error={sheetError}
          onDraftChange={(d) =>
            setDraftById((prev) => ({ ...prev, [b.id]: d }))
          }
          onPreviewHtml={(html) =>
            setSheetPreviewHtmlById((prev) => ({
              ...prev,
              [b.id]: html,
            }))
          }
          onCancel={() => {
            setDraftById((prev) => {
              const next = { ...prev };
              delete next[b.id];
              return next;
            });
            setSheetPreviewHtmlById((prev) => {
              const next = { ...prev };
              delete next[b.id];
              return next;
            });
            onOpenMediaId?.(null);
          }}
          onSubmit={async (req) => {
            const ok = await onEditFigure(req);
            if (ok) {
              onOpenMediaId?.(null);
            }
          }}
          onDelete={
            onDeleteFigure
              ? () => {
                  void onDeleteFigure(b.id);
                  onOpenMediaId?.(null);
                }
              : undefined
          }
        />
      )}
      {imageOpen && onEditImage && (
        <ImageEditModal
          open
          trapFocus={false}
          figureId={b.id}
          caption={b.caption || caption}
          previewUrl={b.url}
          busy={isEditing}
          error={sheetError}
          onCancel={() => onOpenMediaId?.(null)}
          onSubmit={async (req) => {
            const ok = await onEditImage(req);
            if (ok) {
              onOpenMediaId?.(null);
            }
          }}
          onUpload={
            onUploadFigure
              ? (file, cap) => {
                  void onUploadFigure(b.id, file, cap);
                  onOpenMediaId?.(null);
                }
              : undefined
          }
          onDelete={
            onDeleteFigure
              ? () => {
                  void onDeleteFigure(b.id);
                  onOpenMediaId?.(null);
                }
              : undefined
          }
        />
      )}
    </>
  );

  const canEditDiagram = Boolean(isDiagram && onJumpToDiagram);
  return (
    <figure
      id={b.id ? `report-fig-${b.id}` : undefined}
      className={`report-fig report-block${isEditing ? " is-editing" : ""}${sheetOpen || imageOpen ? " is-tuning" : ""}${((canTuneChart || (isPhoto && canEditImage) || canEditDiagram) && !sheetOpen && !imageOpen) || (isChart && canEditFigure && onDeleteFigure && !canTuneChart) ? " is-editable-idle" : ""}`}
      style={delayStyle}
    >
      {isChart ? (
        <ChartCard
          insight={b.insight}
          highlights={b.highlights}
          chartType={b.chartType}
        >
          {figInner}
        </ChartCard>
      ) : (
        figInner
      )}
    </figure>
  );
}
