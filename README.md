# Inspectra — Frontend + Backend Auth Base

Веб-интерфейс (React 19 + TypeScript + Vite) и новый бэкенд-каркас на **FastAPI + PostgreSQL + SQLAlchemy 2.0 (async) + Alembic** с гибридной JWT-авторизацией (`HttpOnly` cookie + `Bearer`) и хешированием паролей через **Argon2** (`pwdlib`).

Предыдущая монолитная версия сохранена в ветке `old-version` (и `unify-stack`).

## 1. Быстрый старт (только фронтенд, без Docker и Python)

```bash
cd frontend
npm install
npm run dev
```

Откроется `http://localhost:5173` в standalone-режиме (`VITE_MOCK_CHAT=1` из `frontend/.env.development`):
- авторизация отключена (`VITE_ENABLE_AUTH` по умолчанию равен `!VITE_MOCK_CHAT`), чат работает на локальной заглушке (`src/api/mockChat.ts`);
- история и папки сохраняются локально в браузере;
- кнопки сервисов (`BI система`, `База данных`) скрыты флагами `VITE_ENABLE_BI=0` и `VITE_ENABLE_DB=0`.

## 2. Полный локальный запуск (PostgreSQL в Docker + FastAPI + Frontend)

### Шаг A. Настройка `.env` и запуск PostgreSQL

Из корня репозитория:

```bash
# Linux / macOS:
cp .env.example .env
# Windows PowerShell:
# copy .env.example .env
```

Задай надёжный `JWT_SECRET` в `.env` (например: `python -c "import secrets; print(secrets.token_hex(32))"`), затем подними БД:

```bash
docker compose up -d
```

### Шаг B. Запуск FastAPI бэкенда (`backend/`)

```bash
cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

- Swagger UI: `http://127.0.0.1:8000/docs`
- Healthcheck: `http://127.0.0.1:8000/api/health`

### Шаг C. Запуск фронтенда с подключением к API

**macOS / Linux:**
```bash
cd frontend
npm install
CASE3_API_URL=http://127.0.0.1:8000 npm run dev:api
```

**Windows (PowerShell):**
Создай `frontend/.env.local` (скопировав `frontend/.env.example`) с параметрами:
```dotenv
VITE_MOCK_CHAT=0
VITE_ENABLE_AUTH=1
API_URL=http://127.0.0.1:8000
```
И запусти:
```powershell
cd frontend
npm install
npm run dev
```

Откроется `http://localhost:5173` с экраном входа/регистрации. Первый зарегистрированный пользователь получает роль `admin`, последующие — `user`.

## 3. Эндпоинты бэкенда (текущий этап)

| Метод и путь | Назначение |
|---|---|
| `GET /api/health` | Проверка API и соединения с PostgreSQL |
| `POST /api/auth/signup` | Регистрация (`name`, `email`, `password`), хеш Argon2 в БД, выдача JWT (`HttpOnly` cookie + JSON) |
| `POST /api/auth/signin` | Вход (`email`, `password`), проверка хеша, выдача JWT |
| `GET /api/auth/me` | Текущий пользователь (по `Authorization: Bearer` или cookie `access_token`) |
| `POST /api/auth/signout` | Выход (очистка cookie `access_token`) |

Подробное описание фронтенда, feature-sliced архитектуры `src/` и UI-тестов — в [`frontend/README.md`](frontend/README.md).
