# TeachStuf

Full-stack learning application with a React + Vite frontend (`client/`) and a FastAPI backend (`server/`).

## Project Structure

```text
TeachStuf/
├── client/   # React 19, TypeScript, Vite, Tailwind CSS v4 (managed with pnpm)
└── server/   # FastAPI, SQLite, JWT auth (managed with uv, Python 3.12+)
```

## Prerequisites

- **Node.js** (LTS) and **[pnpm](https://pnpm.io/)** — for the frontend
- **Python 3.12+** and **[uv](https://docs.astral.sh/uv/)** — for the backend

## Running the Project

Start the backend and frontend in **two separate terminals**.

### 1. Start the Backend (`server/`)

```bash
cd server
uv sync
uv run server
```

This starts the FastAPI server with auto-reload at `http://127.0.0.1:8000`.

You can also run it via the FastAPI CLI:

```bash
uv run fastapi dev src/server/main.py
```

- Interactive API docs: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/api/health`

> On first startup, the server automatically initializes the SQLite database (`data/teachstuf.db`) and, in development mode, generates a random JWT secret at `data/.jwt_secret` if `JWT_SECRET_KEY` is not set.

### 2. Start the Frontend (`client/`)

```bash
cd client
pnpm install
pnpm dev
```

Vite starts the dev server at `http://localhost:5173`. Requests to `/api/*` are automatically proxied to `http://127.0.0.1:8000` (configured in `client/vite.config.ts`).

## Environment Configuration (Optional)

The backend works out of the box in development. To customize settings, copy `server/.env.example` to `server/.env`:

```bash
cd server
cp .env.example .env
```

| Variable | Default | Description |
| --- | --- | --- |
| `APP_ENV` | `development` | Environment name (`production` requires `JWT_SECRET_KEY`). |
| `DATABASE_PATH` | `data/teachstuf.db` | Path to the SQLite database file (relative to `server/`). |
| `JWT_SECRET_KEY` | *(auto-generated in dev)* | Secret key used to sign JWTs. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `15` | Access token lifetime in minutes. |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` | Refresh token lifetime in days. |
| `COOKIE_SECURE` | `false` | Set to `true` when serving over HTTPS. |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed origins. |

## Common Commands

### Frontend (`client/`)

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the Vite development server |
| `pnpm build` | Type-check (`tsc -b`) and build for production into `dist/` |
| `pnpm preview` | Preview the production build locally |
| `pnpm lint` | Run Oxlint checks |

### Backend (`server/`)

| Command | Description |
| --- | --- |
| `uv run server` | Run the API server with reload on `127.0.0.1:8000` |
| `uv run fastapi dev src/server/main.py` | Run the API server with the FastAPI dev CLI |
| `uv run python -m unittest discover -s tests` | Run the backend test suite |

## API Endpoints

- `GET /` — API status message
- `GET /api/health` — Health check
- `POST /api/auth/register` — Create an account and start a session
- `POST /api/auth/login` — Authenticate with email and password
- `POST /api/auth/refresh` — Rotate refresh token and issue a new access token
- `POST /api/auth/logout` — Revoke refresh token and clear session cookies
- `GET /api/auth/me` — Return the authenticated user
- `PATCH /api/auth/me` — Update the authenticated user's profile (`name`, `study_track`)

## Additional Docs

- Backend notes: [`server/README.md`](server/README.md)
- Frontend template notes: [`client/README.md`](client/README.md)
