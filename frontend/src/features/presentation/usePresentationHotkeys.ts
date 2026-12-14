/** Keyboard shortcuts & slide navigation hotkeys for PresentationPane. */

import { useEffect, type Dispatch, type SetStateAction } from "react";
import { shouldIgnoreDeckHotkey } from "../../domain/reportEditMode";

type Deps = {
  full: boolean;
  n: number;
  editing: boolean;
  go: (delta: number) => void;
  setView: Dispatch<SetStateAction<"grid" | "slide">>;
  setFull: Dispatch<SetStateAction<boolean>>;
  setEditing: (on: boolean) => void;
  leaveEdit: () => Promise<void>;
  stopEditing: () => Promise<void>;
  historyUndo: () => Promise<void>;
  historyRedo: () => Promise<void>;
};

export function usePresentationHotkeys({
  full,
  n,
  editing,
  go,
  setView,
  setFull,
  setEditing,
  leaveEdit,
  stopEditing,
  historyUndo,
  historyRedo,
}: Deps): void {
  useEffect(() => {
    if (full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (
          typeof document !== "undefined" &&
          document.activeElement instanceof HTMLElement &&
          (document.activeElement.classList.contains("deck-ed") ||
            document.activeElement.tagName === "INPUT" ||
            document.activeElement.tagName === "TEXTAREA")
        ) {
          document.activeElement.blur();
        }
        return;
      }
      if (e.key === "PageUp" || (e.altKey && e.key === "ArrowLeft")) {
        e.preventDefault();
        go(-1);
        return;
      }
      if (e.key === "PageDown" || (e.altKey && e.key === "ArrowRight")) {
        e.preventDefault();
        go(1);
        return;
      }
      if (
        editing &&
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        (e.code === "KeyZ" || e.key.toLowerCase() === "z")
      ) {
        e.preventDefault();
        if (
          typeof document !== "undefined" &&
          document.activeElement instanceof HTMLElement &&
          (document.activeElement.classList.contains("deck-ed") ||
            document.activeElement.tagName === "INPUT" ||
            document.activeElement.tagName === "TEXTAREA")
        ) {
          document.activeElement.blur();
        }
        if (e.shiftKey) void historyRedo();
        else void historyUndo();
        return;
      }
      const hasModal =
        typeof document !== "undefined" &&
        Boolean(
          document.querySelector(
            ".modal-backdrop, [role='dialog']:not(.artifact-rail-backdrop)",
          ),
        );
      if (shouldIgnoreDeckHotkey(e.target, hasModal)) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") {
        e.preventDefault();
        go(1);
      }
      if (e.metaKey || e.ctrlKey || e.altKey) {
        // no plain-letter shortcuts with modifiers
      } else if ((e.key === "g" || e.key === "G") && n > 0) {
        setView("grid");
        if (editing) void stopEditing();
        return;
      } else if (e.key === "s" || e.key === "S") {
        setView("slide");
        if (editing) void stopEditing();
        return;
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "f" || e.key === "F")) {
        setFull(true);
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "e" || e.key === "E")) {
        setView("slide");
        if (editing) void leaveEdit();
        else setEditing(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full, go, editing, leaveEdit, stopEditing, historyUndo, historyRedo, setEditing, setFull, setView, n]);
}
