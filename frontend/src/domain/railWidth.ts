/** Persistable Artifact rail width (% of desk-split). */

import {
  getBrowserStorage,
  readStorage,
  STORAGE_KEYS,
  writeStorage,
} from "../shared/storage";

export const RAIL_WIDTH_KEY = STORAGE_KEYS.railWidth;
/** Focused workbench: artifact dominates; chat is the assistant strip. */
export const RAIL_WIDTH_DEFAULT = 62;
export const RAIL_WIDTH_MIN = 40;
/** Allow near-full desk for Source PDF / dense tables. */
export const RAIL_WIDTH_MAX = 82;
/** Keep the chat strip usable while the rail is open. */
export const CHAT_MIN_PX = 280;

export function clampRailWidth(n: number): number {
  return Math.min(RAIL_WIDTH_MAX, Math.max(RAIL_WIDTH_MIN, Math.round(n)));
}

/** Max rail % so the chat column keeps at least CHAT_MIN_PX. */
export function railMaxPctForSplit(splitWidth: number): number {
  if (!(splitWidth > 0) || splitWidth <= CHAT_MIN_PX) return RAIL_WIDTH_MIN;
  return ((splitWidth - CHAT_MIN_PX) / splitWidth) * 100;
}

/** Clamp rail % to [MIN, MAX] and the chat-floor ceiling for this split. */
export function clampRailWidthInSplit(n: number, splitWidth: number): number {
  const floor = RAIL_WIDTH_MIN;
  const ceiling = Math.max(
    floor,
    Math.min(RAIL_WIDTH_MAX, railMaxPctForSplit(splitWidth)),
  );
  return Math.min(ceiling, Math.max(floor, Math.round(n)));
}

export function loadRailWidth(): number {
  const raw = readStorage(RAIL_WIDTH_KEY, getBrowserStorage("local"));
  if (!raw) return RAIL_WIDTH_DEFAULT;
  const n = Number(raw);
  if (!Number.isFinite(n)) return RAIL_WIDTH_DEFAULT;
  // Migrate prior default (55) → focused-workbench default (62).
  if (n === 55) return RAIL_WIDTH_DEFAULT;
  return clampRailWidth(n);
}

export function saveRailWidth(n: number): void {
  writeStorage(
    RAIL_WIDTH_KEY,
    String(clampRailWidth(n)),
    getBrowserStorage("local"),
  );
}
