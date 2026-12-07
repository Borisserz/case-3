/** Liber Atelier — chat-first desk shell (orchestration only). */

/* premium-home-bust */
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useReducedMotion } from "framer-motion";
import { ArtifactRail } from "../ArtifactRail";
import { ConfirmProvider } from "../ConfirmModal";
import { ChatComposer } from "../ChatComposer";
import { DashboardPickModal } from "../DashboardPickModal";
import { DashboardReadModal } from "../DashboardReadModal";
import { SourceReadModal } from "../SourceReadModal";
import {
  captureWarning,
  dashboardCardFromSource,
  DASHBOARD_SHOT_TOAST,
  isDashboardSource,
  matchDashboardFile,
  phraseMiss,
  phrasePlan,
  phraseRoute,
  attachCaptureMarkdowns,
  removeShotAt,
  shotsSource,
  shotsTitle,
  withShots,
  type DashboardCard,
} from "../domain/dashboardCapture";
import {
  composerPlaques,
  dropSourcePart,
  ensureSourceParts,
  replaceSourcePartText,
  sourceParts,
} from "../domain/sourcePack";
import { docsForSourceModal } from "../domain/sourceRead";
import { isExternalFileDrag, leftDropRoot } from "../domain/fileDrag";
import { uid } from "../domain/runHelpers";
import { loadOpenChat } from "../domain/openChat";
import { carriedArtifactId, memoryStripLine } from "../domain/memoryStrip";
import { ChatMessages } from "../ChatMessages";
import { ChartsQa } from "../lazyChartsQa";
import { IconHelp, IconPanelRight } from "../icons";
import { useLiberEdits } from "./useLiberEdits";
import { useMakePresentation } from "./useMakePresentation";
import { useResumeFailedRun } from "./useResumeFailedRun";
import { useLiberRun } from "./useLiberRun";
import {
  FALLBACK_PALETTES,
  FALLBACK_TYPES,
} from "../domain/liberConstants";
import { type LiberWorkMode } from "../domain/liberModes";
import {
  appendBotThinking,
  imageChipFromHealth,
  paradeHintFromHealth,
  stageLabel,
} from "../domain/runHelpers";
import type {
  Health,
  Msg,
  PaletteInfo,
  SourceAttachment,
  SourceDraft,
} from "../domain/liberTypes";
import { useArtifactHost } from "./useArtifactHost";
import { useDeskBootstrap } from "./useDeskBootstrap";
import { useChatChrome } from "./useChatChrome";
import { useReportSession } from "./useReportSession";
import { useSourceIngest } from "./useSourceIngest";
import { useStopGeneration } from "./useStopGeneration";
import { useLiberToast } from "./useLiberToast";
import { LiberToastBar } from "./LiberToastBar";
import { applyDiagramsUpdate } from "./applyDiagramsUpdate";
import { useBrowseDuringGenerate } from "./useBrowseDuringGenerate";
import { useReportHistory } from "./useReportHistory";
import { DeckStyleSheet } from "../DeckStyleSheet";
import {
  loadDeckStyle,
  saveDeckStyle,
  type DeckStyle,
  type DeckThemePackInfo,
  FALLBACK_DECK_PACKS,
} from "../deckStyle";
import { starterPromptForStructure } from "../deckTemplates";
import { HelpModal } from "../HelpModal";
import { SettingsModal } from "../SettingsModal";
import { Sidebar } from "../Sidebar";
import { useLiberDevPreviews } from "../useLiberDevPreviews";

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  // Chart type/style/title: model + ChartEditSheet (not Settings).
  const [chartPalette, setChartPalette] = useState<string>(() => {
    try {
      return localStorage.getItem("liber.chartPalette.v1") || "atelier";
    } catch {
      return "atelier";
    }
  });
  const [maxCharts, setMaxCharts] = useState(5);
  const [maxDiagrams, setMaxDiagrams] = useState(5);
  const [maxDiagramsCap, setMaxDiagramsCap] = useState(5);
  const [maxImages, setMaxImages] = useState(2);
  const [targetSlides, setTargetSlides] = useState(() => {
    try {
      const n = Number(localStorage.getItem("liber.slidesTarget.v1"));
      if (Number.isFinite(n) && n >= 6 && n <= 24) return Math.round(n);
    } catch {
      /* ignore */
    }
    return 12;
  });
  const forbidCharts = false;
  /** Photos on by default; health may raise budget / confirm Image API. */
  const [forbidImages, setForbidImages] = useState(false);
  const dryRun = false;
  const [chat, setChat] = useState("");
  /** Liber-attached photos for document figure slots. */
  const [attachPhotos, setAttachPhotos] = useState<File[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  /** Stop pressed — waiting for meta cancelled. */
  const [stopping, setStopping] = useState(false);
  const [editBusy, setEditBusy] = useState<{
    msgId: string;
    figureId: string;
  } | null>(null);
  /** Keeps fail message until success / cancel / new submit. */
  const [editError, setEditError] = useState<{
    msgId: string;
    figureId: string;
    message: string;
  } | null>(null);
  const { toast, toastTone, setToast, showToast } = useLiberToast();
  const [databaseOn, setDatabaseOn] = useState(false);
  const [databaseBusy, setDatabaseBusy] = useState(false);
  const onDatabaseToggle = useCallback(async () => {
    if (databaseOn) {
      setDatabaseOn(false);
      return;
    }
    if (databaseBusy) return;
    setDatabaseBusy(true);
    try {
      const res = await fetch("/api/database/health");
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean };
      if (res.ok && body.ok) {
        setDatabaseOn(true);
        showToast("Подключено к базе", 2200);
      } else {
        setDatabaseOn(false);
        showToast("База недоступна", 3200, "warn");
      }
    } catch {
      setDatabaseOn(false);
      showToast("База недоступна", 3200, "warn");
    } finally {
      setDatabaseBusy(false);
    }
  }, [databaseBusy, databaseOn, showToast]);
  /** B21 / session stack: undo after Liber edit */
  const [undoOffer, setUndoOffer] = useState<{
    msgId: string;
    runId: string;
  } | null>(null);
  const undoBusyRef = useRef(false);
  const [editHistory, setEditHistory] = useState({
    canUndo: false,
    canRedo: false,
    depth: 0,
  });
  const [reportEditMode, setReportEditMode] = useState(false);
  const [deckDocsDirty, setDeckDocsDirty] = useState(false);
  const [downloadsPulseMsgId, setDownloadsPulseMsgId] = useState<string | null>(
    null,
  );
  const [deckStyle, setDeckStyle] = useState<DeckStyle>(() => loadDeckStyle());
  const [deckStyleOpen, setDeckStyleOpen] = useState(false);
  const [workMode, setWorkMode] = useState<LiberWorkMode>(null);
  /** Julius chat rename — column head only; seeded then → preview.title */
  const [chatTitle, setChatTitle] = useState<string | null>(null);
  const [deckApplyHint, setDeckApplyHint] = useState<string | null>(null);
  const [deckPacks, setDeckPacks] =
    useState<DeckThemePackInfo[]>(FALLBACK_DECK_PACKS);
  const [, setHasStoredReport] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // history / folders / sidebar → useReportHistory (below, after busy)
  /** Text of attached .txt/.md for Source tab / plaque. */
  const [sourceDraft, setSourceDraft] = useState<SourceDraft | null>(null);
  const [plaqueDismissed, setPlaqueDismissed] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [dashboardRead, setDashboardRead] = useState<{
    title: string;
    text: string;
  } | null>(null);
  const [sourceReadDocs, setSourceReadDocs] = useState<
    SourceAttachment[] | null
  >(null);
  const [sourceReadAt, setSourceReadAt] = useState(0);
  const [sourceReadLive, setSourceReadLive] = useState(false);
  const closeSourceRead = useCallback(() => setSourceReadDocs(null), []);
  const closeDashboardRead = useCallback(() => setDashboardRead(null), []);
  const [phraseViewer, setPhraseViewer] = useState<string | null>(null);
  const activeCardId = useRef<string | null>(null);
  const cardsRef = useRef<Map<string, DashboardCard>>(new Map());
  const chatRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const stickBottom = useRef(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  /** Active pipeline/slides run for Stop → POST /cancel. */
  const activeRunIdRef = useRef<string | null>(null);
  const cancelRequestedRef = useRef(false);
  const pendingBotIdRef = useRef<string | null>(null);

  const {
    activeArtifact,
    setActiveArtifact,
    narrowRail,
    railWidthPct,
    setRailWidthPct,
    railExiting,
    setRailExiting,
    railCollapsed,
    setRailCollapsed,
    railLayout,
    railArtifact,
    openReportArtifact,
    openDiagramArtifact,
    openPresentationArtifact,
    openDeckSlidesArtifact,
    openFilmFrame,
    openUserPhoto,
    openIntentArtifact,
    closeArtifact,
    finishArtifactClose,
    reopenRail,
    setArtifactTab,
    selectDiagram,
  } = useArtifactHost({ msgs, activeRunIdRef });

  const resetSurfaceForHistory = useCallback(() => {
    setReportEditMode(false);
    setActiveArtifact(null);
    setRailCollapsed(false);
    setRailExiting(false);
    setFile(null);
    setPlaqueDismissed(false);
  }, [setActiveArtifact, setRailCollapsed, setRailExiting]);

  const {
    generatingHeadId,
    browsingAway,
    awayHint,
    setMsgsRouted,
    setChatTitleRouted,
    openReportArtifactRouted,
    getLiveMsgs,
    markGenerating,
    updateGeneratingHead,
    clearGenerating,
    parkBeforeLeave,
    tryRestoreLiveChat,
    onViewingChat,
    jumpToGenerating,
  } = useBrowseDuringGenerate({
    msgs,
    setMsgs,
    chatTitle,
    setChatTitle,
    sourceDraft,
    setSourceDraft,
    showToast,
    openReportArtifact,
    setActiveArtifact,
    setRailExiting,
    setRailCollapsed,
  });

  const setBusyRouted = useCallback<typeof setBusy>(
    (update) => {
      setBusy((prev) => {
        const next = typeof update === "function" ? update(prev) : update;
        if (next === prev) return prev;
        // Sync refs immediately so a fast history click can park the live chat.
        if (next) markGenerating(loadOpenChat());
        else clearGenerating();
        return next;
      });
    },
    [clearGenerating, markGenerating],
  );

  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    history,
    folders,
    historyHasMore,
    historyLoadingMore,
    loadMoreHistory,
    rememberRun,
    openHistoryItem,
    onTogglePin,
    onMoveToFolder,
    onCreateFolder,
    onRenameFolder,
    onDeleteFolder,
    deleteChat,
  } = useReportHistory({
    busy,
    // Hydrate the visible desk only — never the parked generating session.
    setMsgs,
    setChatTitle,
    showToast,
    openReportArtifact,
    onResetSurface: resetSurfaceForHistory,
    onRestoreSource: setSourceDraft,
    onParkBeforeLeave: parkBeforeLeave,
    tryRestoreLiveChat,
    onViewingChat,
    onRememberTitle: (title) => setChatTitleRouted(title),
  });

  const rememberRunLive = useCallback(
    (result: Parameters<typeof rememberRun>[0]) => {
      if (result.run_id) updateGeneratingHead(result.run_id);
      rememberRun(result);
    },
    [rememberRun, updateGeneratingHead],
  );

  const memoryLine = useMemo(() => {
    let turn = 0;
    let section = "";
    for (const msg of msgs) {
      if (msg.role !== "bot" || !msg.result || msg.result.isolated) continue;
      if (typeof msg.result.turn_count === "number") turn = msg.result.turn_count;
      if (typeof msg.result.memory_section === "string") {
        section = msg.result.memory_section;
      }
    }
    const documents = sourceDraft?.parts?.length || (sourceDraft?.text?.trim() ? 1 : 0);
    return memoryStripLine({ documents, section, turn });
  }, [msgs, sourceDraft]);

  const catalog = useMemo(() => {
    const fromApi = health?.chart_types?.filter(Boolean);
    return fromApi && fromApi.length > 0 ? fromApi : [...FALLBACK_TYPES];
  }, [health]);

  const reduceMotion = useReducedMotion();

  const palettes = useMemo<PaletteInfo[]>(() => {
    if (health?.chart_palettes?.length) return health.chart_palettes;
    return FALLBACK_PALETTES;
  }, [health]);

  useDeskBootstrap({
    setHealth,
    setMaxCharts,
    setMaxDiagrams,
    setMaxDiagramsCap,
    setMaxImages,
    setForbidImages,
    setDeckPacks,
  });

  const { showScrollBottom, scrollToBottom } = useChatChrome({
    chatTitle,
    msgs,
    chat,
    messagesRef,
    bottomRef,
    chatRef,
    stickBottom,
    setHasStoredReport,
  });

  useLiberDevPreviews({
    setMsgs,
    setBusy,
    setSourceDraft,
    setActiveArtifact,
  });

  const {
    editFigure,
    recolorCharts,
    uploadFigure,
    deleteFigure,
    editImage,
    editTable,
    editParagraph,
    insertParagraph,
    editHeading,
    insertHeading,
    editTitle,
    editList,
    undoLastEdit,
    undoEdit,
    redoEdit,
    clearEditHistory,
    discardEdits,
    finishEditSession,
  } =
    useLiberEdits({
      setMsgs,
      rememberRun,
      setEditBusy,
      setEditError,
      setUndoOffer,
      setToast,
      setDownloadsPulseMsgId,
      setEditHistory,
      undoOffer,
      undoBusyRef,
    });
  const [finishEditBusy, setFinishEditBusy] = useState(false);


  const stopGeneration = useStopGeneration({
    stopping,
    setStopping,
    setBusy: setBusyRouted,
    setMsgs: setMsgsRouted,
    cancelRequestedRef,
    activeRunIdRef,
    pendingBotIdRef,
  });

  const makePresentation = useMakePresentation({
    deckStyle,
    setMsgs: setMsgsRouted,
    setBusy: setBusyRouted,
    setRailExiting,
    setRailCollapsed,
    setActiveArtifact,
    setDownloadsPulseMsgId,
    cancelRequestedRef,
    activeRunIdRef,
    pendingBotIdRef,
  });


  const { startNewReport: startNewReportBase } = useReportSession({
    setMsgs,
    setChatTitle,
    setChat,
    setFile,
    setSourceDraft,
    setAttachPhotos,
    setRailExiting,
    setRailCollapsed,
    setActiveArtifact,
    setPlaqueDismissed,
    setEditError,
    chatRef,
  });

  const startNewReport = useCallback(
    (options?: { keepSource?: boolean; carryRunId?: string }) => {
      onViewingChat("");
      startNewReportBase(options);
    },
    [onViewingChat, startNewReportBase],
  );

  const resumeFailedRun = useResumeFailedRun({
    busy,
    setBusy: setBusyRouted,
    setStopping,
    setMsgs: setMsgsRouted,
    setChatTitle: setChatTitleRouted,
    setHasStoredReport,
    cancelRequestedRef,
    activeRunIdRef,
    rememberRun: rememberRunLive,
    openReportArtifact: openReportArtifactRouted,
  });

  const paradeHint = paradeHintFromHealth(health);
  const imageChip = imageChipFromHealth(health);

  const canSend = useMemo(() => {
    if (busy) return false;
    const hasSource = Boolean(file) || Boolean(sourceDraft?.text);
    const chatTrim = chat.trim();
    // Any scale brief is fine — do not gate presentation/diagram on Source length.
    return hasSource || chatTrim.length > 0;
  }, [file, busy, chat, sourceDraft]);

  const send = useLiberRun({
    composer: {
      canSend,
      chat,
      sourceDraft,
      file,
      attachPhotos,
      forbidCharts,
      forbidImages,
      maxCharts,
      maxImages,
      maxDiagrams,
      targetSlides,
      dryRun,
      workMode,
      deckStyle,
      chartPalette,
      databaseOn,
      chatRef,
      setChat,
      setChatTitle: setChatTitleRouted,
      setFile,
      setSourceDraft,
      setPlaqueDismissed,
      setAttachPhotos,
    },
    desk: {
      health,
      imageChip,
      msgs,
      setMsgs: setMsgsRouted,
      getLiveMsgs,
      setBusy: setBusyRouted,
      setStopping,
      setHasStoredReport,
      setToast,
      setDeckApplyHint,
      setRailExiting,
      setRailCollapsed,
      setActiveArtifact,
    },
    runRefs: {
      cancelRequestedRef,
      activeRunIdRef,
      pendingBotIdRef,
      rememberRun: rememberRunLive,
      openReportArtifact: openReportArtifactRouted,
      openDiagramArtifact,
      makePresentation,
    },
  });

  const putCard = useCallback(
    (id: string, card: DashboardCard) => {
      cardsRef.current.set(id, card);
      setMsgs((list) =>
        list.map((msg) =>
          msg.id === id && msg.role === "bot" ? { ...msg, dashboard: card } : msg,
        ),
      );
    },
    [setMsgs],
  );

  const closeDashboard = useCallback(() => {
    setDashboardOpen(false);
    const id = activeCardId.current;
    if (!id) return;
    const card = cardsRef.current.get(id);
    if (!card) return;
    if (!card.shots.length) {
      cardsRef.current.delete(id);
      setMsgs((list) =>
        list.filter(
          (msg) => !(msg.id === id && msg.role === "bot" && !msg.text.trim()),
        ),
      );
      return;
    }
    if (!card.shots.some((shot) => shot.markdown.trim())) return;
    setSourceDraft((current) => {
      const next = attachCaptureMarkdowns(
        ensureSourceParts(current),
        card.shots.map((shot) => ({ name: shot.name, markdown: shot.markdown })),
      );
      const rejected = next.rejected;
      const added = card.shots.length;
      queueMicrotask(() =>
        showToast(
          rejected
            ? "Лимит — 5 документов. Открепите один, чтобы добавить новый."
            : `Данные прикреплены (${added} экр.) — напишите вопрос или выберите действие`,
          rejected ? 5200 : 3200,
          rejected ? "warn" : "default",
        ),
      );
      return next.draft;
    });
    setFile(null);
    setPlaqueDismissed(false);
  }, [setFile, setMsgs, setSourceDraft, showToast]);

  const onDashboardShot = useCallback(
    (docs: { name: string; markdown: string; warnings?: string[] }[]) => {
      const id = activeCardId.current;
      if (!id) return;
      const card = cardsRef.current.get(id);
      if (!card) return;
      const next = withShots(card, docs);
      cardsRef.current.set(id, next);
      setMsgs((list) => {
        if (!list.some((msg) => msg.id === id)) {
          return [...list, { id, role: "bot", text: "", dashboard: next }];
        }
        return list.map((msg) =>
          msg.id === id && msg.role === "bot" ? { ...msg, dashboard: next } : msg,
        );
      });
      const note = captureWarning(docs);
      showToast(note || DASHBOARD_SHOT_TOAST, note ? 5000 : 2800);
    },
    [setMsgs, showToast],
  );

  const openDashboardRead = useCallback((title: string, text: string) => {
    const body = text.trim();
    if (!body) return;
    setDashboardRead({ title: title.trim() || "Данные дашборда", text: body });
  }, []);

  const openAttached = useCallback(
    (draft: SourceDraft | SourceAttachment) => {
      if (isDashboardSource(draft.text || "")) {
        openDashboardRead(draft.title || draft.fileName || "Данные дашборда", draft.text);
        return;
      }
      setSourceReadLive(false);
      setSourceReadAt(0);
      setSourceReadDocs(docsForSourceModal(draft));
    },
    [openDashboardRead],
  );

  const saveSourceRead = useCallback(
    (index: number, text: string) => {
      const current = sourceReadDocs?.[index];
      if (!current) return;
      const nextText = text.replace(/\r\n/g, "\n");
      const parts = sourceDraft ? sourceParts(sourceDraft) : [];
      let partIndex = sourceReadLive && parts[index] ? index : -1;
      if (partIndex < 0) {
        partIndex = parts.findIndex(
          (part) =>
            (current.ingestId && part.ingestId === current.ingestId) ||
            (part.name === (current.fileName || current.title) &&
              part.text === current.text),
        );
      }
      if (partIndex < 0) {
        partIndex = parts.findIndex((part) =>
          current.ingestId
            ? part.ingestId === current.ingestId
            : part.name === (current.fileName || current.title),
        );
      }
      if (sourceDraft && partIndex >= 0) {
        setSourceDraft(replaceSourcePartText(sourceDraft, partIndex, nextText));
        showToast("Текст документа обновлён", 2000);
      } else {
        showToast("Текст в сообщении обновлён", 2200);
      }
      setSourceReadDocs((docs) =>
        docs
          ? docs.map((doc, i) =>
              i === index ? { ...doc, text: nextText, sourceEdited: true } : doc,
            )
          : docs,
      );
      const same = (doc: SourceAttachment) =>
        (current.ingestId && doc.ingestId === current.ingestId) ||
        ((doc.fileName || doc.title) === (current.fileName || current.title) &&
          doc.text === current.text);
      setMsgs((list) =>
        list.map((msg) => {
          if (msg.role !== "user") return msg;
          let changed = false;
          const attachments = msg.attachments?.map((doc) => {
            if (!same(doc)) return doc;
            changed = true;
            return { ...doc, text: nextText, sourceEdited: true as const };
          });
          const attachment =
            msg.attachment && same(msg.attachment)
              ? { ...msg.attachment, text: nextText, sourceEdited: true as const }
              : msg.attachment;
          if (msg.attachment && attachment !== msg.attachment) changed = true;
          if (!changed) return msg;
          return { ...msg, attachments, attachment };
        }),
      );
    },
    [setMsgs, showToast, sourceDraft, sourceReadDocs, sourceReadLive],
  );

  const openDashboardCard = useCallback((id: string) => {
    const found = msgs.find((msg) => msg.id === id && msg.role === "bot");
    const fromMsg = found?.role === "bot" ? found.dashboard : undefined;
    const card = cardsRef.current.get(id) || fromMsg;
    if (!card) return;
    cardsRef.current.set(id, card);
    activeCardId.current = id;
    if (card.viewer.includes("/open")) {
      setPhraseViewer(card.viewer);
      setDashboardOpen(true);
      return;
    }
    const saved = card.shots.filter((shot) => shot.markdown.trim());
    if (saved.length && !(card.mrt || "").trim()) {
      openDashboardRead(shotsTitle(saved), shotsSource(saved));
      return;
    }
    const known = (card.mrt || "").trim();
    void (async () => {
      let mrt = known;
      if (!mrt) {
        try {
          const listed = await fetch("/api/dashboard/dashboards");
          const body = listed.ok ? await listed.json() : null;
          const rows = Array.isArray(body?.dashboards) ? body.dashboards : [];
          mrt = matchDashboardFile(card.shots, rows);
        } catch {
          mrt = "";
        }
      }
      if (!mrt) {
        setPhraseViewer(null);
        setDashboardOpen(true);
        return;
      }
      try {
        const res = await fetch("/api/dashboard/open", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mrt }),
        });
        const opened = res.ok ? await res.json() : null;
        const viewer = typeof opened?.viewer === "string" ? opened.viewer : "";
        if (!viewer.includes("/open")) {
          setPhraseViewer(null);
          setDashboardOpen(true);
          return;
        }
        putCard(id, { ...card, mrt, viewer });
        setPhraseViewer(viewer);
        setDashboardOpen(true);
      } catch {
        setPhraseViewer(null);
        setDashboardOpen(true);
      }
    })();
  }, [msgs, putCard]);

  const openFreshDashboard = useCallback(() => {
    const id = uid();
    const existing =
      sourceDraft?.text && isDashboardSource(sourceDraft.text)
        ? dashboardCardFromSource(sourceDraft.text)
        : null;
    const card: DashboardCard = existing
      ? { ...existing, viewer: "" }
      : {
          viewer: "",
          filters: {},
          shots: [],
          analyzed: 0,
        };
    cardsRef.current.set(id, card);
    activeCardId.current = id;
    setPhraseViewer(null);
    setDashboardOpen(true);
  }, [sourceDraft]);

  const sendFromComposer = useCallback(async () => {
    const text = chat.trim();
    const hasAttachedSource = Boolean(
      file ||
        sourceDraft?.text ||
        msgs.some(
          (msg) => msg.role === "bot" && Boolean(msg.result?.run_id || msg.dashboard),
        ),
    );
    const explicitlyWantsDashboard =
      /\b(?:открой|покажи|загрузи|выбери|переключи|сбрось|обнови)\b[^.?!\n]{0,40}\b(?:дашборд|стимул|фильтр)/i.test(
        text,
      ) || /^(?:дашборд|стимул)\b/i.test(text);
    if (!text || dashboardOpen || (hasAttachedSource && !explicitlyWantsDashboard)) {
      void send();
      return;
    }
    const userId = uid();
    const botId = uid();
    // Same setter as send() — phrase rollback + send must chain on React state.
    setMsgsRouted((list) => [
      ...list,
      { id: userId, role: "user", text },
      { id: botId, role: "bot", text: "", pending: true, waitLabel: "Отвечаю…" },
    ]);
    setChat("");
    let body: unknown = null;
    let ok = false;
    try {
      const res = await fetch("/api/dashboard/phrase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      body = await res.json().catch(() => null);
      ok = res.ok;
    } catch {
      setMsgsRouted((list) => list.filter((msg) => msg.id !== userId && msg.id !== botId));
      void send(text);
      return;
    }
    const route = phraseRoute(ok, body);
    if (route === "send") {
      setMsgsRouted((list) => list.filter((msg) => msg.id !== userId && msg.id !== botId));
      void send(text);
      return;
    }
    const missed = phraseMiss(body);
    if (missed) {
      setMsgsRouted((list) =>
        list.map((msg) =>
          msg.id === botId && msg.role === "bot"
            ? { ...msg, pending: false, waitLabel: undefined, text: missed }
            : msg,
        ),
      );
      return;
    }
    const plan = phrasePlan(body);
    if (!plan) {
      setMsgsRouted((list) => list.filter((msg) => msg.id !== userId && msg.id !== botId));
      void send(text);
      return;
    }
    const card: DashboardCard = {
      viewer: plan.viewer,
      ...(plan.mrt ? { mrt: plan.mrt } : {}),
      filters: plan.filters,
      shots: [],
      analyzed: 0,
    };
    cardsRef.current.set(botId, card);
    setMsgsRouted((list) =>
      list.map((msg) =>
        msg.id === botId && msg.role === "bot"
          ? {
              ...msg,
              pending: false,
              waitLabel: undefined,
              text: plan.reply,
              dashboard: card,
            }
          : msg,
      ),
    );
  }, [chat, dashboardOpen, file, msgs, send, setChat, setMsgsRouted, sourceDraft?.text]);

  const { capturePastedSource, ingestFiles, onDrop } = useSourceIngest({
    setFile,
    setSourceDraft,
    setPlaqueDismissed,
    setDeckApplyHint,
    setAttachPhotos,
    setForbidImages,
    setMaxImages,
    setDrag,
    showToast,
  });

  // Drop overlay used to stick after Esc / window leave / in-app slide drags:
  // dragover set `drag`, but dragleave only cleared when target===root.
  useEffect(() => {
    if (!drag) return;
    let lastOver = performance.now();
    const markOver = () => {
      lastOver = performance.now();
    };
    const clear = () => setDrag(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") clear();
    };
    // No dragover ≈ half a second → overlay is stuck; clear without reload.
    const watchdog = window.setInterval(() => {
      if (performance.now() - lastOver > 500) clear();
    }, 250);
    window.addEventListener("dragover", markOver, true);
    window.addEventListener("dragend", clear, true);
    window.addEventListener("drop", clear, true);
    window.addEventListener("blur", clear);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(watchdog);
      window.removeEventListener("dragover", markOver, true);
      window.removeEventListener("dragend", clear, true);
      window.removeEventListener("drop", clear, true);
      window.removeEventListener("blur", clear);
      window.removeEventListener("keydown", onKey);
    };
  }, [drag]);

  const plaques =
    sourceDraft && !plaqueDismissed ? composerPlaques(sourceDraft) : [];
  const openCardMsg = msgs.find(
    (msg) => msg.id === activeCardId.current && msg.role === "bot",
  );
  const openDashboardShots =
    openCardMsg?.role === "bot" ? openCardMsg.dashboard?.shots.length || 0 : 0;

  const pendingBot = msgs.find((m) => m.role === "bot" && m.pending);
  const thinkingLabel =
    pendingBot && pendingBot.role === "bot"
      ? stageLabel(
          pendingBot.pendingStage,
          pendingBot.pendingDetail,
          pendingBot.thinkingMode || "report",
        )
      : undefined;

  // Micro-beats while a stage dwells — more varied phrases in the fold
  useEffect(() => {
    if (!busy || !pendingBot || pendingBot.role !== "bot") return;
    const id = pendingBot.id;
    const t = window.setInterval(() => {
      setMsgs((list) =>
        list.map((msg) => {
          if (msg.id !== id || msg.role !== "bot" || !msg.pending) return msg;
          return appendBotThinking(
            msg,
            msg.pendingStage,
            msg.pendingDetail,
            true,
          );
        }),
      );
    }, 3200);
    return () => window.clearInterval(t);
  }, [
    busy,
    pendingBot && pendingBot.role === "bot" ? pendingBot.id : null,
    pendingBot && pendingBot.role === "bot" ? pendingBot.pendingStage : null,
    pendingBot && pendingBot.role === "bot" ? pendingBot.pendingDetail : null,
  ]);

  // Use railArtifact (not activeArtifact) so preview stays mounted while closing.
  const activeReportMsg =
    railArtifact?.kind === "report"
      ? msgs.find(
          (m) =>
            m.id === railArtifact.msgId && m.role === "bot" && m.result,
        )
      : null;
  const activeReport =
    activeReportMsg && activeReportMsg.role === "bot" && activeReportMsg.result
      ? activeReportMsg.result
      : null;
  useEffect(() => {
    setDeckDocsDirty(false);
  }, [activeReport?.run_id]);

  const railSourceText =
    activeArtifact?.kind === "source" || activeArtifact?.kind === "intent"
      ? activeArtifact.text
      : sourceDraft?.text ?? null;
  const railSourceTitle =
    activeArtifact?.kind === "source" || activeArtifact?.kind === "intent"
      ? activeArtifact.title
      : sourceDraft?.title ?? null;
  /** User files for this report. Office originals become a card, not a PDF page. */
  const reportSourceDocs = useMemo((): SourceAttachment[] => {
    if (railArtifact?.kind !== "report") return [];
    const idx = msgs.findIndex((m) => m.id === railArtifact.msgId);
    const startIdx = idx >= 0 ? idx - 1 : msgs.length - 1;
    for (let i = startIdx; i >= 0; i--) {
      const m = msgs[i];
      if (m.role !== "user") continue;
      if (m.attachments?.length) return m.attachments;
      if (m.attachment) return [m.attachment];
    }
    return [];
  }, [railArtifact, msgs]);
  const reportSourceAttachment = reportSourceDocs[0] ?? null;

  // Visual QA all chart types: http://127.0.0.1:5173/?preview=charts-qa
  if (/preview=charts-qa/.test(window.location.search)) {
    return (
      <Suspense fallback={<div className="app chat-app">Charts QA…</div>}>
        <ChartsQa />
      </Suspense>
    );
  }

  return (
    <ConfirmProvider>
      <div
        className={`app chat-app${drag ? " is-drag" : ""}${railLayout && !narrowRail ? " has-rail" : ""}`}
      onDragOver={(e) => {
        if (e.target instanceof Element && e.target.closest(".stimul-modal")) {
          return;
        }
        if (!isExternalFileDrag(e.dataTransfer)) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (leftDropRoot(e.currentTarget, e.relatedTarget)) setDrag(false);
      }}
      onDrop={(e) => {
        setDrag(false);
        if (e.target instanceof Element && e.target.closest(".stimul-modal")) {
          return;
        }
        onDrop(e);
      }}
    >
      <LiberToastBar
        toast={toast}
        toastTone={toastTone}
        undoOffer={reportEditMode ? null : undoOffer}
        onUndo={() => void undoLastEdit()}
      />

      <div className="app-shell">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed((c) => !c)}
          imageChipLabel={imageChip.label}
          imageChipOk={imageChip.ok}
          imageChipHint={imageChip.hint}
          history={history}
          folders={folders}
          onNew={() => {
            startNewReport();
            setWorkMode(null);
            setDeckApplyHint(null);
          }}
          onOpenHistory={(item) => {
            setWorkMode(null);
            setDeckApplyHint(null);
            openHistoryItem(item);
          }}
          onTogglePin={onTogglePin}
          onMoveToFolder={onMoveToFolder}
          onCreateFolder={onCreateFolder}
          onRenameFolder={onRenameFolder}
          onDeleteFolder={onDeleteFolder}
          onDeleteChat={(runId) => {
            const wasOpen = loadOpenChat() === runId;
            void deleteChat(runId).then((ok) => {
              if (!ok || !wasOpen) return;
              startNewReport();
              setWorkMode(null);
              setDeckApplyHint(null);
            });
          }}
          onSettings={() => setSettingsOpen(true)}
          busy={busy}
          generatingRunId={generatingHeadId}
          hasMoreHistory={historyHasMore}
          historyLoadingMore={historyLoadingMore}
          onLoadMoreHistory={() => {
            void loadMoreHistory();
          }}
        />

        <div className="shell-column">
          <main className="main chat-main">
            <div
              className={`desk-split${railLayout && !narrowRail ? " is-open" : ""}`}
            >
              <div
                className={`desk chat-desk${msgs.length === 0 ? " is-empty-home" : ""}`}
              >
                <button
                  type="button"
                  className="chat-help-btn"
                  title="Как пользоваться"
                  aria-label="Как пользоваться Inspectra"
                  onClick={() => setHelpOpen(true)}
                >
                  <IconHelp size={18} />
                </button>
                <ChatMessages
                  msgs={msgs}
                  reduceMotion={reduceMotion}
                  sessionTitle={chatTitle}
                  thinkingLabel={thinkingLabel}
                  workMode={workMode}
                  downloadsPulseMsgId={downloadsPulseMsgId}
                  messagesRef={messagesRef}
                  bottomRef={bottomRef}
                  onOpenSource={openAttached}
                  onReadDashboard={(card) =>
                    openDashboardRead(shotsTitle(card.shots), shotsSource(card.shots))
                  }
                  onOpenIntent={openIntentArtifact}
                  onOpenReport={openReportArtifact}
                  onOpenDiagram={openDiagramArtifact}
                  onOpenPresentation={openPresentationArtifact}
                  onOpenDeckSlides={openDeckSlidesArtifact}
                  onMakePresentation={(msgId, result) => {
                    void makePresentation(msgId, result);
                  }}
                  onOpenFilm={(msgId, frame) => openFilmFrame(msgId, frame)}
                  onOpenPhoto={openUserPhoto}
                  onResumeRun={resumeFailedRun}
                  onOpenDashboardCard={openDashboardCard}
                  onRefineVisual={(preview) => {
                    const isDia =
                      preview.kind === "diagram" || preview.id.startsWith("dia_");
                    const prefix = isDia
                      ? "Доработай схему: "
                      : "Доработай график: ";
                    setWorkMode(null);
                    setChat((cur) => (cur.trim() ? cur : prefix));
                    window.requestAnimationFrame(() => chatRef.current?.focus());
                  }}
                  onNewChat={(kind) => {
                    startNewReport({
                      keepSource: kind === "documents",
                      carryRunId: kind === "documents" ? carriedArtifactId(msgs) : "",
                    });
                    setWorkMode(null);
                    setDeckApplyHint(null);
                  }}
                  deckDownloadsBlockedMsgId={
                    deckDocsDirty && activeReportMsg?.role === "bot"
                      ? activeReportMsg.id
                      : null
                  }
                />

                {showScrollBottom ? (
                  <div className="scroll-bottom-slot">
                    <button
                      type="button"
                      className="scroll-bottom-btn"
                      onClick={scrollToBottom}
                      aria-label="Прокрутить вниз"
                      title="Прокрутить вниз"
                    >
                      ↓ Вниз
                    </button>
                  </div>
                ) : null}

                <ChatComposer
                  busy={busy}
                  stopping={stopping}
                  canSend={canSend}
                  onStop={browsingAway ? undefined : stopGeneration}
                  awayHint={awayHint}
                  onJumpToGenerating={
                    browsingAway ? jumpToGenerating : undefined
                  }
                  chat={chat}
                  attachPhotos={attachPhotos}
                  onPreviewPhoto={openUserPhoto}
                  plaques={plaques}
                  sourceDraft={sourceDraft}
                  file={file}
                  chatRef={chatRef}
                  fileRef={fileRef}
                  photoRef={photoRef}
                  workMode={workMode}
                  onWorkMode={(mode) => {
                    setWorkMode(mode);
                    if (mode !== "presentation") setDeckApplyHint(null);
                  }}
                  showModes={msgs.length === 0 && !busy}
                  memoryLine={memoryLine}
                  showPackPresets={
                    msgs.length === 0 &&
                    !busy &&
                    workMode === "presentation"
                  }
                  showDeckStyleBtn={
                    !busy &&
                    workMode === "presentation"
                  }
                  deckStyle={deckStyle}
                  deckPacks={deckPacks}
                  deckApplyHint={deckApplyHint}
                  onDismissDeckApplyHint={() => setDeckApplyHint(null)}
                  onUseDeckTemplate={(next, meta) => {
                    setDeckStyle(next);
                    saveDeckStyle(next);
                    const prompt =
                      meta.starterPrompt ||
                      starterPromptForStructure(next.structureId);
                    const chatEmpty = !chat.trim();
                    if (chatEmpty) {
                      setChat(prompt);
                    }
                    setDeckApplyHint(null);
                    showToast(
                      chatEmpty
                        ? `Шаблон «${meta.title}» — правьте текст и отправьте`
                        : `Шаблон «${meta.title}» · стиль применён, текст в чате не трогали`,
                    );
                    window.setTimeout(() => {
                      const el = chatRef.current;
                      if (!el) return;
                      el.focus();
                      if (chatEmpty) {
                        el.style.height = "auto";
                        el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
                      }
                    }, 0);
                  }}
                  onOpenDeckStyle={() => setDeckStyleOpen(true)}
                  deckStyleOpen={deckStyleOpen}
                  onChatChange={setChat}
                  onPasteCapture={capturePastedSource}
                  onSend={() => void sendFromComposer()}
                  databaseOn={databaseOn}
                  databaseBusy={databaseBusy}
                  onDatabaseToggle={() => void onDatabaseToggle()}
                  onIngestFiles={ingestFiles}
                  onRemovePhoto={(i) =>
                    setAttachPhotos((list) => list.filter((_, j) => j !== i))
                  }
                  onOpenPlaque={(index) => {
                    if (!sourceDraft) return;
                    const packed = ensureSourceParts(sourceDraft) ?? sourceDraft;
                    if (!sourceParts(packed)[index]) return;
                    setSourceReadLive(true);
                    setSourceReadAt(index);
                    setSourceReadDocs(docsForSourceModal(packed));
                  }}
                  onDismissPlaque={(index) => {
                    if (!sourceDraft) return;
                    const next = dropSourcePart(sourceDraft, index);
                    setSourceDraft(next);
                    if (!next) setFile(null);
                    showToast(next ? "Документ убран" : "Источник убран", 2000);
                  }}
                  onPickStarter={(prompt) => {
                    setChat(prompt);
                    chatRef.current?.focus();
                  }}
                  onOpenDashboard={openFreshDashboard}
                />
                {dashboardOpen ? (
                  <DashboardPickModal
                    onClose={closeDashboard}
                    onShot={onDashboardShot}
                    shotCount={openDashboardShots}
                    shots={
                      activeCardId.current
                        ? cardsRef.current.get(activeCardId.current)?.shots || []
                        : []
                    }
                    onRemoveShot={(index) => {
                      const id = activeCardId.current;
                      const card = id ? cardsRef.current.get(id) : undefined;
                      if (!id || !card) return;
                      putCard(id, removeShotAt(card, index));
                    }}
                    viewerUrl={phraseViewer}
                    onOpened={(url, mrt) => {
                      const id = activeCardId.current;
                      const card = id ? cardsRef.current.get(id) : undefined;
                      if (!id || !card) return;
                      putCard(id, { ...card, viewer: url, mrt: mrt || card.mrt });
                    }}
                  />
                ) : null}
              </div>

              {railArtifact && (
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
                          if (!activeReportMsg || activeReportMsg.role !== "bot")
                            return;
                          const mid = activeReportMsg.id;
                          setMsgs((m) =>
                            m.map((msg) => {
                              if (msg.id !== mid || msg.role !== "bot" || !msg.result)
                                return msg;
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
                                  ...(extras?.diagrams
                                    ? { diagrams: extras.diagrams }
                                    : {}),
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
                onOpenSourceDoc={(docs, index) => {
                  setSourceReadLive(false);
                  setSourceReadAt(index);
                  setSourceReadDocs(docs);
                }}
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
                catalogTypes={catalog}
                defaultPalette={chartPalette}
                editingFigureId={
                  railArtifact.kind === "report" &&
                  editBusy?.msgId === railArtifact.msgId
                    ? editBusy.figureId
                    : null
                }
                editError={
                  railArtifact.kind === "report" &&
                  editError?.msgId === railArtifact.msgId
                    ? editError.message
                    : null
                }
                editErrorFigureId={
                  railArtifact.kind === "report" &&
                  editError?.msgId === railArtifact.msgId
                    ? editError.figureId
                    : null
                }
                downloadsPulse={
                  railArtifact.kind === "report" &&
                  downloadsPulseMsgId === railArtifact.msgId
                }
                narrow={narrowRail}
                widthPct={railWidthPct}
                onWidthChange={setRailWidthPct}
                onTab={setArtifactTab}
                onSelectDiagram={
                  railArtifact.kind === "report" ? selectDiagram : undefined
                }
                deckDownloadsBlocked={deckDocsDirty}
                onDeckDownloadsBlockedChange={setDeckDocsDirty}
                makingPresentation={
                  activeReport?.slides_status === "queued" ||
                  activeReport?.slides_status === "running" ||
                  activeReport?.slides_status === "starting"
                }
                onClose={closeArtifact}
                onEditCancel={() => {
                  if (
                    railArtifact.kind === "report" &&
                    editError?.msgId === railArtifact.msgId
                  ) {
                    setEditError(null);
                  }
                }}
                onEditFigure={
                  railArtifact.kind === "report" && activeReport
                    ? (req) =>
                        editFigure(
                          railArtifact.msgId,
                          activeReport.run_id,
                          req,
                        )
                    : undefined
                }
                onRecolorCharts={
                  railArtifact.kind === "report" && activeReport
                    ? (palette) =>
                        recolorCharts(
                          railArtifact.msgId,
                          activeReport.run_id,
                          palette,
                        )
                    : undefined
                }
                onEditImage={
                  railArtifact.kind === "report" && activeReport
                    ? (req) =>
                        editImage(
                          railArtifact.msgId,
                          activeReport.run_id,
                          req,
                        )
                    : undefined
                }
                onUploadFigure={
                  railArtifact.kind === "report" &&
                  activeReport &&
                  activeReport.run_id
                    ? (figureId, file, caption) =>
                        uploadFigure(
                          railArtifact.msgId,
                          activeReport.run_id,
                          figureId,
                          file,
                          caption,
                        )
                    : undefined
                }
                onDeleteFigure={
                  railArtifact.kind === "report" &&
                  activeReport &&
                  activeReport.run_id
                    ? (figureId) =>
                        deleteFigure(
                          railArtifact.msgId,
                          activeReport.run_id,
                          figureId,
                        )
                    : undefined
                }
                onEditTable={
                  railArtifact.kind === "report" &&
                  activeReport &&
                  activeReport.run_id
                    ? (req) =>
                        editTable(
                          railArtifact.msgId,
                          activeReport.run_id,
                          req,
                        )
                    : undefined
                }
                onEditParagraph={
                  railArtifact.kind === "report" &&
                  activeReport &&
                  activeReport.run_id
                    ? (req) =>
                        editParagraph(
                          railArtifact.msgId,
                          activeReport.run_id,
                          req,
                        )
                    : undefined
                }
                onInsertParagraph={
                  railArtifact.kind === "report" &&
                  activeReport &&
                  activeReport.run_id
                    ? (req) =>
                        insertParagraph(
                          railArtifact.msgId,
                          activeReport.run_id,
                          req,
                        )
                    : undefined
                }
                onInsertHeading={
                  railArtifact.kind === "report" &&
                  activeReport &&
                  activeReport.run_id
                    ? (req) =>
                        insertHeading(
                          railArtifact.msgId,
                          activeReport.run_id,
                          req,
                        )
                    : undefined
                }
                onEditHeading={
                  railArtifact.kind === "report" &&
                  activeReport &&
                  activeReport.run_id
                    ? (req) =>
                        editHeading(
                          railArtifact.msgId,
                          activeReport.run_id,
                          req,
                        )
                    : undefined
                }
                onEditTitle={
                  railArtifact.kind === "report" &&
                  activeReport &&
                  activeReport.run_id
                    ? (text) =>
                        editTitle(
                          railArtifact.msgId,
                          activeReport.run_id,
                          text,
                        )
                    : undefined
                }
                editHistory={editHistory}
                onHistoryUndo={
                  railArtifact.kind === "report" && activeReport?.run_id
                    ? () =>
                        undoEdit(railArtifact.msgId, activeReport.run_id)
                    : undefined
                }
                onHistoryRedo={
                  railArtifact.kind === "report" && activeReport?.run_id
                    ? () =>
                        redoEdit(railArtifact.msgId, activeReport.run_id)
                    : undefined
                }
                onClearEditHistory={
                  activeReport?.run_id
                    ? () => clearEditHistory(activeReport.run_id)
                    : undefined
                }
                onEditHistory={setEditHistory}
                reportEditMode={reportEditMode}
                finishReportEditBusy={finishEditBusy}
                onReportEditModeChange={setReportEditMode}
                onFinishReportEdit={
                  railArtifact.kind === "report" && activeReport?.run_id
                    ? async () => {
                        setFinishEditBusy(true);
                        try {
                          const ok = await finishEditSession(
                            railArtifact.msgId,
                            activeReport.run_id,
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
                  railArtifact.kind === "report" && activeReport?.run_id
                    ? () =>
                        discardEdits(railArtifact.msgId, activeReport.run_id)
                    : undefined
                }
                onEditList={
                  railArtifact.kind === "report" &&
                  activeReport &&
                  activeReport.run_id
                    ? (req) =>
                        editList(
                          railArtifact.msgId,
                          activeReport.run_id,
                          req,
                        )
                    : undefined
                }
                onDiagramsUpdated={
                  railArtifact.kind === "report" &&
                  activeReportMsg?.role === "bot"
                    ? (diagrams, meta) =>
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
              )}
              {railCollapsed && !railArtifact && !narrowRail ? (
                <button
                  type="button"
                  className="artifact-rail-stub"
                  aria-label="Развернуть панель"
                  title="Развернуть панель"
                  onClick={reopenRail}
                >
                  <IconPanelRight size={16} />
                </button>
              ) : null}
            </div>
          </main>
        </div>
      </div>

      <DeckStyleSheet
        open={deckStyleOpen}
        style={deckStyle}
        packs={deckPacks}
        withTemplates={msgs.length > 0}
        onChange={setDeckStyle}
        onClose={() => setDeckStyleOpen(false)}
        onSave={(s) => {
          setDeckStyle(s);
          saveDeckStyle(s);
          showToast("Стиль презентации сохранён", 2200);
        }}
      />

      {dashboardRead ? (
        <DashboardReadModal
          title={dashboardRead.title}
          text={dashboardRead.text}
          onClose={closeDashboardRead}
        />
      ) : null}

      {sourceReadDocs?.length ? (
        <SourceReadModal
          docs={sourceReadDocs}
          startIndex={sourceReadAt}
          onClose={closeSourceRead}
          onSave={saveSourceRead}
        />
      ) : null}

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        maxCharts={maxCharts}
        onMaxCharts={setMaxCharts}
        maxImages={maxImages}
        onMaxImages={setMaxImages}
        maxDiagrams={maxDiagrams}
        onMaxDiagrams={setMaxDiagrams}
        maxDiagramsCap={maxDiagramsCap}
        targetSlides={targetSlides}
        onTargetSlides={(n) => {
          const next = Math.max(6, Math.min(24, Math.round(Number(n)) || 12));
          setTargetSlides(next);
          try {
            localStorage.setItem("liber.slidesTarget.v1", String(next));
          } catch {
            /* ignore */
          }
        }}
        palettes={palettes}
        chartPalette={chartPalette}
        onChartPalette={(p) => {
          setChartPalette(p);
          try {
            localStorage.setItem("liber.chartPalette.v1", p);
          } catch {
            /* ignore */
          }
        }}
        health={health}
        paradeHint={
          health?.vision_ok && health?.docker_ok
            ? `Готово: ${paradeHint}`
            : `Сейчас: ${paradeHint}`
        }
      />
    </div>
  </ConfirmProvider>
  );
}
