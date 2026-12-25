# Ruff & ty Reference (TeachStuf Server)

Reference commands, recommended `server/pyproject.toml` configuration, and common fix patterns for validating `server/` with **Ruff** and **ty**.

## Core Commands

Run from `server/`:

```bash
# Lint (read-only check)
uv run ruff check .

# Lint with safe automatic fixes
uv run ruff check --fix .

# Check formatting without modifying files
uv run ruff format --check .

# Format files in place
uv run ruff format .

# Type-check src/ and tests/
uv run ty check

# Treat warnings as errors (CI / strict verification)
uv run ty check --error-on-warning
```

Target specific paths during iteration when needed:

```bash
uv run ruff check src/server/files tests/test_files.py
uv run ty check src/server/files tests/test_files.py
```

## Recommended `server/pyproject.toml` Config

If `[tool.ruff]` and `[tool.ty]` are not yet configured in `server/pyproject.toml`, use settings aligned with Python 3.12 and this repo's style:

```toml
[dependency-groups]
dev = [
    "ruff",
    "ty",
]

[tool.ruff]
target-version = "py312"
line-length = 100
src = ["src", "tests"]

[tool.ruff.lint]
select = [
    "E",    # pycodestyle errors
    "W",    # pycodestyle warnings
    "F",    # pyflakes
    "I",    # isort
    "B",    # flake8-bugbear
    "UP",   # pyupgrade (Python 3.12 idioms)
    "ARG",  # unused arguments
    "RET",  # return statement clarity
    "SIM",  # simplify
    "S",    # flake8-bandit security checks
]

[tool.ruff.lint.per-file-ignores]
"tests/**/*.py" = ["S101", "S105", "S106"]

[tool.ty.environment]
python-version = "3.12"
root = ["./src"]

[tool.ty.src]
include = ["src/**/*.py", "tests/**/*.py"]
exclude = ["data/", ".venv/"]

[tool.ty.rules]
unused-ignore-comment = "warn"
```

## Common Fix Patterns

### Exception chaining (`B904`)

Always chain translated exceptions:

```python
try:
    user_id = decode_access_token(token, settings)
except jwt.PyJWTError as exc:
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired access token",
    ) from exc
```

### Unused callback / lifespan parameters (`ARG001`)

Prefix intentionally unused parameters with `_`:

```python
@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
    ...
```

### Narrowing `None` for `ty`

Check for `None` explicitly before accessing attributes on optional values returned from DB lookups or `Request` headers/cookies:

```python
record = get_file_by_id_for_user(settings.resolved_database_path, file_id, current_user.id)
if record is None:
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
return FilePublic.model_validate(record)
```

### Imports (`I001` / `UP035`)

Group imports in three sections: stdlib, third-party, first-party (`server.*`), and use `collections.abc`:

```python
from collections.abc import AsyncGenerator, Generator
from pathlib import Path

from fastapi import APIRouter, Depends

from server.config import Settings, get_settings
```

### Targeted suppressions (last resort only)

- Ruff: `# noqa: S110` with a comment explaining why ignoring the rule is safe.
- ty: `# ty: ignore[rule-name]` instead of a blanket ignore.
