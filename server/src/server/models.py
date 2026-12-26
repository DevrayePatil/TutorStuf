from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    desc,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

EMBEDDING_DIMENSIONS = 1536

JSON_TYPE = JSON().with_variant(JSONB(), "postgresql")
EMBEDDING_TYPE = JSON().with_variant(Vector(EMBEDDING_DIMENSIONS), "postgresql")


class Base(DeclarativeBase):
    """Base class for all TeachStuf SQLAlchemy ORM models."""


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    email: Mapped[str] = mapped_column(
        String(320), nullable=False, unique=True, index=True
    )
    study_track: Mapped[str] = mapped_column(String(50), nullable=False)
    role: Mapped[str] = mapped_column(
        String(20), nullable=False, default="user", server_default="user"
    )
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    refresh_tokens: Mapped[list["RefreshToken"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    files: Mapped[list["FileItem"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    user: Mapped[User] = relationship(back_populates="refresh_tokens")


class FileItem(Base):
    __tablename__ = "files"
    __table_args__ = (
        Index("idx_files_user_id_created_at", "user_id", desc("created_at")),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(255), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    user: Mapped[User] = relationship(back_populates="files")
    book: Mapped["Book | None"] = relationship(
        back_populates="file",
        cascade="all, delete-orphan",
        uselist=False,
    )


class Book(Base):
    __tablename__ = "books"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    file_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("files.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    uploaded_by: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    author: Mapped[str | None] = mapped_column(String(255), nullable=True)
    subject: Mapped[str | None] = mapped_column(String(120), nullable=True)
    page_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending", index=True
    )
    progress_percent: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status_message: Mapped[str] = mapped_column(
        String(255), nullable=False, default="Queued for processing"
    )
    sub_progress_label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    sub_progress_percent: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sub_progress_current: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sub_progress_total: Mapped[int | None] = mapped_column(Integer, nullable=True)
    chapter_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    concept_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    chunk_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    parser_name: Mapped[str] = mapped_column(
        String(32), nullable=False, default="docling", server_default="docling"
    )
    formatting_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    formatting_tokens: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    formatting_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    file: Mapped[FileItem] = relationship(back_populates="book")
    chapters: Mapped[list["Chapter"]] = relationship(
        back_populates="book",
        cascade="all, delete-orphan",
        order_by="Chapter.chapter_number",
    )
    events: Mapped[list["BookEvent"]] = relationship(
        back_populates="book",
        cascade="all, delete-orphan",
        order_by="BookEvent.sequence",
    )
    chunks: Mapped[list["BookChunk"]] = relationship(
        back_populates="book",
        cascade="all, delete-orphan",
    )
    artifacts: Mapped[list["BookArtifact"]] = relationship(
        back_populates="book",
        cascade="all, delete-orphan",
    )
    assets: Mapped[list["BookAsset"]] = relationship(
        back_populates="book",
        cascade="all, delete-orphan",
    )


class BookEvent(Base):
    __tablename__ = "book_events"
    __table_args__ = (Index("idx_book_events_book_seq", "book_id", "sequence"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    book_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False,
    )
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    stage: Mapped[str] = mapped_column(String(32), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    progress_percent: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    book: Mapped[Book] = relationship(back_populates="events")


class Chapter(Base):
    __tablename__ = "chapters"
    __table_args__ = (
        UniqueConstraint("book_id", "chapter_number", name="uq_chapters_book_number"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    book_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    chapter_number: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    content: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    raw_content: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    parser_markdown: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    formatted_markdown: Mapped[str | None] = mapped_column(Text, nullable=True)
    formatting_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="skipped", server_default="skipped"
    )
    formatting_notes: Mapped[list[Any]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )
    start_page: Mapped[int] = mapped_column(Integer, nullable=False)
    end_page: Mapped[int] = mapped_column(Integer, nullable=False)

    book: Mapped[Book] = relationship(back_populates="chapters")
    concepts: Mapped[list["Concept"]] = relationship(
        back_populates="chapter",
        cascade="all, delete-orphan",
        order_by="Concept.order_index",
    )
    chunks: Mapped[list["BookChunk"]] = relationship(
        back_populates="chapter",
        cascade="all, delete-orphan",
    )
    assessments: Mapped[list["ChapterAssessment"]] = relationship(
        back_populates="chapter",
        cascade="all, delete-orphan",
    )


class Concept(Base):
    __tablename__ = "concepts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    chapter_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("chapters.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    order_index: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    key_points: Mapped[list[Any]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )
    examples: Mapped[list[Any]] = mapped_column(JSON_TYPE, nullable=False, default=list)
    difficulty: Mapped[str] = mapped_column(
        String(20), nullable=False, default="intermediate"
    )
    page_ref: Mapped[int | None] = mapped_column(Integer, nullable=True)

    chapter: Mapped[Chapter] = relationship(back_populates="concepts")


class BookChunk(Base):
    __tablename__ = "book_chunks"
    __table_args__ = (Index("idx_book_chunks_book_chapter", "book_id", "chapter_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    book_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False,
    )
    chapter_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("chapters.id", ondelete="CASCADE"),
        nullable=False,
    )
    concept_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("concepts.id", ondelete="SET NULL"),
        nullable=True,
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float] | None] = mapped_column(EMBEDDING_TYPE, nullable=True)

    book: Mapped[Book] = relationship(back_populates="chunks")
    chapter: Mapped[Chapter] = relationship(back_populates="chunks")


class BookArtifact(Base):
    __tablename__ = "book_artifacts"
    __table_args__ = (
        UniqueConstraint("book_id", "artifact_type", name="uq_book_artifacts_type"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    book_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    artifact_type: Mapped[str] = mapped_column(String(32), nullable=False)
    parser_name: Mapped[str] = mapped_column(String(32), nullable=False)
    model_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    storage_path: Mapped[str] = mapped_column(Text, nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="ready")
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSON_TYPE, nullable=False, default=dict
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    book: Mapped[Book] = relationship(back_populates="artifacts")


class BookAsset(Base):
    __tablename__ = "book_assets"
    __table_args__ = (Index("idx_book_assets_book_page", "book_id", "page_number"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    book_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False,
    )
    asset_type: Mapped[str] = mapped_column(String(24), nullable=False)
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    caption: Mapped[str | None] = mapped_column(Text, nullable=True)
    bbox: Mapped[dict[str, Any] | None] = mapped_column(JSON_TYPE, nullable=True)
    storage_path: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(64), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    book: Mapped[Book] = relationship(back_populates="assets")


class ChapterAssessment(Base):
    __tablename__ = "chapter_assessments"
    __table_args__ = (
        Index("idx_chapter_assessments_book_chapter", "book_id", "chapter_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    book_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False,
    )
    chapter_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("chapters.id", ondelete="CASCADE"),
        nullable=False,
    )
    created_by: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    question_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    questions_json: Mapped[list[Any]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    chapter: Mapped[Chapter] = relationship(back_populates="assessments")
    attempts: Mapped[list["ChapterAssessmentAttempt"]] = relationship(
        back_populates="assessment",
        cascade="all, delete-orphan",
        order_by="desc(ChapterAssessmentAttempt.completed_at)",
    )


class ChapterAssessmentAttempt(Base):
    __tablename__ = "chapter_assessment_attempts"
    __table_args__ = (
        Index(
            "idx_assessment_attempts_user_completed",
            "user_id",
            desc("completed_at"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    assessment_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("chapter_assessments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    answers_json: Mapped[dict[str, Any]] = mapped_column(
        JSON_TYPE, nullable=False, default=dict
    )
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    total_questions: Mapped[int] = mapped_column(Integer, nullable=False)
    score_percent: Mapped[int] = mapped_column(Integer, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    assessment: Mapped[ChapterAssessment] = relationship(back_populates="attempts")


class UserLibraryBook(Base):
    __tablename__ = "user_library_books"
    __table_args__ = (
        UniqueConstraint("user_id", "book_id", name="uq_user_library_user_book"),
        Index("idx_user_library_user_added", "user_id", desc("added_at")),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    book_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False,
    )
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class TutorChatMessage(Base):
    __tablename__ = "tutor_messages"
    __table_args__ = (
        Index(
            "idx_tutor_messages_scope",
            "user_id",
            "book_id",
            "chapter_id",
            "created_at",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    book_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False,
    )
    chapter_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("chapters.id", ondelete="CASCADE"),
        nullable=True,
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    sources_json: Mapped[list[Any]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )
    retrieval_mode: Mapped[str | None] = mapped_column(String(24), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
