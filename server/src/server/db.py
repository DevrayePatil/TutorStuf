import uuid
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import Engine, create_engine, event, inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from server.models import Base, FileItem, RefreshToken, User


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
    role: str
    password_hash: str
    created_at: str
    updated_at: str


@dataclass(frozen=True)
class FileRecord:
    id: str
    user_id: str
    original_filename: str
    stored_filename: str
    content_type: str
    size_bytes: int
    created_at: str


_engines: dict[str, Engine] = {}
_session_factories: dict[str, sessionmaker[Session]] = {}


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _format_ts(dt: datetime) -> str:
    return _as_utc(dt).isoformat()


def _to_user_record(user: User) -> UserRecord:
    return UserRecord(
        id=user.id,
        name=user.name,
        email=user.email,
        study_track=user.study_track,
        role=user.role,
        password_hash=user.password_hash,
        created_at=_format_ts(user.created_at),
        updated_at=_format_ts(user.updated_at),
    )


def _to_file_record(file_item: FileItem) -> FileRecord:
    return FileRecord(
        id=file_item.id,
        user_id=file_item.user_id,
        original_filename=file_item.original_filename,
        stored_filename=file_item.stored_filename,
        content_type=file_item.content_type,
        size_bytes=file_item.size_bytes,
        created_at=_format_ts(file_item.created_at),
    )


def _enable_sqlite_foreign_keys(dbapi_connection: Any, _connection_record: Any) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def get_engine(database_url: str) -> Engine:
    engine = _engines.get(database_url)
    if engine is not None:
        return engine

    if database_url.startswith("sqlite"):
        engine = create_engine(
            database_url,
            connect_args={"check_same_thread": False},
            future=True,
        )
        event.listen(engine, "connect", _enable_sqlite_foreign_keys)
    else:
        engine = create_engine(
            database_url,
            pool_pre_ping=True,
            future=True,
        )

    _engines[database_url] = engine
    _session_factories[database_url] = sessionmaker(
        bind=engine,
        autoflush=False,
        expire_on_commit=False,
    )
    return engine


def dispose_engine(database_url: str) -> None:
    engine = _engines.pop(database_url, None)
    _session_factories.pop(database_url, None)
    if engine is not None:
        engine.dispose()


def dispose_engines() -> None:
    for url in list(_engines):
        dispose_engine(url)


