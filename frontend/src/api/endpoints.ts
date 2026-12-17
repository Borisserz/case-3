/** Single catalog of all backend API endpoints used by the frontend. */

import type { AuthResponse, AuthUser } from "../features/auth/authTypes";
import { apiFetch, apiJson, apiUrl } from "./client";

const runBase = (runId: string) => `/api/runs/${encodeURIComponent(runId)}`;

export const authApi = {
  me: () => apiJson<AuthUser>("/api/auth/me"),
  signin: (payload: { email: string; password: string }) =>
    apiJson<AuthResponse>("/api/auth/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  signup: (payload: { name: string; email: string; password: string }) =>
    apiJson<AuthResponse>("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  signout: () =>
    apiJson<{ ok: boolean }>("/api/auth/signout", {
      method: "POST",
    }),
};

export const systemApi = {
  health: () => apiFetch("/api/health"),
  databaseHealth: () => apiFetch("/api/database/health"),
  deckThemes: () => apiFetch("/api/deck-themes"),
};

export const historyApi = {
  list: (offset: number, limit: number) =>
    apiFetch(`/api/history?offset=${offset}&limit=${limit}`),
  sync: (payload: unknown) =>
    apiFetch("/api/history/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  hide: (runId: string) =>
    apiFetch("/api/history/hide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ runId }),
    }),
};

export const runsApi = {
  start: (body: FormData) => apiFetch("/api/run", { method: "POST", body }),
  status: (runId: string) => apiFetch(`${runBase(runId)}/status`),
  resume: (runId: string) =>
    apiFetch(`${runBase(runId)}/resume`, { method: "POST" }),
  cancel: (runId: string) =>
    apiFetch(`${runBase(runId)}/cancel`, { method: "POST" }),
  memory: (runId: string) => apiFetch(`${runBase(runId)}/memory`),
  eventsPath: (runId: string) => `${runBase(runId)}/events`,
  summaryStreamPath: (runId: string) => `${runBase(runId)}/summary/stream`,
  figureUrl: (runId: string, figureId: string) =>
    apiUrl(`${runBase(runId)}/figures/${encodeURIComponent(figureId)}.png`),
  fileUrl: (runId: string, name: string) =>
    apiUrl(`${runBase(runId)}/files/${name}`),
};

export const editsApi = {
  postJson: (runId: string, path: string, payload: unknown) =>
    apiFetch(`${runBase(runId)}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  undoOrRedo: (
    runId: string,
    action: "undo" | "redo",
    opts?: { sessionOnly?: boolean; rebuild?: boolean },
  ) => {
    const params = new URLSearchParams();
    if (opts?.sessionOnly) params.set("session", "1");
    if (opts?.rebuild === false) params.set("rebuild", "0");
    const q = params.toString();
    return apiFetch(`${runBase(runId)}/${action}${q ? `?${q}` : ""}`, {
      method: "POST",
    });
  },
  clearHistory: (runId: string) =>
    apiFetch(`${runBase(runId)}/edit-history/clear`, { method: "POST" }),
  rebuildDocs: (runId: string) =>
    apiFetch(`${runBase(runId)}/docs/rebuild`, { method: "POST" }),
  chartGet: (runId: string, figureId: string) =>
    apiFetch(`${runBase(runId)}/charts/${encodeURIComponent(figureId)}`),
  chartPreview: (runId: string, figureId: string, payload: unknown) =>
    apiFetch(`${runBase(runId)}/charts/${encodeURIComponent(figureId)}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  chartEdit: (runId: string, figureId: string, payload: unknown) =>
    apiFetch(`${runBase(runId)}/charts/${encodeURIComponent(figureId)}/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  recolorCharts: (runId: string, palette: string) =>
    apiFetch(`${runBase(runId)}/charts/recolor`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ palette }),
    }),
  figureEdit: (runId: string, figureId: string, payload: unknown) =>
    apiFetch(`${runBase(runId)}/figures/${encodeURIComponent(figureId)}/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  figureUpload: (runId: string, figureId: string, body: FormData) =>
    apiFetch(`${runBase(runId)}/figures/${encodeURIComponent(figureId)}/upload`, {
      method: "POST",
      body,
    }),
  figureDelete: (runId: string, figureId: string) =>
    apiFetch(`${runBase(runId)}/figures/${encodeURIComponent(figureId)}/delete`, {
      method: "POST",
    }),
  tableEdit: (runId: string, tableIndex: number, payload: unknown) =>
    apiFetch(`${runBase(runId)}/tables/${tableIndex}/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  paragraphEdit: (runId: string, paragraphIndex: number, payload: unknown) =>
    apiFetch(`${runBase(runId)}/paragraphs/${paragraphIndex}/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  paragraphInsert: (runId: string, payload: unknown) =>
    apiFetch(`${runBase(runId)}/paragraphs/insert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  headingEdit: (runId: string, headingIndex: number, payload: unknown) =>
    apiFetch(`${runBase(runId)}/headings/${headingIndex}/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  headingInsert: (runId: string, payload: unknown) =>
    apiFetch(`${runBase(runId)}/headings/insert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  titleEdit: (runId: string, text: string) =>
    apiFetch(`${runBase(runId)}/title/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }),
  listEdit: (runId: string, listIndex: number, payload: unknown) =>
    apiFetch(`${runBase(runId)}/lists/${listIndex}/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};

export const slidesApi = {
  get: (runId: string) => apiFetch(`${runBase(runId)}/slides`),
  create: (runId: string, payload: unknown) =>
    apiFetch(`${runBase(runId)}/slides`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  rebuild: (runId: string, payload?: unknown) =>
    apiFetch(`${runBase(runId)}/slides/rebuild`, {
      method: "POST",
      ...(payload !== undefined
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        : {}),
    }),
  patchSubpath: (runId: string, subpath: string, payload: unknown, rebuild = false) =>
    apiFetch(`${runBase(runId)}/${subpath}?rebuild=${rebuild ? 1 : 0}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  updateIr: (runId: string, payload: unknown, rebuild = false) =>
    apiFetch(`${runBase(runId)}/slides/ir?rebuild=${rebuild ? 1 : 0}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  updateStructure: (runId: string, payload: unknown, rebuild = false) =>
    apiFetch(`${runBase(runId)}/slides/structure?rebuild=${rebuild ? 1 : 0}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};

export const diagramsApi = {
  svgUrl: (runId: string, diagramId: string) =>
    apiUrl(`${runBase(runId)}/diagrams/${encodeURIComponent(diagramId)}/svg`),
  regenerate: (runId: string, payload: unknown) =>
    apiFetch(`${runBase(runId)}/diagrams/regenerate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  edit: (runId: string, diagramId: string, payload: unknown) =>
    apiFetch(`${runBase(runId)}/diagrams/${encodeURIComponent(diagramId)}/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};

export const sourceApi = {
  ingest: (body: FormData) =>
    apiFetch("/api/source/ingest", { method: "POST", body }),
  previewUrl: (ingestId: string) =>
    apiUrl(`/api/source/files/${encodeURIComponent(ingestId)}/preview`),
  originalUrl: (ingestId: string) =>
    apiUrl(`/api/source/files/${encodeURIComponent(ingestId)}/original`),
};

export const dashboardApi = {
  list: () => apiFetch("/api/dashboard/dashboards"),
  open: (mrt: string) =>
    apiFetch("/api/dashboard/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mrt }),
    }),
  phrase: (text: string) =>
    apiFetch("/api/dashboard/phrase", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }),
  previewUrl: (name: string) =>
    apiUrl(`/api/dashboard/preview?mrt=${encodeURIComponent(name)}`),
  serviceCapture: (payload: unknown) =>
    apiFetch("/api/dashboard/service-capture", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};
