from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
import sqlite3
from typing import Iterator
import uuid


class DuplicateEmailError(Exception):
    """Raised when attempting to register an email address that already exists."""


class InvalidRefreshTokenError(Exception):
    """Raised when a refresh token is missing, expired, or already revoked."""


@dataclass(frozen=True)
class UserRecord:
    id: str
    name: str
    email: str
    study_track: str
    password_hash: str
    created_at: str
    updated_at: str


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _format_ts(dt: datetime) -> str:
    return dt.astimezone(UTC).isoformat()


def _parse_ts(value: str) -> datetime:
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _row_to_user(row: sqlite3.Row) -> UserRecord:
    return UserRecord(
        id=row["id"],
        name=row["name"],
        email=row["email"],
        study_track=row["study_track"],
        password_hash=row["password_hash"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


@contextmanager
def connect(db_path: Path) -> Iterator[sqlite3.Connection]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=10.0)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path) -> None:
    with connect(db_path) as conn:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                study_track TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS refresh_tokens (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL,
                revoked_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id
                ON refresh_tokens(user_id);
            """
        )


def create_user(
    db_path: Path,
    *,
    name: str,
    email: str,
    study_track: str,
    password_hash: str,
) -> UserRecord:
    now = _format_ts(_utc_now())
    user_id = str(uuid.uuid4())
    normalized_email = email.strip().lower()
    try:
        with connect(db_path) as conn:
            conn.execute(
                """
                INSERT INTO users (id, name, email, study_track, password_hash, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (user_id, name.strip(), normalized_email, study_track, password_hash, now, now),
            )
    except sqlite3.IntegrityError as exc:
        raise DuplicateEmailError("An account with this email already exists") from exc

    return UserRecord(
        id=user_id,
        name=name.strip(),
        email=normalized_email,
        study_track=study_track,
        password_hash=password_hash,
        created_at=now,
        updated_at=now,
    )


def get_user_by_email(db_path: Path, email: str) -> UserRecord | None:
    normalized_email = email.strip().lower()
    with connect(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()
    return _row_to_user(row) if row is not None else None


def get_user_by_id(db_path: Path, user_id: str) -> UserRecord | None:
    with connect(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
    return _row_to_user(row) if row is not None else None


def update_user(
    db_path: Path,
    user_id: str,
    *,
    name: str | None = None,
    study_track: str | None = None,
) -> UserRecord | None:
    with connect(db_path) as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if row is None:
            return None
        new_name = name.strip() if name is not None else row["name"]
        new_track = study_track if study_track is not None else row["study_track"]
        updated_at = _format_ts(_utc_now())
        conn.execute(
            "UPDATE users SET name = ?, study_track = ?, updated_at = ? WHERE id = ?",
            (new_name, new_track, updated_at, user_id),
        )
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return _row_to_user(updated) if updated is not None else None


def store_refresh_token(
    db_path: Path,
    *,
    token_hash: str,
    user_id: str,
    expires_in_days: int,
) -> None:
    now = _utc_now()
    expires_at = now + timedelta(days=expires_in_days)
    with connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO refresh_tokens (token_hash, user_id, expires_at, revoked_at, created_at)
            VALUES (?, ?, ?, NULL, ?)
            """,
            (token_hash, user_id, _format_ts(expires_at), _format_ts(now)),
        )


def revoke_refresh_token(db_path: Path, token_hash: str) -> None:
    now = _format_ts(_utc_now())
    with connect(db_path) as conn:
        conn.execute(
            """
            UPDATE refresh_tokens
            SET revoked_at = ?
            WHERE token_hash = ? AND revoked_at IS NULL
            """,
            (now, token_hash),
        )


def rotate_refresh_token(
    db_path: Path,
    *,
    old_token_hash: str,
    new_token_hash: str,
    expires_in_days: int,
) -> UserRecord:
    now = _utc_now()
    now_str = _format_ts(now)
    expires_str = _format_ts(now + timedelta(days=expires_in_days))

    with connect(db_path) as conn:
        token_row = conn.execute(
            "SELECT user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?",
            (old_token_hash,),
        ).fetchone()
        if token_row is None or token_row["revoked_at"] is not None:
            raise InvalidRefreshTokenError("Refresh token is invalid or revoked")
        if _parse_ts(token_row["expires_at"]) <= now:
            raise InvalidRefreshTokenError("Refresh token has expired")

        user_row = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (token_row["user_id"],),
        ).fetchone()
        if user_row is None:
            raise InvalidRefreshTokenError("User no longer exists")

        conn.execute(
            "UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ?",
            (now_str, old_token_hash),
        )
        conn.execute(
            """
            INSERT INTO refresh_tokens (token_hash, user_id, expires_at, revoked_at, created_at)
            VALUES (?, ?, ?, NULL, ?)
            """,
            (new_token_hash, user_row["id"], expires_str, now_str),
        )
    return _row_to_user(user_row)
