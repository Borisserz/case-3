/** Stimulsoft BI dashboard modal + phrase routing session (out of App shell). */

import {
  useCallback,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { dashboardApi } from "../api/endpoints";
import { FEATURES } from "../config/features";
import {
  attachCaptureMarkdowns,
  captureWarning,
  dashboardCardFromSource,
  DASHBOARD_SHOT_TOAST,
  isDashboardSource,
  matchDashboardFile,
  phraseMiss,
  phrasePlan,
  phraseRoute,
  removeShotAt,
  shotsSource,
  shotsTitle,
  withShots,
  type DashboardCard,
} from "../domain/dashboardCapture";
import type { Msg, SourceDraft } from "../domain/liberTypes";
import { uid } from "../domain/runHelpers";
import { ensureSourceParts } from "../domain/sourcePack";

type Deps = {
  chat: string;
  file: File | null;
  sourceDraft: SourceDraft | null;
  msgs: Msg[];
  setChat: Dispatch<SetStateAction<string>>;
  setFile: Dispatch<SetStateAction<File | null>>;
  setSourceDraft: Dispatch<SetStateAction<SourceDraft | null>>;
  setPlaqueDismissed: Dispatch<SetStateAction<boolean>>;
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
  setMsgsRouted: Dispatch<SetStateAction<Msg[]>>;
  showToast: (message: string, ms?: number, tone?: "default" | "warn") => void;
  send: (override?: string) => Promise<void>;
};

export function useDashboardSession({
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
}: Deps) {
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [dashboardRead, setDashboardRead] = useState<{
    title: string;
    text: string;
  } | null>(null);
  const [phraseViewer, setPhraseViewer] = useState<string | null>(null);
  const activeCardId = useRef<string | null>(null);
  const cardsRef = useRef<Map<string, DashboardCard>>(new Map());

  const closeDashboardRead = useCallback(() => setDashboardRead(null), []);

  const openDashboardRead = useCallback((title: string, text: string) => {
    const body = text.trim();
    if (!body) return;
    setDashboardRead({ title: title.trim() || "Данные дашборда", text: body });
  }, []);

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
  }, [setFile, setMsgs, setPlaqueDismissed, setSourceDraft, showToast]);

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

  const openDashboardCard = useCallback(
    (id: string) => {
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
            const listed = await dashboardApi.list();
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
          const res = await dashboardApi.open(mrt);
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
    },
    [msgs, openDashboardRead, putCard],
  );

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

  const removeActiveShot = useCallback(
    (index: number) => {
      const id = activeCardId.current;
      const card = id ? cardsRef.current.get(id) : undefined;
      if (!id || !card) return;
      putCard(id, removeShotAt(card, index));
    },
    [putCard],
  );

  const setActiveViewer = useCallback(
    (url: string, mrt: string) => {
      const id = activeCardId.current;
      const card = id ? cardsRef.current.get(id) : undefined;
      if (!id || !card) return;
      putCard(id, { ...card, viewer: url, mrt: mrt || card.mrt });
    },
    [putCard],
  );

  const sendFromComposer = useCallback(async () => {
    const text = chat.trim();
    const hasAttachedSource = Boolean(
      file ||
        sourceDraft?.text ||
        msgs.some(
          (msg) =>
            msg.role === "bot" && Boolean(msg.result?.run_id || msg.dashboard),
        ),
    );
    const explicitlyWantsDashboard =
      /\b(?:открой|покажи|загрузи|выбери|переключи|сбрось|обнови)\b[^.?!\n]{0,40}\b(?:дашборд|стимул|фильтр)/i.test(
        text,
      ) || /^(?:дашборд|стимул)\b/i.test(text);
    if (
      !FEATURES.enableBi ||
      !text ||
      dashboardOpen ||
      (hasAttachedSource && !explicitlyWantsDashboard)
    ) {
      void send();
      return;
    }
    const userId = uid();
    const botId = uid();
    setMsgsRouted((list) => [
      ...list,
      { id: userId, role: "user", text },
      { id: botId, role: "bot", text: "", pending: true, waitLabel: "Отвечаю…" },
    ]);
    setChat("");
    let body: unknown = null;
    let ok = false;
    try {
      const res = await dashboardApi.phrase(text);
      body = await res.json().catch(() => null);
      ok = res.ok;
    } catch {
      setMsgsRouted((list) =>
        list.filter((msg) => msg.id !== userId && msg.id !== botId),
      );
      void send(text);
      return;
    }
    const route = phraseRoute(ok, body);
    if (route === "send") {
      setMsgsRouted((list) =>
        list.filter((msg) => msg.id !== userId && msg.id !== botId),
      );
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
      setMsgsRouted((list) =>
        list.filter((msg) => msg.id !== userId && msg.id !== botId),
      );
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

  const openCardMsg = msgs.find(
    (msg) => msg.id === activeCardId.current && msg.role === "bot",
  );
  const openDashboardShots =
    openCardMsg?.role === "bot" ? openCardMsg.dashboard?.shots || [] : [];

  return {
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
  };
}
