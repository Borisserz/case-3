/** Environment feature flags (safe when evaluated in Node test runtime). */

function readEnv(): Record<string, string | undefined> {
  const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
  const proc = (
    globalThis as { process?: { env?: Record<string, string | undefined> } }
  ).process;
  const procEnv = proc?.env;
  return {
    ...(metaEnv && typeof metaEnv === "object" ? metaEnv : {}),
    ...(procEnv && typeof procEnv === "object" ? procEnv : {}),
  };
}

function flagOn(raw: string | undefined, defaultValue = false): boolean {
  if (raw == null || raw === "") return defaultValue;
  return raw === "1" || raw.toLowerCase() === "true";
}

const env = readEnv();
const mockChat = flagOn(env.VITE_MOCK_CHAT, false);

export const FEATURES = {
  apiBaseUrl: (env.VITE_API_BASE_URL || "").trim().replace(/\/+$/, ""),
  mockChat,
  enableAuth: flagOn(env.VITE_ENABLE_AUTH, !mockChat),
  enableBi: flagOn(env.VITE_ENABLE_BI, false),
  enableDb: flagOn(env.VITE_ENABLE_DB, false),
  enablePresentations: env.VITE_ENABLE_PRESENTATIONS !== "0",
  dashboardViewerUrl: (env.VITE_DASHBOARD_VIEWER_URL || "").trim(),
} as const;
