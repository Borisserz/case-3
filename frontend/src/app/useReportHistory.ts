/** Sidebar history + folders owner (out of App shell). */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { historyApi, runsApi, slidesApi } from "../api/endpoints";
import { FEATURES } from "../config/features";
import {
  needsSlidesHydrate,
  type SlidesPayload,
} from "../domain/attachSlidesPayload";
import { rememberCarriedRun } from "../domain/carriedRun";
import {
  createFolder,
  deleteFolder,
  fetchHistoryPage,
  HISTORY_PAGE_SIZE,
  hydrateHistoryResult,
  loadFolders,
  loadHistory,
  loadHistoryPayload,
  loadUserTurn,
  mergeServerFolders,
  mergeServerHistory,
  moveHistoryToFolder,
  pushHistory,
  removeHistory,
  renameFolder,
  saveRunPayload,
  syncServerHistory,
  togglePinHistory,
  uploadedPhotoThumbs,
  type HistoryFolder,
  type HistoryItem,
} from "../domain/reportHistory";
import { reportLeadText, reportReadyText, reportTitle, uid } from "../domain/runHelpers";
import { loadOpenChat, rememberOpenChat } from "../domain/openChat";
import {
  artifactRunIds,
  messageHasArtifact,
  messagesFromMemory,
  restoredBotResult,
} from "../domain/priorRun";
import { chatToReopen, historyRailRun } from "../domain/reviseRefresh";
import type { Msg, RunResult, SourceDraft } from "../domain/liberTypes";

async function loadStoredRun(runId: string): Promise<RunResult | null> {
  if (FEATURES.mockChat) {
    return hydrateHistoryResult(loadHistoryPayload(runId), null);
  }
  let remote: RunResult | null = null;
  try {
    const res = await runsApi.status(runId);
    if (res.ok) remote = (await res.json()) as RunResult;
  } catch {
    return null;
  }
  let row = hydrateHistoryResult(null, remote);
  if (!row) return null;
  if (needsSlidesHydrate(row) || row.output_mode === "presentation") {
    try {
      const sr = await slidesApi.get(runId);
      if (sr.ok) {
        row = hydrateHistoryResult(row, null, (await sr.json()) as SlidesPayload) || row;
      }
    } catch {
      /* status payload is enough */
    }
  }
  return row;
}

type Deps = {
  busy: boolean;
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
  setChatTitle: Dispatch<SetStateAction<string | null>>;
  showToast: (message: string, ms?: number) => void;
  openReportArtifact?: (msgId: string, result: RunResult) => void;
  onResetSurface?: () => void;
  onRestoreSource?: (draft: SourceDraft | null) => void;
  /** Park the live generating chat before loading another history row. */
  onParkBeforeLeave?: () => void;
  /** Restore parked live msgs; return true to skip disk/network hydrate. */
  tryRestoreLiveChat?: (runId: string) => boolean;
  /** Track which history head is on screen. */
  onViewingChat?: (runId: string) => void;
  /** Title updates from a live run (may be parked while browsing away). */
  onRememberTitle?: (title: string) => void;
};

