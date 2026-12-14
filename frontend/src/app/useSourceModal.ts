/** Attached-source modal state & editor save handler (out of App shell). */

import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { isDashboardSource } from "../domain/dashboardCapture";
import type { Msg, SourceAttachment, SourceDraft } from "../domain/liberTypes";
import {
  ensureSourceParts,
  replaceSourcePartText,
  sourceParts,
} from "../domain/sourcePack";
import { docsForSourceModal } from "../domain/sourceRead";

type Deps = {
  sourceDraft: SourceDraft | null;
  setSourceDraft: Dispatch<SetStateAction<SourceDraft | null>>;
  setMsgs: Dispatch<SetStateAction<Msg[]>>;
  showToast: (message: string, ms?: number, tone?: "default" | "warn") => void;
  onOpenDashboardText: (title: string, text: string) => void;
};

export function useSourceModal({
  sourceDraft,
  setSourceDraft,
  setMsgs,
  showToast,
  onOpenDashboardText,
}: Deps) {
  const [sourceReadDocs, setSourceReadDocs] = useState<SourceAttachment[] | null>(
    null,
  );
  const [sourceReadAt, setSourceReadAt] = useState(0);
  const [sourceReadLive, setSourceReadLive] = useState(false);

  const closeSourceRead = useCallback(() => setSourceReadDocs(null), []);

  const openAttached = useCallback(
    (draft: SourceDraft | SourceAttachment) => {
      if (isDashboardSource(draft.text || "")) {
        onOpenDashboardText(
          draft.title || draft.fileName || "Данные дашборда",
          draft.text,
        );
        return;
      }
      setSourceReadLive(false);
      setSourceReadAt(0);
      setSourceReadDocs(docsForSourceModal(draft));
    },
    [onOpenDashboardText],
  );

  const openPlaque = useCallback(
    (index: number) => {
      if (!sourceDraft) return;
      const packed = ensureSourceParts(sourceDraft) ?? sourceDraft;
      if (!sourceParts(packed)[index]) return;
      setSourceReadLive(true);
      setSourceReadAt(index);
      setSourceReadDocs(docsForSourceModal(packed));
    },
    [sourceDraft],
  );

  const openFromRail = useCallback((docs: SourceAttachment[], index: number) => {
    setSourceReadLive(false);
    setSourceReadAt(index);
    setSourceReadDocs(docs);
  }, []);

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
    [setMsgs, setSourceDraft, showToast, sourceDraft, sourceReadDocs, sourceReadLive],
  );

  return {
    sourceReadDocs,
    sourceReadAt,
    openAttached,
    openPlaque,
    openFromRail,
    saveSourceRead,
    closeSourceRead,
  };
}
