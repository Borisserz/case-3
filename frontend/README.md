# Inspectra Frontend (`frontend/`)

React 19 + TypeScript + Vite SPA.

## Команды

| Команда | Назначение |
|---|---|
| `npm run dev` | Запуск Vite dev-сервера (читает настройки из корневого `../.env`) |
| `npm run dev:api` | Принудительный запуск с `VITE_MOCK_CHAT=0` (POSIX) |
| `npm run build` | Проверка типов `tsc -b` + production-сборка `vite build` |
| `npm test` | Полный прогон `test:unit` + `test:ui` |
| `npm run test:unit` | Unit-тесты доменной логики (`src/**/*.test.ts(x)` без `*.ui.test.tsx`) через `tsx --test` |
| `npm run test:ui` | Компонентные React UI-тесты (`src/**/*.ui.test.tsx`) через `vitest run` + Testing Library (`jsdom`) |
| `npm run preview` | Предпросмотр собранного `dist/` |

## Переменные окружения (`src/config/features.ts`)

Все переменные (и для бэкенда, и для фронтенда) задаются в **едином корневом `.env`** (скопируй `../.env.example` в `../.env`):

| Переменная | По умолчанию (`.env.example`) | Описание |
|---|---|---|
| `VITE_MOCK_CHAT` | `0` | `1` — локальная заглушка чата без бэкенда; `0` — реальный API |
| `VITE_ENABLE_AUTH` | `1` (иначе `!VITE_MOCK_CHAT`) | `1` — включает экран входа `AuthGate`; `0` — отключает |
| `VITE_API_BASE_URL` | `""` | Внешний origin API (пусто = relative `/api/...` через Vite proxy) |
| `VITE_ENABLE_BI` | `0` | `1` — включает кнопку `BI система` и роутинг дашбордов |
| `VITE_ENABLE_DB` | `0` | `1` — включает переключатель `База данных` |
| `VITE_ENABLE_PRESENTATIONS` | `1` | `0` — скрывает режим презентаций в композере |
| `VITE_DASHBOARD_VIEWER_URL` | `""` | Базовый URL Stimulsoft viewer (только при `VITE_ENABLE_BI=1`) |
| `API_URL` | `http://127.0.0.1:8000` | Target для Vite dev proxy (`/api` → бэкенд, поддерживается и `CASE3_API_URL`) |

## Архитектура `src/`

- `src/main.tsx` — входная точка, монтирующая `ErrorBoundary` и `App` и импортирующая глобальные стили (`src/styles/`).
- `src/config/features.ts` — единая точка чтения env-флагов.
- `src/api/` — централизованный HTTP/SSE-слой:
  - `client.ts` (`apiUrl`, `apiFetch` с `X-Workspace-Id`, `apiJson`, `ApiError`)
  - `sse.ts` (`openSseStream` на базе `fetch` + `ReadableStream`, передаёт заголовки в отличие от `EventSource`)
  - `endpoints.ts` (`systemApi`, `historyApi`, `runsApi`, `editsApi`, `slidesApi`, `diagramsApi`, `sourceApi`, `dashboardApi`)
  - `runEvents.ts`, `summaryStream.ts`, `mockChat.ts`
- `src/app/` — оркестрация рабочего стола (`App.tsx`, `useDeskSettings.ts`, `useThinkingHeartbeat.ts`, lazy `DeskOverlays.tsx`, `useLiberRun.ts`, `runReviseTurn.ts`, `runLiveEvents.ts`, `runStreamWatchers.ts`, `runMockTurn.ts`, lazy `ArtifactRailContainer.tsx`, `useReportHistory.ts`, `useDashboardSession.ts`, `useSourceModal.ts`, `useDatabaseToggle.ts`, `useWindowDropWatchdog.ts`).
- `src/features/` — UI-модули по доменам:
  - `chat/` (`ChatComposer`, `ChatMessages`, `Sidebar`, `ThinkingFold`, `PipelineFlow`, `lightMd`, …)
  - `report/` (`ArtifactRail`, `ArtifactRailHeader`, `ArtifactMediaBody`, `ReportBody`, `ReportTableBlock`, `ReportFigureBlock`, `LiveChart`, `PdfViewerModal`, …)
  - `diagram/` (`DiagramEditor`, `DiagramFullscreen`, `MermaidView`, `diagramIr`, `diagramLayout`, …)
  - `presentation/` (`PresentationPane`, `PresentationHeader`, `PresentationMediaSheets`, `usePresentationHotkeys`, `DeckCanvas`, `DeckSlideParts`, `DeckSlideLayouts`, `useDeckMutations`, …)
  - `dashboard/` (`DashboardChatCard`, `DashboardPickModal`, `DashboardReadModal`)
- `src/shared/` — переиспользуемые UI-примитивы и утилиты (`storage.ts` с централизованным доступом к `localStorage`/`sessionStorage`, `ErrorBoundary` + CSS Modules `ErrorBoundary.module.css`, `ConfirmModal`, `SettingsModal`, `HelpModal`, `ReleaseSheet`, `useFocusTrap`, `icons`). Новые компоненты оформляются через `*.module.css`.
- `src/domain/` — чистая доменная логика и unit-тесты (без React/DOM).
- `src/lib/` — общие хелперы (`sanitizeHtml.ts` на базе DOMPurify, `csvExport.ts`).
- `src/test/` — setup для Vitest UI-тестов (`setupUiTests.ts`, `vitest.config.ts`).
- `src/styles/` — глобальные токены (`tokens.css`) и базовые стилевые слои.
