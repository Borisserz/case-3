/** Which chat the desk should show after a reload. */

import {
  getBrowserStorage,
  readStorage,
  readStorageJson,
  removeStorage,
  STORAGE_KEYS,
  writeStorage,
} from "../shared/storage";

const KEY = STORAGE_KEYS.openChat;
const FRESH = STORAGE_KEYS.chatFresh;
const LAST = STORAGE_KEYS.lastReport;

function sessionRunId(): string {
  const parsed = readStorageJson<{ run_id?: string }>(
    LAST,
    {},
    getBrowserStorage("session"),
  );
  return (parsed.run_id || "").trim();
}

export function rememberOpenChat(runId: string): void {
  const id = runId.trim();
  if (!id) return;
  writeStorage(KEY, id, getBrowserStorage("local"));
  removeStorage(FRESH, getBrowserStorage("session"));
}

export function clearOpenChat(): void {
  removeStorage(KEY, getBrowserStorage("local"));
  writeStorage(FRESH, "1", getBrowserStorage("session"));
}

export function loadOpenChat(): string {
  if (readStorage(FRESH, getBrowserStorage("session")) === "1") {
    return "";
  }
  const saved = (readStorage(KEY, getBrowserStorage("local")) || "").trim();
  if (saved) return saved;
  return sessionRunId();
}