@contextmanager
def session_scope(database_url: str) -> Generator[Session]:
    get_engine(database_url)
    factory = _session_factories[database_url]
    session = factory()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def init_db(database_url: str) -> None:
    engine = get_engine(database_url)
    is_postgres = engine.dialect.name == "postgresql"
    if is_postgres:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))

    Base.metadata.create_all(bind=engine)

    if is_postgres:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS idx_book_chunks_embedding_hnsw "
                    "ON book_chunks USING hnsw (embedding vector_cosine_ops)"
                )
            )

    # Lightweight migrations for existing databases.
    user_columns = {col["name"] for col in inspect(engine).get_columns("users")}
    if "role" not in user_columns:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "ALTER TABLE users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'user'"
                )
            )

    chapter_columns = {col["name"] for col in inspect(engine).get_columns("chapters")}
    chapter_migrations = [
        ("content", "ALTER TABLE chapters ADD COLUMN content TEXT NOT NULL DEFAULT ''"),
        (
            "raw_content",
            "ALTER TABLE chapters ADD COLUMN raw_content TEXT NOT NULL DEFAULT ''",
        ),
        (
            "parser_markdown",
            "ALTER TABLE chapters ADD COLUMN parser_markdown TEXT NOT NULL DEFAULT ''",
        ),
        (
            "formatted_markdown",
            "ALTER TABLE chapters ADD COLUMN formatted_markdown TEXT",
        ),
        (
            "formatting_status",
            "ALTER TABLE chapters ADD COLUMN formatting_status VARCHAR(24) NOT NULL DEFAULT 'skipped'",
        ),
        (
            "formatting_notes",
            (
                "ALTER TABLE chapters ADD COLUMN formatting_notes JSONB NOT NULL DEFAULT '[]'::jsonb"
                if is_postgres
                else "ALTER TABLE chapters ADD COLUMN formatting_notes JSON NOT NULL DEFAULT '[]'"
            ),
        ),
    ]
    for col_name, ddl in chapter_migrations:
        if col_name not in chapter_columns:
            with engine.begin() as conn:
                conn.execute(text(ddl))

    book_columns = {col["name"] for col in inspect(engine).get_columns("books")}
    book_migrations = [
        (
            "parser_name",
            "ALTER TABLE books ADD COLUMN parser_name VARCHAR(32) NOT NULL DEFAULT 'docling'",
        ),
        (
            "formatting_enabled",
            (
                "ALTER TABLE books ADD COLUMN formatting_enabled BOOLEAN NOT NULL DEFAULT FALSE"
                if is_postgres
                else "ALTER TABLE books ADD COLUMN formatting_enabled BOOLEAN NOT NULL DEFAULT 0"
            ),
        ),
        (
            "formatting_tokens",
            "ALTER TABLE books ADD COLUMN formatting_tokens INTEGER NOT NULL DEFAULT 0",
        ),
        (
            "formatting_cost_usd",
            "ALTER TABLE books ADD COLUMN formatting_cost_usd DOUBLE PRECISION",
        ),
        (
            "sub_progress_label",
            "ALTER TABLE books ADD COLUMN sub_progress_label VARCHAR(120)",
        ),
        (
            "sub_progress_percent",
            "ALTER TABLE books ADD COLUMN sub_progress_percent INTEGER",
        ),
        (
            "sub_progress_current",
            "ALTER TABLE books ADD COLUMN sub_progress_current INTEGER",
        ),
        (
            "sub_progress_total",
            "ALTER TABLE books ADD COLUMN sub_progress_total INTEGER",
        ),
    ]
    for col_name, ddl in book_migrations:
        if col_name not in book_columns:
            with engine.begin() as conn:
                conn.execute(text(ddl))


def create_user(
    database_url: str,
    *,
    name: str,
    email: str,
    study_track: str,
    password_hash: str,
    role: str = "user",
) -> UserRecord:
    now = _utc_now()
    user = User(
        id=str(uuid.uuid4()),
        name=name.strip(),
        email=email.strip().lower(),
        study_track=study_track,
        role=role,
        password_hash=password_hash,
        created_at=now,
        updated_at=now,
    )
    try:
        with session_scope(database_url) as session:
            session.add(user)
            session.flush()
            return _to_user_record(user)
    except IntegrityError as exc:
        raise DuplicateEmailError("An account with this email already exists") from exc


def ensure_admin_user(
    database_url: str,
    *,
    name: str,
    email: str,
    study_track: str,
    password_hash: str,
) -> UserRecord:
    normalized_email = email.strip().lower()
    with session_scope(database_url) as session:
        existing = session.scalar(select(User).where(User.email == normalized_email))
        if existing is None:
            now = _utc_now()
            admin = User(
                id=str(uuid.uuid4()),
                name=name.strip(),
                email=normalized_email,
                study_track=study_track,
                role="admin",
                password_hash=password_hash,
                created_at=now,
                updated_at=now,
            )
            session.add(admin)
            session.flush()
            return _to_user_record(admin)
        if existing.role != "admin":
            existing.role = "admin"
            existing.updated_at = _utc_now()
            session.flush()
        return _to_user_record(existing)


def get_user_by_email(database_url: str, email: str) -> UserRecord | None:
    normalized_email = email.strip().lower()
    with session_scope(database_url) as session:
        user = session.scalar(select(User).where(User.email == normalized_email))
        return _to_user_record(user) if user is not None else None


def get_user_by_id(database_url: str, user_id: str) -> UserRecord | None:
    with session_scope(database_url) as session:
        user = session.get(User, user_id)
        return _to_user_record(user) if user is not None else None


def update_user(
    database_url: str,
    user_id: str,
    *,
    name: str | None = None,
    study_track: str | None = None,
) -> UserRecord | None:
    with session_scope(database_url) as session:
        user = session.get(User, user_id)
        if user is None:
            return None
        if name is not None:
            user.name = name.strip()
        if study_track is not None:
            user.study_track = study_track
        user.updated_at = _utc_now()
        session.flush()
        return _to_user_record(user)


