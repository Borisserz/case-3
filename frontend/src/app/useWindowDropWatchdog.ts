/** Watchdog clearing stuck full-window drag overlay. */

import { useEffect, type Dispatch, type SetStateAction } from "react";

export function useWindowDropWatchdog(
  drag: boolean,
  setDrag: Dispatch<SetStateAction<boolean>>,
): void {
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
  }, [drag, setDrag]);
}
