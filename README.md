# Inspectra — Frontend + Backend Auth Base

Веб-интерфейс (React 19 + TypeScript + Vite) и бэкенд-каркас на **FastAPI + PostgreSQL + SQLAlchemy 2.0 (async) + Alembic** с гибридной JWT-авторизацией (`HttpOnly` cookie + `Bearer`) и хешированием паролей через **Argon2** (`pwdlib`).

Предыдущая монолитная версия сохранена в ветке `old-version` (и `unify-stack`).

## 1. Единый `.env` и запуск (PostgreSQL в Docker + FastAPI + Frontend)

Во всём проекте используется **один корневой `.env`** (шаблон [`.env.example`](.env.example)): из него читают Docker Compose, FastAPI и Vite (браузеру попадают только переменные `VITE_*`, секреты БД и JWT остаются на сервере).

### Шаг A. Создать `.env` и поднять PostgreSQL

Из корня репозитория:

```powershell
# Windows PowerShell:
copy .env.example .env
# macOS / Linux:
# cp .env.example .env
```

Сгенерируй надёжный `JWT_SECRET` и вставь в корневой `.env`:
```powershell
uv run python -c "import secrets; print(secrets.token_hex(32))"
```

Подними базу:
```powershell
docker compose up -d
```

### Шаг B. Запустить FastAPI бэкенд (`backend/`)

```powershell
cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Swagger UI: `http://127.0.0.1:8000/docs`
- Healthcheck: `http://127.0.0.1:8000/api/health`

### Шаг C. Запустить фронтенд (`frontend/`)

```powershell
cd frontend
npm install
npm run dev
```

Откроется `http://localhost:5173` с экраном входа/регистрации (`VITE_MOCK_CHAT=0`, `VITE_ENABLE_AUTH=1` подтягиваются из корневого `.env`). Первый зарегистрированный пользователь получает роль `admin`, последующие — `user`.

> **Если нужно запустить только фронт без бэкенда:** поставь в корневом `.env` значение `VITE_MOCK_CHAT=1` (или запусти `VITE_MOCK_CHAT=1 npx vite` на Linux/macOS) — авторизация выключится, чат будет работать на локальной заглушке.

## 2. Эндпоинты бэкенда (текущий этап)

| Метод и путь | Назначение |
|---|---|
| `GET /api/health` | Проверка API и соединения с PostgreSQL |
| `POST /api/auth/signup` | Регистрация (`name`, `email`, `password`), хеш Argon2 в БД, выдача JWT (`HttpOnly` cookie + JSON) |
| `POST /api/auth/signin` | Вход (`email`, `password`), проверка хеша, выдача JWT |
| `GET /api/auth/me` | Текущий пользователь (по `Authorization: Bearer` или cookie `access_token`) |
| `POST /api/auth/signout` | Выход (очистка cookie `access_token`) |

Подробное описание фронтенда, feature-sliced архитектуры `src/` и UI-тестов — в [`frontend/README.md`](frontend/README.md).
