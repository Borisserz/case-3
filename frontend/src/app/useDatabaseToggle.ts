/** Database health toggle hook (out of App shell). */

import { useCallback, useState } from "react";
import { systemApi } from "../api/endpoints";

export function useDatabaseToggle(
  showToast: (message: string, ms?: number, tone?: "default" | "warn") => void,
) {
  const [databaseOn, setDatabaseOn] = useState(false);
  const [databaseBusy, setDatabaseBusy] = useState(false);

  const onDatabaseToggle = useCallback(async () => {
    if (databaseOn) {
      setDatabaseOn(false);
      return;
    }
    if (databaseBusy) return;
    setDatabaseBusy(true);
    try {
      const res = await systemApi.databaseHealth();
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean };
      if (res.ok && body.ok) {
        setDatabaseOn(true);
        showToast("Подключено к базе", 2200);
      } else {
        setDatabaseOn(false);
        showToast("База недоступна", 3200, "warn");
      }
    } catch {
      setDatabaseOn(false);
      showToast("База недоступна", 3200, "warn");
    } finally {
      setDatabaseBusy(false);
    }
  }, [databaseBusy, databaseOn, showToast]);

  return { databaseOn, databaseBusy, onDatabaseToggle };
}
