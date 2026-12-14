/** Environment feature flags (safe when evaluated in Node test runtime). */

function readEnv(): Record<string, string | undefined> {
  const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
  if (metaEnv && typeof metaEnv === "object") return metaEnv;
  const proc = (
    globalThis as { process?: { env?: Record<string, string | undefined> } }
  ).process;
  if (proc?.env) return proc.env;
  return {};
}

function flagOn(raw: string | undefined, defaultValue = false): boolean {
  if (raw == null || raw === "") return defaultValue;
  return raw === "1" || raw.toLowerCase() === "true";
}

const env = readEnv();

export const FEATURES = {
  apiBaseUrl: (env.VITE_API_BASE_URL || "").trim().replace(/\/+$/, ""),
  mockChat: flagOn(env.VITE_MOCK_CHAT, false),
  enableBi: flagOn(env.VITE_ENABLE_BI, false),
  enableDb: flagOn(env.VITE_ENABLE_DB, false),
  enablePresentations: env.VITE_ENABLE_PRESENTATIONS !== "0",
  dashboardViewerUrl: (env.VITE_DASHBOARD_VIEWER_URL || "").trim(),
} as const;
