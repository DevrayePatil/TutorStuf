# TeachStuf

Full-stack learning application with a React + Vite frontend (`client/`) and a FastAPI backend (`server/`).

## Project Structure

```text
TeachStuf/
├── client/   # React 19, TypeScript, Vite, Tailwind CSS v4 (managed with pnpm)
└── server/   # FastAPI, SQLAlchemy 2.0, PostgreSQL (psycopg v3), JWT auth (managed with uv, Python 3.12+)
```

## Prerequisites

- **Node.js** (LTS) and **[pnpm](https://pnpm.io/)** — for the frontend
- **Python 3.12+** and **[uv](https://docs.astral.sh/uv/)** — for the backend

## Running the Project

Start the backend and frontend in **two separate terminals**.

### 1. Start PostgreSQL (`docker-compose.yml`)

From the project root:

```bash
docker compose up -d
```

This starts PostgreSQL 16 on `localhost:5432` with database `teachstuf`, user `teachstuf`, and password `teachstuf_dev_password` (override via `.env` if needed).

### 2. Start the Backend (`server/`)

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

> On first startup, the server creates the PostgreSQL tables via SQLAlchemy and, in development mode, generates a random JWT secret at `data/.jwt_secret` and random admin password at `data/.admin_credentials` if unset.

### 3. Start the Frontend (`client/`)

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
| `DATABASE_HOST` | `localhost` | PostgreSQL host (used when `DATABASE_URL` is unset). |
| `DATABASE_PORT` | `5432` | PostgreSQL port (used when `DATABASE_URL` is unset). |
| `DATABASE_USER` | `teachstuf` | PostgreSQL username (used when `DATABASE_URL` is unset). |
| `DATABASE_PASSWORD` | `teachstuf_dev_password` | PostgreSQL password (URL-encoded automatically when building the URL). |
| `DATABASE_NAME` | `teachstuf` | PostgreSQL database name (used when `DATABASE_URL` is unset). |
| `DATABASE_URL` | *(optional)* | Full SQLAlchemy database URL; overrides the individual `DATABASE_*` fields when set (`postgres://` and `postgresql://` auto-normalize to `postgresql+psycopg://`). |
| `DATA_DIR` | `data` | Directory for local dev secrets (`.jwt_secret`, `.admin_credentials`). |
| `UPLOAD_DIR` | `data/uploads` | Directory where uploaded files are stored (relative to `server/`). |
| `MAX_UPLOAD_SIZE_BYTES` | `52428800` | Maximum allowed file upload size in bytes (50 MB). |
| `ADMIN_NAME` | `Admin` | Display name for the seeded admin account. |
| `ADMIN_EMAIL` | `admin@teachstuf.com` | Email address for the seeded admin account. |
| `ADMIN_PASSWORD` | *(auto-generated in dev)* | Password for the seeded admin account (saved to `data/.admin_credentials` in dev if unset; skipped in production when empty). |
| `ADMIN_STUDY_TRACK` | `cs` | Study track for the seeded admin account. |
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
- `POST /api/files` — Upload a file (admin only; `multipart/form-data`, field `file`; PDF, TXT, MD, DOCX, PNG, JPG, WEBP up to 50 MB)
- `GET /api/files` — List uploaded books/files (authenticated users)
- `GET /api/files/{file_id}` — Get metadata for an uploaded file (authenticated users)
- `GET /api/files/{file_id}/content` — Download an uploaded file (`?inline=true` for inline viewing; authenticated users)
- `DELETE /api/files/{file_id}` — Delete an uploaded file (admin only)

## Additional Docs

- Backend notes: [`server/README.md`](server/README.md)
- Frontend template notes: [`client/README.md`](client/README.md)
