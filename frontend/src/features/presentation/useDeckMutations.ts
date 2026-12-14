/** Presentation IR, media, structure, and undo/redo mutations (out of PresentationPane). */

import { useCallback, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { diagramsApi, editsApi, slidesApi } from "../../api/endpoints";
import type { ChartEditRequest } from "../report/ChartEditSheet";
import type { ConfirmOptions } from "../../shared/ConfirmModal";
import type { DeckIR, DeckSlide } from "./deckTypes";
import {
  chartNumberEditConfirm,
  numberChangeFromEditError,
} from "../../domain/chartTypeFit";
import { slideIndexForUndoTarget } from "../../domain/deckUndo";
import type { DiagramResult } from "../../domain/liberTypes";
import { parseEditHistory, type EditHistoryDesc } from "../../domain/reportEditMode";
import { addedSlideIndex, retargetSlidePngs } from "../../domain/slideStrip";
import type { ImageEditRequest } from "../report/ImageEditModal";

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

type Deps = {
  runId: string;
  deck: DeckIR | null;
  setDeck: Dispatch<SetStateAction<DeckIR | null>>;
  slidePngs: string[];
  pngById: Record<string, string | null>;
  pngKey: string;
  setPngSession: Dispatch<
    SetStateAction<{ key: string; map: Record<string, string | null> } | null>
  >;
  diagrams: DiagramResult[];
  setDiagrams: Dispatch<SetStateAction<DiagramResult[]>>;
  safeIdx: number;
  setIdx: Dispatch<SetStateAction<number>>;
  setDir: Dispatch<SetStateAction<number>>;
  setView: Dispatch<SetStateAction<"grid" | "slide">>;
  setEditing: (on: boolean) => void;
  setSaving: Dispatch<SetStateAction<boolean>>;
  setSaveFlash: Dispatch<SetStateAction<boolean>>;
  setSaveError: Dispatch<SetStateAction<string | null>>;
  setDocsDirty: Dispatch<SetStateAction<boolean>>;
  dirtyRef: MutableRefObject<boolean>;
  inFlightPatchRef: MutableRefObject<Promise<void> | null>;
  setChartIndex: Dispatch<
    SetStateAction<
      Record<string, { type?: string; palette?: string; style_user?: boolean }>
    >
  >;
  setMediaVersion: Dispatch<SetStateAction<number>>;
  openMediaId: string | null;
  closeMediaSheet: () => void;
  setDiagramError: Dispatch<SetStateAction<string | null>>;
  onDocsDirtyChange?: (dirty: boolean) => void;
  onDeckUpdated?: (
    deck: DeckIR,
    pngs: string[],
    extras?: { downloads?: Record<string, string>; diagrams?: DiagramResult[] },
  ) => void;
  onEditHistory?: (hist: EditHistoryDesc) => void;
  onEditFigure?: (req: ChartEditRequest) => boolean | Promise<boolean>;
  onEditImage?: (req: ImageEditRequest) => boolean | Promise<boolean>;
  confirm: ConfirmFn;
};

export function useDeckMutations({
  runId,
  deck,
  setDeck,
  slidePngs,
  pngById,
  pngKey,
  setPngSession,
  diagrams,
  setDiagrams,
  safeIdx,
  setIdx,
  setDir,
  setView,
  setEditing,
  setSaving,
  setSaveFlash,
  setSaveError,
  setDocsDirty,
  dirtyRef,
  inFlightPatchRef,
  setChartIndex,
  setMediaVersion,
  openMediaId,
  closeMediaSheet,
  setDiagramError,
  onDocsDirtyChange,
  onDeckUpdated,
  onEditHistory,
  onEditFigure,
  onEditImage,
  confirm,
}: Deps) {
  const [imageUploading, setImageUploading] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  const refreshSlidesNow = useCallback(async (): Promise<DeckIR | null> => {
    const g = await slidesApi.get(runId);
    const gBody = await g.json().catch(() => ({}));
    if (!g.ok) return null;
    const pngs = Array.isArray(gBody.slide_pngs)
      ? (gBody.slide_pngs as string[])
      : [];
    const nextDeck =
      gBody.deck && typeof gBody.deck === "object"
        ? (gBody.deck as DeckIR)
        : null;
    if (nextDeck) setDeck(nextDeck);
    if (gBody.charts && typeof gBody.charts === "object") {
      setChartIndex(gBody.charts);
    }
    if (pngs.length || gBody.deck) {
      const dl =
        gBody.downloads && typeof gBody.downloads === "object"
          ? (gBody.downloads as Record<string, string>)
          : undefined;
      onDeckUpdated?.(gBody.deck as DeckIR, pngs, {
        downloads: dl,
        diagrams,
      });
    }
    if (gBody.undo) {
      onEditHistory?.(
        parseEditHistory(
          gBody.undo as Parameters<typeof parseEditHistory>[0],
        ),
      );
    }
    setMediaVersion(Date.now());
    return nextDeck;
  }, [diagrams, onDeckUpdated, onEditHistory, runId, setChartIndex, setDeck, setMediaVersion]);

  const jumpToUndoTarget = useCallback(
    (deckNow: DeckIR | null, target: unknown) => {
      const i = slideIndexForUndoTarget(
        deckNow?.slides,
        typeof target === "string" ? target : "",
      );
      if (i < 0) return;
      setView("slide");
      setDir(i >= safeIdx ? 1 : -1);
      setIdx(i);
    },
    [safeIdx, setDir, setIdx, setView],
  );

  const markDirty = useCallback(() => {
    setDocsDirty(true);
    onDocsDirtyChange?.(true);
  }, [onDocsDirtyChange, setDocsDirty]);

  const postDeckHistory = useCallback(
    async (path: "undo" | "redo") => {
      setSaveError(null);
      try {
        const r = await editsApi.undoOrRedo(runId, path, { rebuild: false });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) {
          throw new Error(
            typeof data.detail === "string" ? data.detail : `${path} ${r.status}`,
          );
        }
        const hist = parseEditHistory(
          data.undo as Parameters<typeof parseEditHistory>[0],
        );
        onEditHistory?.(hist);
        const action = path === "undo" ? data.undone : data.redone;
        const target =
          action && typeof action === "object"
            ? (action as { target?: unknown }).target
            : "";
        if (hist.canUndo || hist.canRedo) {
          dirtyRef.current = true;
          markDirty();
        }
        const next = await refreshSlidesNow();
        jumpToUndoTarget(next, target);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : String(err));
      }
    },
    [dirtyRef, jumpToUndoTarget, markDirty, onEditHistory, refreshSlidesNow, runId, setSaveError],
  );

  const historyUndo = useCallback(async () => {
    await postDeckHistory("undo");
  }, [postDeckHistory]);

  const historyRedo = useCallback(async () => {
    await postDeckHistory("redo");
  }, [postDeckHistory]);

  const waitPatchRebuild = useCallback(
    async (optimisticDeck?: DeckIR) => {
      if (optimisticDeck) setDeck(optimisticDeck);
      let done = false;
      for (let i = 0; i < 120; i++) {
        await new Promise((res) => setTimeout(res, 500));
        const g = await slidesApi.get(runId);
        const gBody = await g.json().catch(() => ({}));
        if (gBody.slides_status === "ok") {
          const pngs = (gBody.slide_pngs as string[]) || [];
          if (gBody.deck) setDeck(gBody.deck as DeckIR);
          const dl =
            gBody.downloads && typeof gBody.downloads === "object"
              ? (gBody.downloads as Record<string, string>)
              : undefined;
          onDeckUpdated?.(gBody.deck as DeckIR, pngs, {
            downloads: dl,
            diagrams,
          });
          setMediaVersion(Date.now());
          setSaveFlash(true);
          window.setTimeout(() => setSaveFlash(false), 1600);
          done = true;
          break;
        }
        if (gBody.slides_status === "cancelled") {
          throw new Error("Остановлено");
        }
        if (gBody.slides_status === "error") {
          throw new Error(
            String(gBody.slides_error || "Не удалось сохранить слайды"),
          );
        }
      }
      if (!done) {
        throw new Error("Сохранение заняло слишком долго — попробуйте ещё раз");
      }
    },
    [diagrams, onDeckUpdated, runId, setDeck, setMediaVersion, setSaveFlash],
  );

  const flushDeckRebuild = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const r = await slidesApi.rebuild(runId);
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(
          typeof body.detail === "string" ? body.detail : `rebuild ${r.status}`,
        );
      }
      await waitPatchRebuild(body.deck as DeckIR | undefined);
      dirtyRef.current = false;
      setDocsDirty(false);
      onDocsDirtyChange?.(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      setSaving(false);
    }
  }, [dirtyRef, onDocsDirtyChange, runId, setDocsDirty, setSaveError, setSaving, waitPatchRebuild]);

  const patchSlides = useCallback(
    async (slides: (Partial<DeckSlide> & { id: string })[]) => {
      setSaveError(null);
      const task = (async () => {
        try {
          const r = await slidesApi.updateIr(runId, { slides }, false);
          const body = await r.json().catch(() => ({}));
          if (!r.ok) {
            throw new Error(
              typeof body.detail === "string" ? body.detail : `patch ${r.status}`,
            );
          }
          if (body.deck) {
            const next = body.deck as DeckIR;
            setDeck(next);
            onDeckUpdated?.(next, slidePngs);
          }
          if (body.undo) {
            onEditHistory?.(
              parseEditHistory(
                body.undo as Parameters<typeof parseEditHistory>[0],
              ),
            );
          }
          dirtyRef.current = true;
          markDirty();
        } catch (err) {
          setSaveError(err instanceof Error ? err.message : String(err));
          await refreshSlidesNow();
        }
      })();
      inFlightPatchRef.current = task;
      await task;
      if (inFlightPatchRef.current === task) {
        inFlightPatchRef.current = null;
      }
    },
    [dirtyRef, inFlightPatchRef, markDirty, onDeckUpdated, onEditHistory, refreshSlidesNow, runId, setDeck, setSaveError, slidePngs],
  );

  const submitChart = useCallback(
    async (req: ChartEditRequest) => {
      if (onEditFigure) {
        const ok = await onEditFigure(req);
        if (ok) {
          setMediaVersion((v) => v + 1);
          await refreshSlidesNow();
          closeMediaSheet();
        }
        return;
      }
      setSaving(true);
      setSaveError(null);
      try {
        let accepted = req.acceptedHtml || "";
        for (let attempt = 0; attempt < 2; attempt++) {
          const res = await editsApi.chartEdit(runId, req.figureId, {
            chart_type: req.chartType,
            palette: req.palette,
            style: req.styleNotes,
            accepted_html: accepted,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            const changed =
              attempt === 0
                ? numberChangeFromEditError({ detail: data.detail })
                : null;
            if (changed) {
              const ask = chartNumberEditConfirm(changed.message);
              const ok = ask ? await confirm(ask) : false;
              if (!ok) return;
              accepted = changed.html;
              continue;
            }
            const detail = data.detail;
            const message =
              typeof detail === "string"
                ? detail
                : detail && typeof detail === "object" && typeof detail.message === "string"
                  ? detail.message
                  : `chart edit ${res.status}`;
            throw new Error(message);
          }
          if (data.undo) {
            onEditHistory?.(
              parseEditHistory(
                data.undo as Parameters<typeof parseEditHistory>[0],
              ),
            );
          }
          setMediaVersion(Date.now());
          await refreshSlidesNow();
          closeMediaSheet();
          return;
        }
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : String(err));
      } finally {
        setSaving(false);
      }
    },
    [closeMediaSheet, confirm, onEditFigure, onEditHistory, refreshSlidesNow, runId, setMediaVersion, setSaveError, setSaving],
  );

  const submitImage = useCallback(
    async (req: ImageEditRequest) => {
      if (onEditImage) {
        const ok = await onEditImage(req);
        if (ok) {
          setMediaVersion((v) => v + 1);
          await refreshSlidesNow();
          closeMediaSheet();
        }
        return;
      }
      setSaving(true);
      setSaveError(null);
      try {
        const res = await editsApi.figureEdit(runId, req.figureId, {
          mode: req.mode,
          prompt: req.prompt,
          caption: req.caption,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            typeof data.detail === "string"
              ? data.detail
              : `image edit ${res.status}`,
          );
        }
        if (data.undo) {
          onEditHistory?.(
            parseEditHistory(
              data.undo as Parameters<typeof parseEditHistory>[0],
            ),
          );
        }
        setMediaVersion(Date.now());
        await refreshSlidesNow();
        closeMediaSheet();
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : String(err));
      } finally {
        setSaving(false);
      }
    },
    [closeMediaSheet, onEditHistory, onEditImage, refreshSlidesNow, runId, setMediaVersion, setSaveError, setSaving],
  );

  const submitImageUpload = useCallback(
    async (file: File, caption?: string) => {
      if (!openMediaId) return;
      setImageUploading(true);
      setImageUploadError(null);
      try {
        const form = new FormData();
        form.append("image", file);
        form.append("file", file);
        if (caption) {
          form.append("caption", caption);
        }
        const res = await editsApi.figureUpload(runId, openMediaId, form);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            typeof data.detail === "string"
              ? data.detail
              : `upload failed (${res.status})`,
          );
        }
        if (data.undo) {
          onEditHistory?.(
            parseEditHistory(
              data.undo as Parameters<typeof parseEditHistory>[0],
            ),
          );
        }
        setMediaVersion(Date.now());
        await refreshSlidesNow();
        closeMediaSheet();
      } catch (err) {
        setImageUploadError(err instanceof Error ? err.message : String(err));
      } finally {
        setImageUploading(false);
      }
    },
    [closeMediaSheet, onEditHistory, openMediaId, refreshSlidesNow, runId, setMediaVersion],
  );

  const saveDiagram = useCallback(
    async (mermaid: string, title: string) => {
      if (!openMediaId) return;
      setSaving(true);
      setDiagramError(null);
      setSaveError(null);
      try {
        const res = await diagramsApi.edit(runId, openMediaId, { mermaid, title });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            typeof data.detail === "string" ? data.detail : `edit ${res.status}`,
          );
        }
        if (data.diagram && typeof data.diagram === "object") {
          const saved = data.diagram as DiagramResult;
          setDiagrams((prev) => {
            const rest = prev.filter((d) => d.id !== saved.id);
            return [...rest, saved];
          });
        }
        if (data.undo) {
          onEditHistory?.(
            parseEditHistory(
              data.undo as Parameters<typeof parseEditHistory>[0],
            ),
          );
        }
        dirtyRef.current = true;
        markDirty();
        closeMediaSheet();
      } catch (err) {
        setDiagramError(err instanceof Error ? err.message : String(err));
      } finally {
        setSaving(false);
      }
    },
    [closeMediaSheet, dirtyRef, markDirty, onEditHistory, openMediaId, runId, setDiagramError, setDiagrams, setSaveError, setSaving],
  );

  const structureOp = useCallback(
    async (payload: {
      op: "reorder" | "duplicate" | "delete" | "insert";
      id?: string;
      order?: string[];
      layout?: string;
    }) => {
      if (!deck?.slides?.length) {
        setSaveError("Нет данных презентации — соберите презентацию");
        return;
      }
      const before = deck.slides;
      setSaveError(null);
      try {
        const r = await slidesApi.updateStructure(runId, payload, false);
        const body = await r.json().catch(() => ({}));
        if (!r.ok) {
          throw new Error(
            typeof body.detail === "string"
              ? body.detail
              : `structure ${r.status}`,
          );
        }
        const next = body.deck as DeckIR | undefined;
        if (next?.slides) {
          setDeck(next);
          setPngSession({
            key: pngKey,
            map: retargetSlidePngs(pngById, before, next.slides, payload.op),
          });
          onDeckUpdated?.(next, slidePngs);
          if (payload.op === "delete") {
            setIdx((i) => Math.min(i, Math.max(0, next.slides.length - 1)));
            setView("slide");
          }
          if (payload.op === "duplicate" || payload.op === "insert") {
            const at = addedSlideIndex(before, next.slides);
            if (at >= 0) {
              setIdx(at);
              setView("slide");
              if (payload.op === "insert") setEditing(true);
            }
          }
        }
        if (body.undo) {
          onEditHistory?.(
            parseEditHistory(
              body.undo as Parameters<typeof parseEditHistory>[0],
            ),
          );
        }
        dirtyRef.current = true;
        markDirty();
      } catch (err) {
        setPngSession(null);
        setSaveError(err instanceof Error ? err.message : String(err));
        await refreshSlidesNow();
      }
    },
    [deck, dirtyRef, markDirty, onDeckUpdated, onEditHistory, pngById, pngKey, refreshSlidesNow, runId, setDeck, setEditing, setIdx, setPngSession, setSaveError, setView, slidePngs],
  );

  return {
    imageUploading,
    imageUploadError,
    setImageUploadError,
    refreshSlidesNow,
    historyUndo,
    historyRedo,
    flushDeckRebuild,
    patchSlides,
    submitChart,
    submitImage,
    submitImageUpload,
    saveDiagram,
    structureOp,
  };
}
