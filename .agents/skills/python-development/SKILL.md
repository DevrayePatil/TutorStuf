---
name: python-development
description: >-
  Guides writing, refactoring, type-checking, linting, and testing Python 3.12+ code
  in the TeachStuf backend (`server/`). Use when creating or modifying Python modules,
  data helpers, scripts, or tests, or when validating backend code with ruff and ty.
---

# Python Development (TeachStuf)

Follow these project-specific conventions when adding or updating Python code under `server/`.

## Project Stack & Constraints

- **Python 3.12+** (pinned in `server/.python-version`), managed exclusively with **`uv`** (`server/pyproject.toml`, `server/uv.lock`). Do not mix `pip` or `poetry`.
- **Source layout**: `server/src/server/` (built with `uv_build`), tests in `server/tests/`.
- **Persistence**: Standard-library `sqlite3` with context-managed connections and `@dataclass(frozen=True)` records (`server/src/server/db.py`).
- **Tests**: Standard-library `unittest` discovered from `server/tests/`.
- **Code quality tools**: Validate every Python change with **Ruff** (lint + format) and **ty** (type checker).

## Python 3.12+ Coding Conventions

- Use modern built-in generics and union syntax: `list[str]`, `dict[str, Any]`, `X | None` (never `List`, `Dict`, `Optional` from `typing`).
- Import ABCs (`AsyncGenerator`, `Generator`, `Sequence`, `Mapping`) from `collections.abc` rather than `typing`.
- Prefer `@dataclass(frozen=True)` for immutable record/value objects and `pathlib.Path` for filesystem paths.
- Annotate all function parameters and return types (including `-> None` and test methods) so `ty` checks every boundary strictly.
- Use narrow `except` clauses and chain translated exceptions with `raise ... from exc`.
- Prefix intentionally unused parameters with `_` (e.g. `_app: FastAPI`).
- Keep non-trivial domain helpers decoupled from web route handlers for easy unit testing and clean imports.
- Avoid blanket `# noqa` or `# type: ignore` / `# ty: ignore` suppressions; fix the underlying lint or type issue first. If a suppression is genuinely required, target the exact rule code with a brief reason.

## Mandatory Validation Workflow (`ruff` + `ty` + `unittest`)

Run these checks from `server/` after every Python change and fix all reported errors or warnings:

```bash
cd server
uv run ruff check .
uv run ruff format --check .
uv run ty check
uv run python -m unittest discover -s tests
```

If `ruff` or `ty` is not yet installed in `server/.venv`:

- Add them to the project dev dependencies: `uv add --dev ruff ty` (recommended so `uv run` works offline and matches across machines).
- Or run them ephemerally when network access is available:
  ```bash
  uvx ruff check .
  uvx ruff format --check .
  uvx ty check
  ```

For `ruff`/`ty` configuration snippets (`[tool.ruff]`, `[tool.ty]`), autofix commands, and common diagnostic fixes, read [ruff-and-ty.md](./references/ruff-and-ty.md).

## Verification Checklist

- `ruff check .` exits with `0` (zero lint errors).
- `ruff format --check .` exits with `0` (consistent formatting).
- `ty check` exits with `0` (zero type errors across `src/` and `tests/`).
- `uv run python -m unittest discover -s tests` passes with zero failures.
