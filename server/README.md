# TeachStuf Server

FastAPI backend managed with [`uv`](https://docs.astral.sh/uv/).

## Configuration

Copy `.env.example` to `.env` to customize settings (`JWT_SECRET_KEY`, `DATABASE_PATH`, `COOKIE_SECURE`, `CORS_ORIGINS`). In development, a random JWT secret is generated automatically at `data/.jwt_secret` if unset; `APP_ENV=production` requires `JWT_SECRET_KEY`.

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

## Tests

```bash
uv run python -m unittest discover -s tests
```