def store_refresh_token(
    database_url: str,
    *,
    token_hash: str,
    user_id: str,
    expires_in_days: int,
) -> None:
    now = _utc_now()
    token = RefreshToken(
        token_hash=token_hash,
        user_id=user_id,
        expires_at=now + timedelta(days=expires_in_days),
        revoked_at=None,
        created_at=now,
    )
    with session_scope(database_url) as session:
        session.add(token)


def revoke_refresh_token(database_url: str, token_hash: str) -> None:
    with session_scope(database_url) as session:
        token = session.get(RefreshToken, token_hash)
        if token is not None and token.revoked_at is None:
            token.revoked_at = _utc_now()


def rotate_refresh_token(
    database_url: str,
    *,
    old_token_hash: str,
    new_token_hash: str,
    expires_in_days: int,
) -> UserRecord:
    now = _utc_now()
    expires_at = now + timedelta(days=expires_in_days)

    with session_scope(database_url) as session:
        token = session.get(RefreshToken, old_token_hash)
        if token is None or token.revoked_at is not None:
            raise InvalidRefreshTokenError("Refresh token is invalid or revoked")
        if _as_utc(token.expires_at) <= now:
            raise InvalidRefreshTokenError("Refresh token has expired")

        user = session.get(User, token.user_id)
        if user is None:
            raise InvalidRefreshTokenError("User no longer exists")

        token.revoked_at = now
        session.add(
            RefreshToken(
                token_hash=new_token_hash,
                user_id=user.id,
                expires_at=expires_at,
                revoked_at=None,
                created_at=now,
            )
        )
        session.flush()
        return _to_user_record(user)


def create_file_record(
    database_url: str,
    *,
    file_id: str,
    user_id: str,
    original_filename: str,
    stored_filename: str,
    content_type: str,
    size_bytes: int,
) -> FileRecord:
    file_item = FileItem(
        id=file_id,
        user_id=user_id,
        original_filename=original_filename,
        stored_filename=stored_filename,
        content_type=content_type,
        size_bytes=size_bytes,
        created_at=_utc_now(),
    )
    with session_scope(database_url) as session:
        session.add(file_item)
        session.flush()
        return _to_file_record(file_item)


def list_files(database_url: str) -> list[FileRecord]:
    with session_scope(database_url) as session:
        stmt = select(FileItem).order_by(FileItem.created_at.desc(), FileItem.id.desc())
        rows = session.scalars(stmt).all()
        return [_to_file_record(item) for item in rows]


def get_file_by_id(database_url: str, file_id: str) -> FileRecord | None:
    with session_scope(database_url) as session:
        item = session.get(FileItem, file_id)
        return _to_file_record(item) if item is not None else None


def delete_file_by_id(database_url: str, file_id: str) -> FileRecord | None:
    with session_scope(database_url) as session:
        item = session.get(FileItem, file_id)
        if item is None:
            return None
        record = _to_file_record(item)
        session.delete(item)
        return record


def list_files_by_user(database_url: str, user_id: str) -> list[FileRecord]:
    with session_scope(database_url) as session:
        stmt = (
            select(FileItem)
            .where(FileItem.user_id == user_id)
            .order_by(FileItem.created_at.desc(), FileItem.id.desc())
        )
        rows = session.scalars(stmt).all()
        return [_to_file_record(item) for item in rows]


def get_file_by_id_for_user(
    database_url: str,
    file_id: str,
    user_id: str,
) -> FileRecord | None:
    with session_scope(database_url) as session:
        stmt = select(FileItem).where(
            FileItem.id == file_id,
            FileItem.user_id == user_id,
        )
        item = session.scalar(stmt)
        return _to_file_record(item) if item is not None else None


def delete_file_by_id_for_user(
    database_url: str,
    file_id: str,
    user_id: str,
) -> FileRecord | None:
    with session_scope(database_url) as session:
        stmt = select(FileItem).where(
            FileItem.id == file_id,
            FileItem.user_id == user_id,
        )
        item = session.scalar(stmt)
        if item is None:
            return None
        record = _to_file_record(item)
        session.delete(item)
        return record
