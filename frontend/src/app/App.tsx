/** Liber Atelier — chat-first desk shell (orchestration only). */

/* premium-home-bust */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useReducedMotion } from "framer-motion";
import { FEATURES } from "../config/features";
import { ChatComposer } from "../features/chat/ChatComposer";
import { DashboardPickModal } from "../features/dashboard/DashboardPickModal";
import { DashboardReadModal } from "../features/dashboard/DashboardReadModal";
import { SourceReadModal } from "../features/report/SourceReadModal";
import { shotsSource, shotsTitle } from "../domain/dashboardCapture";
import { composerPlaques, dropSourcePart } from "../domain/sourcePack";
import { isExternalFileDrag, leftDropRoot } from "../domain/fileDrag";
import { loadOpenChat } from "../domain/openChat";
import { carriedArtifactId, memoryStripLine } from "../domain/memoryStrip";
import { ChatMessages } from "../features/chat/ChatMessages";
import { IconHelp, IconPanelRight } from "../shared/icons";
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
import { useBrowseDuringGenerate } from "./useBrowseDuringGenerate";
import { useReportHistory } from "./useReportHistory";
import { useDatabaseToggle } from "./useDatabaseToggle";
import { useDashboardSession } from "./useDashboardSession";
import { useSourceModal } from "./useSourceModal";
import { useWindowDropWatchdog } from "./useWindowDropWatchdog";
import { ArtifactRailContainer } from "./ArtifactRailContainer";
import { DeckStyleSheet } from "../features/presentation/DeckStyleSheet";
import {
  loadDeckStyle,
  saveDeckStyle,
  type DeckStyle,
  type DeckThemePackInfo,
  FALLBACK_DECK_PACKS,
} from "../features/presentation/deckStyle";
import { starterPromptForStructure } from "../features/presentation/deckTemplates";
import { HelpModal } from "../shared/HelpModal";
import { SettingsModal } from "../shared/SettingsModal";
import { Sidebar } from "../features/chat/Sidebar";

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
  const { databaseOn, databaseBusy, onDatabaseToggle } =
    useDatabaseToggle(showToast);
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

  const {
    dashboardOpen,
    dashboardRead,
    phraseViewer,
    openDashboardShots,
    closeDashboard,
    closeDashboardRead,
    openDashboardRead,
    onDashboardShot,
    openDashboardCard,
    openFreshDashboard,
    removeActiveShot,
    setActiveViewer,
    sendFromComposer,
  } = useDashboardSession({
    chat,
    file,
    sourceDraft,
    msgs,
    setChat,
    setFile,
    setSourceDraft,
    setPlaqueDismissed,
    setMsgs,
    setMsgsRouted,
    showToast,
    send,
  });

  const {
    sourceReadDocs,
    sourceReadAt,
    openAttached,
    openPlaque,
    openFromRail,
    saveSourceRead,
    closeSourceRead,
  } = useSourceModal({
    sourceDraft,
    setSourceDraft,
    setMsgs,
    showToast,
    onOpenDashboardText: openDashboardRead,
  });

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

  useWindowDropWatchdog(drag, setDrag);

  const plaques =
    sourceDraft && !plaqueDismissed ? composerPlaques(sourceDraft) : [];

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

  return (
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
                    FEATURES.enablePresentations &&
                    msgs.length === 0 &&
                    !busy &&
                    workMode === "presentation"
                  }
                  showDeckStyleBtn={
                    FEATURES.enablePresentations &&
                    !busy &&
                    workMode === "presentation"
                  }
                  showPresentationToggle={FEATURES.enablePresentations}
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
                  onDatabaseToggle={
                    FEATURES.enableDb ? () => void onDatabaseToggle() : undefined
                  }
                  onIngestFiles={ingestFiles}
                  onRemovePhoto={(i) =>
                    setAttachPhotos((list) => list.filter((_, j) => j !== i))
                  }
                  onOpenPlaque={openPlaque}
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
                  onOpenDashboard={FEATURES.enableBi ? openFreshDashboard : undefined}
                />
                {FEATURES.enableBi && dashboardOpen ? (
                  <DashboardPickModal
                    onClose={closeDashboard}
                    onShot={onDashboardShot}
                    shotCount={openDashboardShots.length}
                    shots={openDashboardShots}
                    onRemoveShot={removeActiveShot}
                    viewerUrl={phraseViewer}
                    onOpened={setActiveViewer}
                  />
                ) : null}
              </div>

              {railArtifact && (
                <ArtifactRailContainer
                  railArtifact={railArtifact}
                  railExiting={railExiting}
                  finishArtifactClose={finishArtifactClose}
                  activeReportMsg={activeReportMsg}
                  activeReport={activeReport}
                  sourceDraft={sourceDraft}
                  setSourceDraft={setSourceDraft}
                  setActiveArtifact={setActiveArtifact}
                  setMsgs={setMsgs}
                  railSourceText={railSourceText}
                  railSourceTitle={railSourceTitle}
                  reportSourceAttachment={reportSourceAttachment}
                  reportSourceDocs={reportSourceDocs}
                  onOpenSourceDoc={openFromRail}
                  palettes={palettes}
                  catalogTypes={catalog}
                  chartPalette={chartPalette}
                  editBusy={editBusy}
                  editError={editError}
                  setEditError={setEditError}
                  downloadsPulseMsgId={downloadsPulseMsgId}
                  narrowRail={narrowRail}
                  railWidthPct={railWidthPct}
                  setRailWidthPct={setRailWidthPct}
                  setArtifactTab={setArtifactTab}
                  selectDiagram={selectDiagram}
                  deckDocsDirty={deckDocsDirty}
                  setDeckDocsDirty={setDeckDocsDirty}
                  closeArtifact={closeArtifact}
                  editFigure={editFigure}
                  recolorCharts={recolorCharts}
                  editImage={editImage}
                  uploadFigure={uploadFigure}
                  deleteFigure={deleteFigure}
                  editTable={editTable}
                  editParagraph={editParagraph}
                  insertParagraph={insertParagraph}
                  insertHeading={insertHeading}
                  editHeading={editHeading}
                  editTitle={editTitle}
                  editHistory={editHistory}
                  undoEdit={undoEdit}
                  redoEdit={redoEdit}
                  clearEditHistory={clearEditHistory}
                  setEditHistory={setEditHistory}
                  reportEditMode={reportEditMode}
                  finishEditBusy={finishEditBusy}
                  setFinishEditBusy={setFinishEditBusy}
                  setReportEditMode={setReportEditMode}
                  finishEditSession={finishEditSession}
                  discardEdits={discardEdits}
                  editList={editList}
                  setUndoOffer={setUndoOffer}
                  rememberRun={rememberRun}
                  setToast={setToast}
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
          health?.ok && (health.mode === "mock" || health.vision_ok)
            ? `Готово: ${paradeHint}`
            : `Сейчас: ${paradeHint}`
        }
      />
    </div>
  );
}
