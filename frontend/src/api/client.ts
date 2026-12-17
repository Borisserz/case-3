/** Centralized HTTP client with base URL + X-Workspace-Id header. */

import { getOrCreateWorkspaceId } from "../app/workspaceId";
import { FEATURES } from "../config/features";

export class ApiError extends Error {
  status: number;
  detail: string;
  payload: unknown;

  constructor(status: number, detail: string, payload?: unknown) {
    super(detail || `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail || `HTTP ${status}`;
    this.payload = payload;
  }
}

export function apiUrl(path: string): string {
  if (!path) return FEATURES.apiBaseUrl || "/";
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return FEATURES.apiBaseUrl ? `${FEATURES.apiBaseUrl}${normalized}` : normalized;
}

export async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has("X-Workspace-Id")) {
    headers.set("X-Workspace-Id", getOrCreateWorkspaceId());
  }
  return fetch(apiUrl(path), {
    ...init,
    credentials: init.credentials ?? "include",
    headers,
  });
}

function formatErrorDetail(raw: unknown, fallback: string): string {
  if (typeof raw === "string" && raw.trim()) {
    return raw;
  }
  if (Array.isArray(raw)) {
    const messages = raw
      .map((item) => {
        if (typeof item === "string" && item.trim()) return item.trim();
        if (item && typeof item === "object" && "msg" in item) {
          const msg = (item as { msg?: unknown }).msg;
          if (typeof msg === "string" && msg.trim()) return msg.trim();
        }
        return "";
      })
      .filter(Boolean);
    if (messages.length > 0) return messages.join("; ");
  }
  return fallback;
}

export async function apiJson<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await apiFetch(path, init);
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const fallback = res.statusText || `HTTP ${res.status}`;
    const rawDetail =
      payload && typeof payload === "object" && "detail" in payload
        ? (payload as { detail?: unknown }).detail
        : null;
    throw new ApiError(res.status, formatErrorDetail(rawDetail, fallback), payload);
  }
  return payload as T;
}

export async function fetchAssetText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Asset load failed (${res.status})`);
  return res.text();
}

export async function fetchAssetBlob(url: string): Promise<Blob> {
  const target = url.startsWith("/api/") ? apiUrl(url) : url;
  const headers = new Headers();
  if (url.startsWith("/api/")) {
    headers.set("X-Workspace-Id", getOrCreateWorkspaceId());
  }
  const res = await fetch(target, {
    headers,
    ...(url.startsWith("/api/") ? { credentials: "include" as const } : {}),
  });
  if (!res.ok) throw new Error(`Asset download failed (${res.status})`);
  return res.blob();
}
