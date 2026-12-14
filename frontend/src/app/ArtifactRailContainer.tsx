/** ArtifactRail prop wiring container (keeps App shell scannable). */

import type { Dispatch, SetStateAction } from "react";
import { ArtifactRail, type ActiveArtifact, type ArtifactTab } from "../features/report/ArtifactRail";
import type { ChartEditRequest, PaletteInfo } from "../features/report/ChartEditSheet";
import type { DiagramInfo } from "../features/diagram/DiagramFullscreen";
import type { EditHistoryDesc } from "../domain/reportEditMode";
import type { HeadingEditRequest, HeadingInsertRequest } from "../features/report/HeadingEditTypes";
import type { ImageEditRequest } from "../features/report/ImageEditModal";
import type { ListEditRequest } from "../features/report/ListEditTypes";
import type { ParagraphEditRequest } from "../features/report/ParagraphEditSheet";
import type { TableEditRequest } from "../features/report/TableEditSheet";
import type { Msg, RunResult, SourceAttachment, SourceDraft } from "../domain/liberTypes";
import { applyDiagramsUpdate } from "./applyDiagramsUpdate";

type Props = {
  railArtifact: ActiveArtifact;
  railExiting: boolean;
  finishArtifactClose: () => void;
  activeReportMsg: Msg | null | undefined;
  activeReport: RunResult | null;
  sourceDraft: SourceDraft | null;
  setSourceDraft: Dispatch<SetStateAction<SourceDraft | null>>;
  setActiveArtifact: Dispatch<SetStateAction<ActiveArtifact | null>>;
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
  railSourceText: string | null;
  railSourceTitle: string | null;
  reportSourceAttachment: SourceAttachment | null;
  reportSourceDocs: SourceAttachment[];
  onOpenSourceDoc: (docs: SourceAttachment[], index: number) => void;
  palettes: PaletteInfo[];
  catalogTypes: string[];
  chartPalette: string;
  editBusy: { msgId: string; figureId: string } | null;
  editError: { msgId: string; figureId: string; message: string } | null;
  setEditError: Dispatch<
    SetStateAction<{ msgId: string; figureId: string; message: string } | null>
  >;
  downloadsPulseMsgId: string | null;
  narrowRail: boolean;
  railWidthPct: number;
  setRailWidthPct: (pct: number) => void;
  setArtifactTab: (tab: ArtifactTab) => void;
  selectDiagram: (id: string) => void;
  deckDocsDirty: boolean;
  setDeckDocsDirty: (dirty: boolean) => void;
  closeArtifact: () => void;
  editFigure: (msgId: string, runId: string, req: ChartEditRequest) => Promise<boolean>;
  recolorCharts: (
    msgId: string,
    runId: string,
    palette: string,
  ) => Promise<boolean> | boolean;
  editImage: (msgId: string, runId: string, req: ImageEditRequest) => Promise<boolean>;
  uploadFigure: (
    msgId: string,
    runId: string,
    figureId: string,
    file: File,
    caption?: string,
  ) => Promise<boolean>;
  deleteFigure: (msgId: string, runId: string, figureId: string) => Promise<boolean>;
  editTable: (msgId: string, runId: string, req: TableEditRequest) => Promise<boolean>;
  editParagraph: (msgId: string, runId: string, req: ParagraphEditRequest) => Promise<boolean>;
  insertParagraph: (
    msgId: string,
    runId: string,
    req: {
      text: string;
      afterParagraphIndex?: number;
      afterHeadingIndex?: number;
    },
  ) => Promise<boolean>;
  insertHeading: (
    msgId: string,
    runId: string,
    req: HeadingInsertRequest,
  ) => Promise<boolean>;
  editHeading: (msgId: string, runId: string, req: HeadingEditRequest) => Promise<boolean>;
  editTitle: (msgId: string, runId: string, text: string) => Promise<boolean>;
  editHistory: EditHistoryDesc;
  undoEdit: (msgId: string, runId: string) => Promise<void>;
  redoEdit: (msgId: string, runId: string) => Promise<void>;
  clearEditHistory: (runId: string) => Promise<void>;
  setEditHistory: (hist: EditHistoryDesc) => void;
  reportEditMode: boolean;
  finishEditBusy: boolean;
  setFinishEditBusy: Dispatch<SetStateAction<boolean>>;
  setReportEditMode: (editing: boolean) => void;
  finishEditSession: (
    msgId: string,
    runId: string,
    history: EditHistoryDesc,
  ) => Promise<boolean>;
  discardEdits: (msgId: string, runId: string) => Promise<void>;
  editList: (msgId: string, runId: string, req: ListEditRequest) => Promise<boolean>;
  setUndoOffer: Dispatch<SetStateAction<{ msgId: string; runId: string } | null>>;
  rememberRun: (result: RunResult) => void;
  setToast: Dispatch<SetStateAction<string | null>>;
};

