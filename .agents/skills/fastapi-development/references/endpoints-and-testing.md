# FastAPI Endpoints, Schemas & Testing Reference

Templates aligned with TeachStuf's existing `server/src/server/auth/` and `server/src/server/files/` modules.

## Feature Router Pattern

```python
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from server.auth.dependencies import get_current_user
from server.config import Settings, get_settings
from server.db import UserRecord

router = APIRouter(prefix="/api/items", tags=["items"])


@router.get("/{item_id}", response_model=ItemPublic)
def get_item(
    item_id: str,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ItemPublic:
    record = get_item_by_id_for_user(
        settings.resolved_database_path,
        item_id,
        current_user.id,
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Item not found",
        )
    return ItemPublic.model_validate(record)
```

Re-export the router from `server/src/server/<feature>/__init__.py`:

```python
from server.items.router import router

__all__ = ["router"]
```

## Pydantic v2 Schema Pattern

```python
from pydantic import BaseModel, ConfigDict, Field, field_validator


class CreateItemRequest(BaseModel):
    title: str = Field(min_length=1, max_length=120)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Title is required")
        return stripped


class ItemPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    created_at: str
```

## SQLite Helper Pattern (`server/src/server/db.py`)

Use parameterized queries inside `connect(db_path)` and convert `sqlite3.Row` objects to `@dataclass(frozen=True)`:

```python
def get_item_by_id_for_user(
    db_path: Path,
    item_id: str,
    user_id: str,
) -> ItemRecord | None:
    with connect(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM items WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        ).fetchone()
    return _row_to_item(row) if row is not None else None
```

## Isolated `unittest` + `TestClient` Pattern

Match `server/tests/test_files.py` and `server/tests/test_auth.py`:

```python
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient

from server.config import Settings, get_settings
from server.db import init_db
from server.main import create_app


class ItemsApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test.db"
        self.upload_dir = Path(self._tmpdir.name) / "uploads"
        self.settings = Settings(
            app_env="test",
            database_path=str(self.db_path),
            upload_dir=str(self.upload_dir),
            jwt_secret_key="test-secret-key-at-least-32-bytes-long",
            cookie_secure=False,
        )
        init_db(self.db_path)
        self.app = create_app()
        self.app.dependency_overrides[get_settings] = lambda: self.settings
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.client.close()
        self._tmpdir.cleanup()

    def test_requires_authentication(self) -> None:
        res = self.client.get("/api/items/missing")
        self.assertEqual(res.status_code, 401)
```

## File Upload / Download Checklist

- Accept uploads with `file: Annotated[UploadFile, File(...)]`.
- Clean up the stored file if DB insertion fails after writing to disk.
- Close `UploadFile` in a `finally` block (`await upload.close()`).
- Serve downloads with `FileResponse(..., content_disposition_type="inline" if inline else "attachment", headers={"X-Content-Type-Options": "nosniff"})`.
