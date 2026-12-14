# Inspectra Frontend (`frontend/`)

React 19 + TypeScript + Vite SPA.

## Команды

| Команда | Назначение |
|---|---|
| `npm run dev` | Запуск в standalone-режиме (`VITE_MOCK_CHAT=1`, бэкенд не нужен) |
| `npm run dev:api` | Запуск с проксированием `/api` на реальный бэкенд (`VITE_MOCK_CHAT=0`) |
| `npm run build` | Проверка типов `tsc -b` + production-сборка `vite build` |
| `npm test` | Автоматический прогон всех `src/**/*.test.ts(x)` через `tsx --test` |
| `npm run preview` | Предпросмотр собранного `dist/` |

## Переменные окружения (`src/config/features.ts`)

Скопируйте `.env.example` в `.env.local` при необходимости переопределить локально:

| Переменная | По умолчанию (`dev`) | Описание |
|---|---|---|
| `VITE_MOCK_CHAT` | `1` (в `.env.development`) | `1` — локальная заглушка чата и истории; `0` — реальный API |
| `VITE_API_BASE_URL` | `""` | Внешний origin API (пусто = relative `/api/...` через Vite proxy) |
| `VITE_ENABLE_BI` | `0` | `1` — включает кнопку `BI система` и роутинг дашбордов |
| `VITE_ENABLE_DB` | `0` | `1` — включает переключатель `База данных` |
| `VITE_ENABLE_PRESENTATIONS` | `1` | `0` — скрывает режим презентаций в композере |
| `VITE_DASHBOARD_VIEWER_URL` | `""` | Базовый URL Stimulsoft viewer (только при `VITE_ENABLE_BI=1`) |
| `CASE3_API_URL` | `http://127.0.0.1:8000` | Target для Vite dev proxy (`/api` → бэкенд) |

## Архитектура `src/`

- `src/config/features.ts` — единая точка чтения env-флагов.
- `src/api/` — централизованный HTTP/SSE-слой:
  - `client.ts` (`apiUrl`, `apiFetch` с `X-Workspace-Id`, `apiJson`, `ApiError`)
  - `sse.ts` (`openSseStream` на базе `fetch` + `ReadableStream`, передаёт заголовки в отличие от `EventSource`)
  - `endpoints.ts` (`systemApi`, `historyApi`, `runsApi`, `editsApi`, `slidesApi`, `diagramsApi`, `sourceApi`, `dashboardApi`)
  - `runEvents.ts`, `summaryStream.ts`, `mockChat.ts`
- `src/lib/sanitizeHtml.ts` — санитизация HTML через DOMPurify перед вставкой в DOM.
- `src/components/ErrorBoundary.tsx` — корневой перехватчик ошибок рендера.
- `src/app/` — оркестрация рабочего стола (`App.tsx`, `ArtifactRailContainer.tsx`, `useLiberRun.ts`, `runStreamWatchers.ts`, `runMockTurn.ts`, `useReportHistory.ts`, `useDashboardSession.ts`, `useSourceModal.ts`, `useDatabaseToggle.ts`, `useWindowDropWatchdog.ts`).
- `src/presentation/` — мутации и хелперы презентаций (`useDeckMutations.ts`, `deckCanvasHelpers.tsx`).
- `src/domain/` — чистая доменная логика и unit-тесты (без React/DOM).
- `src/styles/` — модульные CSS-файлы и токены (`tokens.css`).
