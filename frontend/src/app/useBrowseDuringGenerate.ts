/** Browse other chats while one run is generating (send stays locked). */

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { ActiveArtifact } from "../features/report/ArtifactRail";
import {
  applyMsgs,
  browsingComposerHint,
  isBrowsingAway,
  parkLiveSnapshot,
  routeMsgUpdate,
  shouldRestoreLive,
  shouldSyncViewingToGenerating,
  type LiveChatSnapshot,
} from "../domain/liveChatSession";
import type { Msg, RunResult, SourceDraft } from "../domain/liberTypes";
import { loadOpenChat } from "../domain/openChat";

type Deps = {
  msgs: Msg[];
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
  chatTitle: string | null;
  setChatTitle: Dispatch<SetStateAction<string | null>>;
  sourceDraft: SourceDraft | null;
  setSourceDraft: Dispatch<SetStateAction<SourceDraft | null>>;
  showToast: (message: string, ms?: number) => void;
  openReportArtifact: (msgId: string, result: RunResult) => void;
  setActiveArtifact: Dispatch<SetStateAction<ActiveArtifact | null>>;
  setRailExiting: Dispatch<SetStateAction<boolean>>;
  setRailCollapsed: Dispatch<SetStateAction<boolean>>;
};

export function useBrowseDuringGenerate({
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
}: Deps) {
  const [generatingHeadId, setGeneratingHeadId] = useState<string | null>(null);
  const [viewingHeadId, setViewingHeadId] = useState<string | null>(
    () => loadOpenChat() || null,
  );
  const parkedRef = useRef<LiveChatSnapshot | null>(null);
  const [parkEpoch, setParkEpoch] = useState(0);
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;
  const chatTitleRef = useRef(chatTitle);
  chatTitleRef.current = chatTitle;
  const sourceDraftRef = useRef(sourceDraft);
  sourceDraftRef.current = sourceDraft;
  const generatingRef = useRef(generatingHeadId);
  generatingRef.current = generatingHeadId;
  const viewingRef = useRef(viewingHeadId);
  viewingRef.current = viewingHeadId;

  const away = isBrowsingAway(generatingHeadId, viewingHeadId);

  const getLiveMsgs = useCallback((): Msg[] => {
    const parked = parkedRef.current;
    if (
      isBrowsingAway(generatingRef.current, viewingRef.current) &&
      parked
    ) {
      return parked.msgs;
    }
    return msgsRef.current;
  }, []);

  const setMsgsRouted = useCallback<Dispatch<SetStateAction<Msg[]>>>(
    (update) => {
      const gen = generatingRef.current;
      const view = viewingRef.current;
      const browsing = isBrowsingAway(gen, view);
      if (browsing && parkedRef.current) {
        // Parked transcript is outside React state — patch the snapshot.
        const routed = routeMsgUpdate(
          true,
          msgsRef.current,
          parkedRef.current,
          update,
        );
        if (routed.parked) {
          parkedRef.current = routed.parked;
          setParkEpoch((n) => n + 1);
        }
        return;
      }
      // Chain against React's previous msgs — never msgsRef (stale after
      // phrase-optimistic rollback + send in the same tick).
      setMsgs((prev) => applyMsgs(prev, update));
    },
    [setMsgs],
  );

  const setChatTitleRouted = useCallback<Dispatch<SetStateAction<string | null>>>(
    (update) => {
      const browsing = isBrowsingAway(
        generatingRef.current,
        viewingRef.current,
      );
      const parked = parkedRef.current;
      if (browsing && parked) {
        const next =
          typeof update === "function" ? update(parked.chatTitle) : update;
        parkedRef.current = { ...parked, chatTitle: next };
        setParkEpoch((n) => n + 1);
        return;
      }
      setChatTitle(update);
    },
    [setChatTitle],
  );

  const openReportArtifactRouted = useCallback(
    (msgId: string, result: RunResult) => {
      const browsing = isBrowsingAway(
        generatingRef.current,
        viewingRef.current,
      );
      const parked = parkedRef.current;
      if (browsing && parked) {
        parkedRef.current = {
          ...parked,
          pendingOpen: { msgId, result },
        };
        return;
      }
      openReportArtifact(msgId, result);
    },
    [openReportArtifact],
  );

  const markGenerating = useCallback((headId?: string | null) => {
    const id = (headId || loadOpenChat() || "").trim() || null;
    generatingRef.current = id;
    setGeneratingHeadId(id);
    if (
      id &&
      shouldSyncViewingToGenerating({
        newHeadId: id,
        viewingHeadId: viewingRef.current,
        parked: Boolean(parkedRef.current),
      })
    ) {
      viewingRef.current = id;
      setViewingHeadId(id);
    }
  }, []);

  const updateGeneratingHead = useCallback((headId: string) => {
    const id = headId.trim();
    if (!id) return;
    generatingRef.current = id;
    setGeneratingHeadId(id);
    const parked = parkedRef.current;
    if (parked) {
      parkedRef.current = { ...parked, headId: id };
    }
    // Same desk, new run_id (next turn) must not look like «browse away».
    if (
      shouldSyncViewingToGenerating({
        newHeadId: id,
        viewingHeadId: viewingRef.current,
        parked: Boolean(parked),
      })
    ) {
      viewingRef.current = id;
      setViewingHeadId(id);
    }
  }, []);

  const clearGenerating = useCallback(
    (opts?: { toastTitle?: string | null }) => {
      const wasAway = isBrowsingAway(
        generatingRef.current,
        viewingRef.current,
      );
      const title =
        opts?.toastTitle ||
        parkedRef.current?.chatTitle ||
        chatTitleRef.current;
      generatingRef.current = null;
      setGeneratingHeadId(null);
      if (wasAway) {
        const label = (title || "").trim();
        showToast(
          label ? `Ответ готов · ${label}` : "Ответ готов",
          3200,
        );
      } else {
        parkedRef.current = null;
      }
    },
    [showToast],
  );

  const parkBeforeLeave = useCallback(() => {
    const gen = generatingRef.current;
    const view = viewingRef.current;
    if (!gen || !view || gen !== view) return;
    if (parkedRef.current?.headId === gen) return;
    parkedRef.current = parkLiveSnapshot({
      headId: gen,
      msgs: msgsRef.current,
      chatTitle: chatTitleRef.current,
      sourceDraft: sourceDraftRef.current,
    });
  }, []);

  const tryRestoreLiveChat = useCallback(
    (runId: string) => {
      const parked = parkedRef.current;
      if (!shouldRestoreLive(runId, parked) || !parked) return false;
      setMsgs(parked.msgs);
      setChatTitle(parked.chatTitle);
      setSourceDraft(parked.sourceDraft);
      viewingRef.current = parked.headId;
      setViewingHeadId(parked.headId);
      setRailExiting(false);
      setRailCollapsed(false);
      setActiveArtifact(null);
      const pending = parked.pendingOpen;
      parkedRef.current = null;
      if (pending?.msgId && pending.result) {
        window.requestAnimationFrame(() => {
          openReportArtifact(pending.msgId, pending.result);
        });
      }
      return true;
    },
    [
      openReportArtifact,
      setActiveArtifact,
      setChatTitle,
      setMsgs,
      setRailCollapsed,
      setRailExiting,
      setSourceDraft,
    ],
  );

  const onViewingChat = useCallback((runId: string) => {
    const id = runId.trim() || null;
    viewingRef.current = id;
    setViewingHeadId(id);
  }, []);

  const jumpToGenerating = useCallback(() => {
    const gen = generatingRef.current;
    if (!gen) return;
    if (tryRestoreLiveChat(gen)) return;
    viewingRef.current = gen;
    setViewingHeadId(gen);
  }, [tryRestoreLiveChat]);

  const generatingTitle = useMemo(() => {
    if (!away) return chatTitle;
    return parkedRef.current?.chatTitle || chatTitle;
  }, [away, chatTitle, parkEpoch]);

  const awayHint = browsingComposerHint(away, generatingTitle);

  return {
    generatingHeadId,
    viewingHeadId,
    browsingAway: away,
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
  };
}
