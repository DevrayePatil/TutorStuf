---
name: fastapi-development
description: >-
  Guides designing, implementing, securing, and testing FastAPI routers, Pydantic v2
  schemas, SQLite persistence helpers, and file endpoints in the TeachStuf backend
  (`server/`). Use when creating or modifying API endpoints, dependencies, auth,
  file uploads/downloads, or backend tests, and validates changes with ruff and ty.
---

# FastAPI Development (TeachStuf)

Follow these project-specific conventions when adding or updating FastAPI endpoints in `server/`. Pair this skill with `python-development` for Python 3.12+, `ruff`, and `ty` standards.

## Project Architecture & Conventions

- `server/src/server/main.py` — `create_app()` factory, lifespan initialization (`init_db`, upload dir, JWT secret), CORS middleware, and router registration.
- `server/src/server/config.py` — `Settings(BaseSettings)` loaded from `.env` via `get_settings()` (`@lru_cache`).
- `server/src/server/db.py` — SQLite schema (`init_db`), `connect(db_path)` context manager (`PRAGMA foreign_keys = ON`, commit/rollback), frozen dataclass records, and parameterized query helpers.
- `server/src/server/security.py` — Argon2 password hashing, JWT access tokens, opaque refresh token hashing, and cookie constants.
- `server/src/server/<feature>/` — One package per domain feature (e.g. `auth/`, `files/`):
  - `__init__.py` — Re-export `router`.
  - `router.py` — `APIRouter(prefix="/api/<feature>", tags=["<feature>"])`.
  - `schemas.py` — Pydantic v2 request/response models (`*Request`, `*Public`, `*Response`).
  - Domain modules (e.g. `dependencies.py`, `storage.py`) for auth, validation, or I/O helpers.
- `server/tests/test_<feature>.py` — `unittest.TestCase` suites using `fastapi.testclient.TestClient`.

## Workflow: Adding a New API Feature or Endpoint

1. **Schemas** (`schemas.py`): Define strict Pydantic v2 models with `Field(...)` bounds, `Literal[...]` enums, `@field_validator` + `@classmethod`, and `ConfigDict(from_attributes=True)` on `*Public` response models. Never expose internal columns (`password_hash`, `stored_filename`).
2. **Database helpers** (`db.py`): Add tables/indexes in `init_db()` (idempotent `CREATE TABLE IF NOT EXISTS`) and parameterized query functions returning frozen dataclasses or `None`.
3. **Router** (`router.py`):
   - Declare dependencies with `Annotated[T, Depends(...)]` (`get_settings`, `get_current_user`).
   - Declare uploads/queries with `Annotated[UploadFile, File(...)]` and `Annotated[bool, Query()]`.
   - Always set explicit `response_model=...` and `status_code=status.HTTP_...` (`201` on create, `204` on delete/logout).
   - Use `def` for synchronous SQLite/CPU work (FastAPI runs it in a threadpool) and `async def` only when awaiting async I/O such as `await upload.read(...)`.
4. **Register** (`main.py`): Import the feature router and include it via `application.include_router(<feature>_router)` inside `create_app()`.
5. **Test** (`server/tests/test_<feature>.py`): Test unauthenticated access (`401`), happy path CRUD, validation errors (`400`/`413`/`415`/`422`), and per-user data isolation (`404`) using `tempfile.TemporaryDirectory` and `app.dependency_overrides[get_settings]`.
6. For concrete templates matching TeachStuf's `auth` and `files` modules, read [endpoints-and-testing.md](./references/endpoints-and-testing.md).

## Security & Reliability Checklist

- Scope every user-owned resource query and mutation by `current_user.id`.
- Sanitize uploaded filenames, validate extension + MIME + magic bytes, stream in chunks with size enforcement, and remove partial files on error (`remove_file_if_exists`).
- Verify resolved storage paths with `.is_relative_to(...)` before reading/writing/deleting.
- Send `headers={"X-Content-Type-Options": "nosniff"}` on downloaded/inline file responses.
- Keep `HttpOnly`, `SameSite="lax"`, and `settings.cookie_secure` flags on auth cookies.
- Return `404` (not `403`) when a user requests a resource ID owned by another user to avoid leaking existence.

## Mandatory Validation (`ruff` + `ty` + `unittest`)

Run from `server/` after every FastAPI change and fix all errors or warnings:

```bash
cd server
uv run ruff check .
uv run ruff format --check .
uv run ty check
uv run python -m unittest discover -s tests
```

If `ruff` or `ty` is not yet installed in `server/.venv`, install them once with `uv add --dev ruff ty` (or run via `uvx ruff ...` / `uvx ty ...` when online).
