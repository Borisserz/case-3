/** Persistent desk generation & styling settings (isolated from App.tsx). */

import { useCallback, useState } from "react";
import {
  FALLBACK_DECK_PACKS,
  loadDeckStyle,
  saveDeckStyle,
  type DeckStyle,
  type DeckThemePackInfo,
} from "../features/presentation/deckStyle";
import {
  getBrowserStorage,
  readStorage,
  STORAGE_KEYS,
  writeStorage,
} from "../shared/storage";

export function useDeskSettings() {
  const [chartPalette, setChartPaletteState] = useState<string>(() => {
    return (
      readStorage(STORAGE_KEYS.chartPalette, getBrowserStorage("local")) ||
      "atelier"
    );
  });
  const [maxCharts, setMaxCharts] = useState(5);
  const [maxDiagrams, setMaxDiagrams] = useState(5);
  const [maxDiagramsCap, setMaxDiagramsCap] = useState(5);
  const [maxImages, setMaxImages] = useState(2);
  const [targetSlides, setTargetSlidesState] = useState(() => {
    const raw = readStorage(
      STORAGE_KEYS.slidesTarget,
      getBrowserStorage("local"),
    );
    const n = raw ? Number(raw) : NaN;
    if (Number.isFinite(n) && n >= 6 && n <= 24) return Math.round(n);
    return 12;
  });
  const forbidCharts = false;
  /** Photos on by default; health may raise budget / confirm Image API. */
  const [forbidImages, setForbidImages] = useState(false);
  const dryRun = false;

  const [deckStyle, setDeckStyle] = useState<DeckStyle>(() => loadDeckStyle());
  const [deckPacks, setDeckPacks] =
    useState<DeckThemePackInfo[]>(FALLBACK_DECK_PACKS);

  const updateTargetSlides = useCallback((n: number) => {
    const next = Math.max(6, Math.min(24, Math.round(Number(n)) || 12));
    setTargetSlidesState(next);
    writeStorage(
      STORAGE_KEYS.slidesTarget,
      String(next),
      getBrowserStorage("local"),
    );
  }, []);

  const updateChartPalette = useCallback((palette: string) => {
    setChartPaletteState(palette);
    writeStorage(
      STORAGE_KEYS.chartPalette,
      palette,
      getBrowserStorage("local"),
    );
  }, []);

  const persistDeckStyle = useCallback((next: DeckStyle) => {
    setDeckStyle(next);
    saveDeckStyle(next);
  }, []);

  return {
    chartPalette,
    updateChartPalette,
    maxCharts,
    setMaxCharts,
    maxDiagrams,
    setMaxDiagrams,
    maxDiagramsCap,
    setMaxDiagramsCap,
    maxImages,
    setMaxImages,
    targetSlides,
    updateTargetSlides,
    forbidCharts,
    forbidImages,
    setForbidImages,
    dryRun,
    deckStyle,
    setDeckStyle,
    persistDeckStyle,
    deckPacks,
    setDeckPacks,
  };
}
