/** Safe, centralized browser storage helpers (localStorage / sessionStorage). */

export type StorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
};

export const STORAGE_KEYS = {
  chartPalette: "liber.chartPalette.v1",
  slidesTarget: "liber.slidesTarget.v1",
  deckStyle: "liber.deckStyle.v1",
  workspaceId: "liber_workspace_id",
  openChat: "liber-open-chat",
  chatFresh: "liber-chat-fresh",
  reportHistory: "liber-report-history",
  historyFolders: "liber-history-folders",
  lastReport: "liber-last-report",
  railWidth: "liber-rail-width",
  releaseSeen: "liber.releaseSeen",
} as const;

export function getBrowserStorage(
  kind: "local" | "session" = "local",
): StorageLike | null {
  try {
    if (kind === "session") {
      return typeof sessionStorage !== "undefined" ? sessionStorage : null;
    }
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function readStorage(
  key: string,
  storage: Pick<StorageLike, "getItem"> | null = getBrowserStorage("local"),
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(
  key: string,
  value: string,
  storage: Pick<StorageLike, "setItem"> | null = getBrowserStorage("local"),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(
  key: string,
  storage: Pick<StorageLike, "removeItem"> | null = getBrowserStorage("local"),
): boolean {
  if (!storage?.removeItem) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function readStorageJson<T>(
  key: string,
  fallback: T,
  storage: Pick<StorageLike, "getItem"> | null = getBrowserStorage("local"),
): T {
  const raw = readStorage(key, storage);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorageJson(
  key: string,
  value: unknown,
  storage: Pick<StorageLike, "setItem"> | null = getBrowserStorage("local"),
): boolean {
  try {
    return writeStorage(key, JSON.stringify(value), storage);
  } catch {
    return false;
  }
}