export function ArtifactRailContainer({
  railArtifact,
  railExiting,
  finishArtifactClose,
  activeReportMsg,
  activeReport,
  sourceDraft,
  setSourceDraft,
  setActiveArtifact,
  setMsgs,
  railSourceText,
  railSourceTitle,
  reportSourceAttachment,
  reportSourceDocs,
  onOpenSourceDoc,
  palettes,
  catalogTypes,
  chartPalette,
  editBusy,
  editError,
  setEditError,
  downloadsPulseMsgId,
  narrowRail,
  railWidthPct,
  setRailWidthPct,
  setArtifactTab,
  selectDiagram,
  deckDocsDirty,
  setDeckDocsDirty,
  closeArtifact,
  editFigure,
  recolorCharts,
  editImage,
  uploadFigure,
  deleteFigure,
  editTable,
  editParagraph,
  insertParagraph,
  insertHeading,
  editHeading,
  editTitle,
  editHistory,
  undoEdit,
  redoEdit,
  clearEditHistory,
  setEditHistory,
  reportEditMode,
  finishEditBusy,
  setFinishEditBusy,
  setReportEditMode,
  finishEditSession,
  discardEdits,
  editList,
  setUndoOffer,
  rememberRun,
  setToast,
}: Props) {
  const showToast = (msg: string, ms?: number) => {
    setToast(msg);
    if (ms) window.setTimeout(() => setToast(null), ms);
  };

  const isReport = railArtifact.kind === "report";
  const reportRunId = activeReport?.run_id || "";

  return (
    <ArtifactRail
      key="artifact-rail"
      artifact={railArtifact}
      closing={railExiting}
      onClosed={finishArtifactClose}
      report={
        activeReport
          ? {
              preview: activeReport.preview,
              downloads: activeReport.downloads,
              runId: activeReport.run_id,
              warnings: activeReport.warnings,
              diagrams: activeReport.diagrams,
              slidesStatus: activeReport.slides_status,
              slidesStage: activeReport.slides_stage,
              slidesError: activeReport.slides_error,
              slidePngs: activeReport.slide_pngs,
              deck: activeReport.deck,
              deckPdfMode: activeReport.deck_pdf_mode,
              outputMode: activeReport.output_mode,
              onDeckUpdated: (deck, pngs, extras) => {
                if (!activeReportMsg || activeReportMsg.role !== "bot") return;
                const mid = activeReportMsg.id;
                setMsgs((m) =>
                  m.map((msg) => {
                    if (msg.id !== mid || msg.role !== "bot" || !msg.result) {
                      return msg;
                    }
                    return {
                      ...msg,
                      result: {
                        ...msg.result,
                        deck,
                        slide_pngs: pngs,
                        slides_status: "ok",
                        downloads: {
                          ...(msg.result.downloads || {}),
                          ...(extras?.downloads || {}),
                        },
                        ...(extras?.diagrams ? { diagrams: extras.diagrams } : {}),
                      },
                    };
                  }),
                );
              },
            }
          : null
      }
      sourceText={railSourceText}
      sourceTitle={railSourceTitle}
      sourceAttachment={reportSourceAttachment}
      sourceDocs={reportSourceDocs}
      onOpenSourceDoc={onOpenSourceDoc}
      sourceEditable={
        Boolean(sourceDraft) &&
        railArtifact.kind !== "intent" &&
        sourceDraft?.viewMode !== "document"
      }
      onSourceTextChange={(next) => {
        setSourceDraft((d) =>
          d && d.viewMode !== "document" ? { ...d, text: next } : d,
        );
        setActiveArtifact((a) =>
          a?.kind === "source" && a.viewMode !== "document"
            ? { ...a, text: next }
            : a,
        );
      }}
      palettes={palettes}
      catalogTypes={catalogTypes}
      defaultPalette={chartPalette}
      editingFigureId={
        isReport && editBusy?.msgId === railArtifact.msgId
          ? editBusy.figureId
          : null
      }
      editError={
        isReport && editError?.msgId === railArtifact.msgId
          ? editError.message
          : null
      }
      editErrorFigureId={
        isReport && editError?.msgId === railArtifact.msgId
          ? editError.figureId
          : null
      }
      downloadsPulse={
        isReport && downloadsPulseMsgId === railArtifact.msgId
      }
      narrow={narrowRail}
      widthPct={railWidthPct}
      onWidthChange={setRailWidthPct}
      onTab={setArtifactTab}
      onSelectDiagram={isReport ? selectDiagram : undefined}
      deckDownloadsBlocked={deckDocsDirty}
      onDeckDownloadsBlockedChange={setDeckDocsDirty}
      makingPresentation={
        activeReport?.slides_status === "queued" ||
        activeReport?.slides_status === "running" ||
        activeReport?.slides_status === "starting"
      }
      onClose={closeArtifact}
      onEditCancel={() => {
        if (isReport && editError?.msgId === railArtifact.msgId) {
          setEditError(null);
        }
      }}
      onEditFigure={
        isReport && activeReport
          ? (req) => editFigure(railArtifact.msgId, reportRunId, req)
          : undefined
      }
      onRecolorCharts={
        isReport && activeReport
          ? (palette) => recolorCharts(railArtifact.msgId, reportRunId, palette)
          : undefined
      }
      onEditImage={
        isReport && activeReport
          ? (req) => editImage(railArtifact.msgId, reportRunId, req)
          : undefined
      }
      onUploadFigure={
        isReport && reportRunId
          ? (figureId, file, caption) =>
              uploadFigure(railArtifact.msgId, reportRunId, figureId, file, caption)
          : undefined
      }
      onDeleteFigure={
        isReport && reportRunId
          ? (figureId) => deleteFigure(railArtifact.msgId, reportRunId, figureId)
          : undefined
      }
      onEditTable={
        isReport && reportRunId
          ? (req) => editTable(railArtifact.msgId, reportRunId, req)
          : undefined
      }
      onEditParagraph={
        isReport && reportRunId
          ? (req) => editParagraph(railArtifact.msgId, reportRunId, req)
          : undefined
      }
      onInsertParagraph={
        isReport && reportRunId
          ? (req) => insertParagraph(railArtifact.msgId, reportRunId, req)
          : undefined
      }
      onInsertHeading={
        isReport && reportRunId
          ? (req) => insertHeading(railArtifact.msgId, reportRunId, req)
          : undefined
      }
      onEditHeading={
        isReport && reportRunId
          ? (req) => editHeading(railArtifact.msgId, reportRunId, req)
          : undefined
      }
      onEditTitle={
        isReport && reportRunId
          ? (text) => editTitle(railArtifact.msgId, reportRunId, text)
          : undefined
      }
      editHistory={editHistory}
      onHistoryUndo={
        isReport && reportRunId
          ? () => undoEdit(railArtifact.msgId, reportRunId)
          : undefined
      }
      onHistoryRedo={
        isReport && reportRunId
          ? () => redoEdit(railArtifact.msgId, reportRunId)
          : undefined
      }
      onClearEditHistory={
        reportRunId ? () => clearEditHistory(reportRunId) : undefined
      }
      onEditHistory={setEditHistory}
      reportEditMode={reportEditMode}
      finishReportEditBusy={finishEditBusy}
      onReportEditModeChange={setReportEditMode}
      onFinishReportEdit={
        isReport && reportRunId
          ? async () => {
              setFinishEditBusy(true);
              try {
                const ok = await finishEditSession(
                  railArtifact.msgId,
                  reportRunId,
                  editHistory,
                );
                if (ok) setReportEditMode(false);
              } finally {
                setFinishEditBusy(false);
              }
            }
          : undefined
      }
      onDiscardReportEdits={
        isReport && reportRunId
          ? () => discardEdits(railArtifact.msgId, reportRunId)
          : undefined
      }
      onEditList={
        isReport && reportRunId
          ? (req) => editList(railArtifact.msgId, reportRunId, req)
          : undefined
      }
      onDiagramsUpdated={
        isReport && activeReportMsg?.role === "bot"
          ? (diagrams: DiagramInfo[], meta) =>
              applyDiagramsUpdate({
                msgId: activeReportMsg.id,
                runId: activeReportMsg.result?.run_id,
                diagrams,
                meta,
                setMsgs,
                setActiveArtifact,
                setUndoOffer,
                rememberRun,
                showToast,
              })
          : undefined
      }
    />
  );
}