export function useReportHistory({
  busy: _busy,
  setMsgs,
  setChatTitle,
  showToast,
  openReportArtifact,
  onResetSurface,
  onRestoreSource,
  onParkBeforeLeave,
  tryRestoreLiveChat,
  onViewingChat,
  onRememberTitle,
}: Deps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());
  const [folders, setFolders] = useState<HistoryFolder[]>(() => loadFolders());
  const [historyReady, setHistoryReady] = useState(false);
  const [historyHasMore, setHistoryHasMore] = useState(true);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const historyNextOffset = useRef(0);
  const historyLoadLock = useRef(false);
  const restored = useRef(false);

  // Same scan a full reload uses. The sidebar used to call this only on mount,
  // so a chat written to disk stayed invisible until the page was opened again.
  const refreshHistory = useCallback(async (mode: "reset" | "soft" = "soft") => {
    if (FEATURES.mockChat) {
      setHistoryHasMore(false);
      return;
    }
    const page = await fetchHistoryPage(0, HISTORY_PAGE_SIZE);
    if (!page) {
      if (mode === "reset") setHistoryHasMore(false);
      return;
    }
    if (page.items.length > 0 || mode === "reset") {
      setHistory((prev) =>
        mode === "reset"
          ? mergeServerHistory([], page.items)
          : mergeServerHistory(prev, page.items),
      );
    }
    if (page.folders.length > 0) {
      setFolders((prev) => mergeServerFolders(prev, page.folders));
    }
    if (mode === "reset") {
      historyNextOffset.current = page.items.length;
      setHistoryHasMore(page.hasMore);
    } else {
      // Soft refresh keeps already-scrolled pages; only grow hasMore from total.
      setHistoryHasMore((prev) => prev || page.hasMore);
      if (historyNextOffset.current < page.items.length) {
        historyNextOffset.current = page.items.length;
      }
    }
  }, []);

  const loadMoreHistory = useCallback(async () => {
    if (!historyHasMore || historyLoadLock.current) return;
    historyLoadLock.current = true;
    setHistoryLoadingMore(true);
    try {
      const page = await fetchHistoryPage(
        historyNextOffset.current,
        HISTORY_PAGE_SIZE,
      );
      if (!page) {
        setHistoryHasMore(false);
        return;
      }
      if (page.items.length) {
        setHistory((prev) => mergeServerHistory(prev, page.items));
        historyNextOffset.current += page.items.length;
      }
      setHistoryHasMore(page.hasMore);
    } finally {
      historyLoadLock.current = false;
      setHistoryLoadingMore(false);
    }
  }, [historyHasMore]);

  useEffect(() => {
    let cancelled = false;
    void refreshHistory("reset").finally(() => {
      if (!cancelled) setHistoryReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshHistory]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void refreshHistory("soft");
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshHistory("soft");
    };
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshHistory]);

  const persistServer = useCallback(
    (items: HistoryItem[], nextFolders: HistoryFolder[]) => {
      if (FEATURES.mockChat) return;
      void syncServerHistory(items, nextFolders).then((result) => {
        if (!result.ok) showToast("История не сохранилась на сервере");
      });
    },
    [showToast],
  );

  const rememberRun = useCallback(
    (result: RunResult) => {
      saveRunPayload(result);
      rememberOpenChat(result.run_id);
      const title = reportTitle(result);
      if (onRememberTitle) onRememberTitle(title);
      else setChatTitle(title);
      const next = pushHistory({
        id: result.run_id,
        title,
        runId: result.run_id,
        savedAt: Date.now(),
        priorRunId: result.prior_run_id || undefined,
      });
      setHistory(next);
      void refreshHistory();
      void persistServer(next, folders);
    },
    [folders, onRememberTitle, persistServer, refreshHistory, setChatTitle],
  );

  const openHistoryItem = useCallback(
    (item: HistoryItem) => {
      // Browse-only while busy: history stays clickable; send/new stay locked.
      if (tryRestoreLiveChat?.(item.runId)) {
        onViewingChat?.(item.runId);
        return;
      }
      onParkBeforeLeave?.();
      onViewingChat?.(item.runId);
      rememberCarriedRun("");
      void (async () => {
        const stored = loadHistoryPayload(item.runId);
        let remote: RunResult | null = null;
        if (!FEATURES.mockChat) {
          try {
            const res = await runsApi.status(item.runId);
            if (res.ok) remote = (await res.json()) as RunResult;
          } catch {
            /* session copy is enough */
          }
        }
        let result = hydrateHistoryResult(stored, remote);
        if (!result) {
          showToast("Отчёт недоступен в этой сессии");
          return;
        }
        if (
          !FEATURES.mockChat &&
          (needsSlidesHydrate(result) ||
            result.output_mode === "presentation")
        ) {
          try {
            const sr = await slidesApi.get(item.runId);
            if (sr.ok) {
              const sp = (await sr.json()) as SlidesPayload;
              result = hydrateHistoryResult(stored, remote, sp) || result;
            }
          } catch {
            /* status payload is enough */
          }
        }
        saveRunPayload(result);
        rememberOpenChat(item.runId);
        const turn = loadUserTurn(item.runId);
        const userText = (turn?.text || result.user_text || "").trim();
        const photos = turn?.photos?.length
          ? turn.photos
          : uploadedPhotoThumbs(result.previews);
        const hasArtifact = Boolean(
          result.preview?.blocks?.length ||
            result.downloads?.pdf ||
            result.downloads?.pptx ||
            result.downloads?.deck_pdf ||
            result.diagrams?.length ||
            result.deck?.slides?.length ||
            result.slide_pngs?.length,
        );
        const hasChat =
          Boolean((result.chat_summary || "").trim()) ||
          result.output_mode === "chat";
        if (!hasArtifact && !hasChat && !userText && !photos.length) {
          showToast("Отчёт недоступен в этой сессии");
          return;
        }
        onResetSurface?.();
        setChatTitle(item.title || reportTitle(result));
        let memory: {
          turns?: Parameters<typeof messagesFromMemory>[0];
          documents?: { name?: string; text?: string }[];
          artifact_run_id?: string;
        } | null = null;
        if (!FEATURES.mockChat) {
          try {
            const mr = await runsApi.memory(item.runId);
            if (mr.ok) memory = await mr.json();
          } catch {
            memory = null;
          }
        }
        let shown = result;
        const railId = historyRailRun(result, memory?.artifact_run_id || "");
        if (railId && railId !== result.run_id) {
          const row = await loadStoredRun(railId);
          if (row) shown = { ...row, chain_head: result.run_id };
        }
        const remembered = messagesFromMemory(memory?.turns || [], uid);
        const byRun = new Map<string, RunResult>();
        if (result.run_id) byRun.set(result.run_id, result);
        if (shown.run_id) byRun.set(shown.run_id, shown);
        const missing = artifactRunIds(remembered).filter((id) => !byRun.has(id));
        await Promise.all(
          missing.map(async (id) => {
            const row = await loadStoredRun(id);
            if (row) byRun.set(row.run_id || id, row);
          }),
        );
        const next: Msg[] = remembered.length
          ? remembered.map((line) =>
              line.role === "user"
                ? {
                    id: line.id,
                    role: "user" as const,
                    text: line.text,
                    photos: line.photos,
                    attachment: line.attachment,
                    attachments: line.attachments,
                  }
                : {
                    id: line.id,
                    role: "bot" as const,
                    text: line.text,
                    lead: line.lead,
                    dashboard: line.dashboard,
                    result: restoredBotResult(line, byRun, result.run_id),
                  },
            )
          : [];
        if (!next.length && (userText || photos.length)) {
          next.push({
            id: uid(),
            role: "user",
            text: userText,
            photos,
          });
        }
        if (!remembered.length && (hasArtifact || hasChat)) {
          const finalText = reportReadyText(result);
          next.push({
            id: uid(),
            role: "bot",
            text: finalText,
            lead: reportLeadText(result, finalText),
            result: shown,
          });
        }
        let botMsgId: string | null = null;
        let openResult: RunResult | null = null;
        for (let i = next.length - 1; i >= 0; i -= 1) {
          const line = next[i];
          if (line.role !== "bot" || !messageHasArtifact(line.result)) continue;
          botMsgId = line.id;
          openResult = line.result ?? null;
          break;
        }
        setMsgs(next);
        onRestoreSource?.(null);
        if (botMsgId && openResult) {
          openReportArtifact?.(botMsgId, openResult);
        }
      })();
    },
    [
      onParkBeforeLeave,
      onResetSurface,
      onRestoreSource,
      onViewingChat,
      openReportArtifact,
      setChatTitle,
      setMsgs,
      showToast,
      tryRestoreLiveChat,
    ],
  );

  useEffect(() => {
    if (!historyReady || restored.current) return;
    restored.current = true;
    if (typeof window !== "undefined" && /preview=/.test(window.location.search)) {
      return;
    }
    const id = chatToReopen(history, loadOpenChat(), false);
    const item = history.find((row) => row.runId === id);
    if (item) openHistoryItem(item);
  }, [history, historyReady, openHistoryItem]);

  const onTogglePin = useCallback(
    (runId: string) => {
      const next = togglePinHistory(runId);
      setHistory(next);
      void persistServer(next, folders);
    },
    [folders, persistServer],
  );

  const onMoveToFolder = useCallback(
    (runId: string, folderId: string | null) => {
      const next = moveHistoryToFolder(runId, folderId);
      setHistory(next);
      void persistServer(next, folders);
    },
    [folders, persistServer],
  );

  const onCreateFolder = useCallback(
    (name: string) => {
      const next = createFolder(name);
      setFolders(next);
      void persistServer(history, next);
    },
    [history, persistServer],
  );

  const onRenameFolder = useCallback(
    (id: string, name: string) => {
      const next = renameFolder(id, name);
      setFolders(next);
      void persistServer(history, next);
    },
    [history, persistServer],
  );

  const deleteChat = useCallback(
    async (runId: string) => {
      if (!FEATURES.mockChat) {
        try {
          const res = await historyApi.hide(runId);
          if (!res.ok) {
            showToast("Чат не удалился");
            return false;
          }
        } catch {
          showToast("Чат не удалился");
          return false;
        }
      }
      setHistory(removeHistory(runId));
      return true;
    },
    [showToast],
  );

  const onDeleteFolder = useCallback(
    (id: string) => {
      const next = deleteFolder(id);
      setFolders(next.folders);
      setHistory(next.history);
      void persistServer(next.history, next.folders);
    },
    [persistServer],
  );

  return {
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
  };
}
