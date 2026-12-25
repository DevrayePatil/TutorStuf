# TeachStuf Server

FastAPI backend using SQLAlchemy 2.0 and PostgreSQL (`psycopg` v3), managed with [`uv`](https://docs.astral.sh/uv/).

## Database

Start the local PostgreSQL container from the repository root:

```bash
docker compose up -d
```

## Configuration

Copy `.env.example` to `.env` to customize settings (`DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_USER`, `DATABASE_PASSWORD`, `DATABASE_NAME`, or `DATABASE_URL`, plus `DATA_DIR`, `JWT_SECRET_KEY`, `UPLOAD_DIR`, `MAX_UPLOAD_SIZE_BYTES`, `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_STUDY_TRACK`, `COOKIE_SECURE`, `CORS_ORIGINS`). When `DATABASE_URL` is empty, the connection URL is built automatically (with password URL-encoding) from the `DATABASE_*` fields. Standard `postgres://` or `postgresql://` URLs are automatically normalized to `postgresql+psycopg://`. In development, a random JWT secret is generated at `data/.jwt_secret` and a random admin password is generated at `data/.admin_credentials` if unset; `APP_ENV=production` requires `JWT_SECRET_KEY` and skips auto-seeding an admin password when `ADMIN_PASSWORD` is empty.

## Development

```bash
uv run fastapi dev src/server/main.py
```

Or using the project script:

```bash
uv run server
```

API docs are available at `http://127.0.0.1:8000/docs` while running.

## Auth Endpoints

- `POST /api/auth/register` — Create an account and start a session (HttpOnly cookies + Bearer token).
- `POST /api/auth/login` — Authenticate with email and password.
- `POST /api/auth/refresh` — Rotate refresh token and issue a fresh access token.
- `POST /api/auth/logout` — Revoke the refresh token and clear session cookies.
- `GET /api/auth/me` — Return the authenticated user.
- `PATCH /api/auth/me` — Update the authenticated user's `name` or `study_track`.

## File Endpoints (Admin Upload/Delete, Authenticated Read)

Allowed types: `.pdf`, `.txt`, `.md`, `.docx`, `.png`, `.jpg`, `.jpeg`, `.webp` (default max size: 50 MB).

- `POST /api/files` — Upload a file (admin only; `multipart/form-data`, field name `file`).
- `GET /api/files` — List uploaded library files (authenticated users).
- `GET /api/files/{file_id}` — Return metadata for a single file (authenticated users).
- `GET /api/files/{file_id}/content` — Download the file (`?inline=true` for inline viewing; authenticated users).
- `DELETE /api/files/{file_id}` — Delete a file and its stored content (admin only).

## Tests

```bash
uv run python -m unittest discover -s tests
```
