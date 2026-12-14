/** Media edit sheets, diagram editor, fullscreen, and layout picker for PresentationPane. */

import { lazy, Suspense, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { DiagramResult } from "../../domain/liberTypes";
import { DiagramFullscreen, type DiagramInfo } from "../diagram/DiagramFullscreen";
import {
  ChartEditSheet,
  type ChartEditRequest,
  type PaletteInfo,
} from "../report/ChartEditSheet";
import { ImageEditModal, type ImageEditRequest } from "../report/ImageEditModal";
import { mediaUrl, type DeckMediaKind } from "./deckCanvasHelpers";
import type { DeckIR } from "./deckTypes";
import { LayoutPickerModal } from "./LayoutPickerModal";
import { PresentationFullscreen } from "./PresentationFullscreen";

const DiagramVisualEditor = lazy(() =>
  import("../diagram/DiagramVisualEditor").then((m) => ({
    default: m.DiagramVisualEditor,
  })),
);

type Props = {
  runId: string;
  deck: DeckIR | null;
  live: boolean;
  editing: boolean;
  view: "grid" | "slide";
  safeIdx: number;
  slidePngs: string[];
  openMediaId: string | null;
  openMediaKind: DeckMediaKind | null;
  openDiagram: DiagramResult | null;
  diagrams: DiagramResult[];
  mediaSheetRef: RefObject<HTMLDivElement | null>;
  palettes: PaletteInfo[];
  catalogTypes: string[];
  defaultPalette: string;
  chartIndex: Record<string, { type?: string; palette?: string; style_user?: boolean }>;
  editingFigureId?: string | null;
  editError?: string | null;
  editErrorFigureId?: string | null;
  saveError: string | null;
  saving: boolean;
  diagramError: string | null;
  mediaVersion: number;
  imageUploading: boolean;
  imageUploadError: string | null;
  full: boolean;
  zoomDiagram: DiagramInfo | null;
  pickerOpen: boolean;
  pickerAfterId: string | null;
  setChartPreview: Dispatch<SetStateAction<string | null>>;
  setFull: Dispatch<SetStateAction<boolean>>;
  setDir: Dispatch<SetStateAction<number>>;
  setIdx: Dispatch<SetStateAction<number>>;
  setZoomDiagram: Dispatch<SetStateAction<DiagramInfo | null>>;
  setPickerOpen: Dispatch<SetStateAction<boolean>>;
  closeMediaSheet: () => void;
  submitChart: (req: ChartEditRequest) => Promise<void>;
  submitImage: (req: ImageEditRequest) => Promise<void>;
  submitImageUpload: (file: File, caption?: string) => Promise<void>;
  saveDiagram: (mermaid: string, title: string) => Promise<void>;
  structureOp: (payload: {
    op: "reorder" | "duplicate" | "delete" | "insert";
    id?: string;
    order?: string[];
    layout?: string;
  }) => Promise<void>;
};

export function PresentationMediaSheets({
  runId,
  deck,
  live,
  editing,
  view,
  safeIdx,
  slidePngs,
  openMediaId,
  openMediaKind,
  openDiagram,
  diagrams,
  mediaSheetRef,
  palettes,
  catalogTypes,
  defaultPalette,
  chartIndex,
  editingFigureId,
  editError,
  editErrorFigureId,
  saveError,
  saving,
  diagramError,
  mediaVersion,
  imageUploading,
  imageUploadError,
  full,
  zoomDiagram,
  pickerOpen,
  pickerAfterId,
  setChartPreview,
  setFull,
  setDir,
  setIdx,
  setZoomDiagram,
  setPickerOpen,
  closeMediaSheet,
  submitChart,
  submitImage,
  submitImageUpload,
  saveDiagram,
  structureOp,
}: Props) {
  return (
    <>
      {editing &&
      view === "slide" &&
      openMediaId &&
      openMediaKind === "chart" ? (
        <div className="presentation-media-sheet is-below-film" ref={mediaSheetRef}>
          <ChartEditSheet
            open
            trapFocus
            figureId={openMediaId}
            caption={
              deck?.slides?.[safeIdx]?.caption ||
              deck?.slides?.[safeIdx]?.title ||
              "График"
            }
            runId={runId}
            palettes={palettes}
            catalogTypes={catalogTypes}
            initialPalette={
              (openMediaId && chartIndex[openMediaId]?.palette) ||
              deck?.palette ||
              defaultPalette
            }
            initialType={(openMediaId && chartIndex[openMediaId]?.type) || ""}
            busy={editingFigureId === openMediaId || saving}
            onPreviewHtml={setChartPreview}
            error={editErrorFigureId === openMediaId ? editError : saveError}
            onCancel={closeMediaSheet}
            onSubmit={(req) => void submitChart(req)}
          />
        </div>
      ) : null}
      {editing &&
      view === "slide" &&
      openMediaId &&
      openMediaKind === "diagram" &&
      !openDiagram ? (
        <p className="presentation-media-wait">Открываю схему…</p>
      ) : null}
      {editing &&
      view === "slide" &&
      openMediaId &&
      openMediaKind === "diagram" &&
      openDiagram ? (
        <Suspense fallback={null}>
          <DiagramVisualEditor
            open
            diagramId={openDiagram.id}
            title={openDiagram.title}
            mermaid={openDiagram.mermaid}
            diagramType={openDiagram.type}
            busy={saving}
            error={diagramError}
            onCancel={closeMediaSheet}
            onSave={(mermaid, title) => void saveDiagram(mermaid, title)}
          />
        </Suspense>
      ) : null}
      {editing &&
      view === "slide" &&
      openMediaId &&
      openMediaKind === "photo" ? (
        <div className="presentation-media-sheet is-below-film" ref={mediaSheetRef}>
          <ImageEditModal
            open
            trapFocus
            figureId={openMediaId}
            caption={
              deck?.slides?.[safeIdx]?.caption ||
              deck?.slides?.[safeIdx]?.title ||
              "Иллюстрация"
            }
            previewUrl={mediaUrl(runId, openMediaId, mediaVersion) || undefined}
            busy={editingFigureId === openMediaId || imageUploading || saving}
            error={
              imageUploadError ||
              (editErrorFigureId === openMediaId ? editError : saveError)
            }
            onCancel={closeMediaSheet}
            onSubmit={(req) => void submitImage(req)}
            onUpload={(file, caption) => void submitImageUpload(file, caption)}
          />
        </div>
      ) : null}

      {full ? (
        <PresentationFullscreen
          slides={slidePngs.length ? slidePngs : []}
          index={safeIdx}
          onIndex={(i) => {
            setDir(i > safeIdx ? 1 : -1);
            setIdx(i);
          }}
          onClose={() => setFull(false)}
          deck={live ? deck : null}
          runId={runId}
          diagramMermaid={
            diagrams.find((d) => d.id === deck?.slides?.[safeIdx]?.media_id)
              ?.mermaid || null
          }
          diagramPalette={deck?.palette || defaultPalette}
        />
      ) : null}

      {zoomDiagram ? (
        <DiagramFullscreen
          diagram={zoomDiagram}
          onClose={() => setZoomDiagram(null)}
        />
      ) : null}

      <LayoutPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        afterSlideNum={
          pickerAfterId && deck?.slides
            ? deck.slides.findIndex((s) => s.id === pickerAfterId) + 1
            : undefined
        }
        onPick={(layout) => {
          void structureOp({
            op: "insert",
            id: pickerAfterId || undefined,
            layout,
          });
        }}
      />
    </>
  );
}
