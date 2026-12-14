# Inspectra — Frontend

Веб-интерфейс (React 19 + TypeScript + Vite) на чистом `main` для разработки чата, вьюверов отчётов/схем/презентаций и подключения нового бэкенда.

Предыдущая монолитная версия (Python/FastAPI + Stimulsoft + PostgreSQL + Docker) сохранена в ветке `old-version`.

## Быстрый старт (без бэкенда)

```bash
cd frontend
npm install
npm run dev
```

Откроется `http://localhost:5173` в локальном режиме (`VITE_MOCK_CHAT=1` из `frontend/.env.development`):
- чат отвечает локальной потоковой заглушкой (`src/api/mockChat.ts`);
- история и папки сохраняются локально в браузере;
- кнопки несуществующих сервисов (`BI система`, `База данных`) скрыты флагами `VITE_ENABLE_BI=0` и `VITE_ENABLE_DB=0`.

## Подключение нового бэкенда

```bash
cd frontend
CASE3_API_URL=http://127.0.0.1:8000 npm run dev:api
```

Подробное описание флагов, feature-sliced архитектуры `src/`, тестов (`npm test`) и модулей — в [`frontend/README.md`](frontend/README.md).
