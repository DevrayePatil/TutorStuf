import math
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import Float, bindparam, cast, delete, func, select

from server.db import session_scope
from server.models import (
    EMBEDDING_DIMENSIONS,
    Book,
    BookArtifact,
    BookAsset,
    BookChunk,
    BookEvent,
    Chapter,
    ChapterAssessment,
    ChapterAssessmentAttempt,
    Concept,
    FileItem,
    TutorChatMessage,
    UserLibraryBook,
)


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _format_ts(dt: datetime) -> str:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC).isoformat()
    return dt.astimezone(UTC).isoformat()


@dataclass(frozen=True)
class PreparedConcept:
    title: str
    explanation: str
    key_points: list[str]
    examples: list[str]
    difficulty: str
    page_ref: int | None


@dataclass(frozen=True)
class PreparedChunk:
    page_number: int
    content: str
    embedding: list[float] | None


@dataclass(frozen=True)
class PreparedChapter:
    chapter_number: int
    title: str
    summary: str
    content: str
    start_page: int
    end_page: int
    concepts: list[PreparedConcept]
    chunks: list[PreparedChunk]
    raw_content: str = ""
    parser_markdown: str = ""
    formatted_markdown: str | None = None
    formatting_status: str = "skipped"
    formatting_notes: list[dict[str, Any]] | None = None


@dataclass(frozen=True)
class PreparedArtifact:
    artifact_type: str
    parser_name: str
    model_name: str | None
    storage_path: str
    content_type: str
    size_bytes: int
    sha256: str
    status: str
    error_message: str | None
    metadata_json: dict[str, Any]


@dataclass(frozen=True)
class PreparedAsset:
    asset_id: str
    asset_type: str
    page_number: int
    caption: str | None
    bbox: dict[str, Any] | None
    storage_path: str
    mime_type: str
    size_bytes: int


def _serialize_event(event: BookEvent) -> dict[str, Any]:
    return {
        "id": event.id,
        "sequence": event.sequence,
        "stage": event.stage,
        "message": event.message,
        "progress_percent": event.progress_percent,
        "created_at": _format_ts(event.created_at),
    }


def _serialize_book_base(book: Book, file_item: FileItem) -> dict[str, Any]:
    return {
        "id": book.id,
        "file_id": book.file_id,
        "original_filename": file_item.original_filename,
        "size_bytes": file_item.size_bytes,
        "title": book.title,
        "author": book.author,
        "subject": book.subject,
        "page_count": book.page_count,
        "status": book.status,
        "progress_percent": book.progress_percent,
        "status_message": book.status_message,
        "sub_progress_label": book.sub_progress_label,
        "sub_progress_percent": book.sub_progress_percent,
        "sub_progress_current": book.sub_progress_current,
        "sub_progress_total": book.sub_progress_total,
        "chapter_count": book.chapter_count,
        "concept_count": book.concept_count,
        "chunk_count": book.chunk_count,
        "parser_name": book.parser_name,
        "formatting_enabled": book.formatting_enabled,
        "formatting_tokens": book.formatting_tokens,
        "formatting_cost_usd": book.formatting_cost_usd,
        "error_message": book.error_message,
        "created_at": _format_ts(book.created_at),
        "updated_at": _format_ts(book.updated_at),
    }


def create_book_with_event(
    database_url: str,
    *,
    file_id: str,
    uploaded_by: str,
    title: str,
    author: str | None,
    subject: str | None,
) -> dict[str, Any]:
    now = _utc_now()
    book_id = str(uuid.uuid4())
    with session_scope(database_url) as session:
        file_item = session.get(FileItem, file_id)
        if file_item is None:
            raise ValueError("Source file record not found")

        book = Book(
            id=book_id,
            file_id=file_id,
            uploaded_by=uploaded_by,
            title=title.strip(),
            author=author.strip() if author and author.strip() else None,
            subject=subject.strip() if subject and subject.strip() else None,
            page_count=0,
            status="pending",
            progress_percent=5,
            status_message="PDF uploaded. Queued for extraction.",
            sub_progress_label="Queued for worker",
            sub_progress_percent=None,
            sub_progress_current=None,
            sub_progress_total=None,
            chapter_count=0,
            concept_count=0,
            chunk_count=0,
            error_message=None,
            created_at=now,
            updated_at=now,
        )
        session.add(book)
        session.flush()

        event = BookEvent(
            id=str(uuid.uuid4()),
            book_id=book_id,
            sequence=1,
            stage="pending",
            message=(
                f"Uploaded '{file_item.original_filename}'. "
                "Queued for chapter extraction and chunking."
            ),
            progress_percent=5,
            created_at=now,
        )
        session.add(event)
        session.flush()

        data = _serialize_book_base(book, file_item)
        data["chapters"] = []
        data["events"] = [_serialize_event(event)]
        return data


def record_book_progress(
    database_url: str,
    book_id: str,
    *,
    status: str,
    progress_percent: int,
    message: str,
    page_count: int | None = None,
    error_message: str | None = None,
    sub_progress_label: str | None = None,
    sub_progress_percent: int | None = None,
    sub_progress_current: int | None = None,
    sub_progress_total: int | None = None,
) -> None:
    now = _utc_now()
    clamped = max(0, min(100, progress_percent))
    with session_scope(database_url) as session:
        book = session.get(Book, book_id)
        if book is None:
            return

        book.status = status
        book.progress_percent = clamped
        book.status_message = message[:255]
        book.sub_progress_label = (
            sub_progress_label[:120] if sub_progress_label is not None else None
        )
        book.sub_progress_percent = (
            max(0, min(100, sub_progress_percent))
            if sub_progress_percent is not None
            else None
        )
        book.sub_progress_current = sub_progress_current
        book.sub_progress_total = sub_progress_total
        if page_count is not None:
            book.page_count = page_count
        if error_message is not None:
            book.error_message = error_message
        elif status != "failed":
            book.error_message = None
        book.updated_at = now

        last_seq = session.scalar(
            select(func.max(BookEvent.sequence)).where(BookEvent.book_id == book_id)
        )
        next_seq = (last_seq or 0) + 1
        session.add(
            BookEvent(
                id=str(uuid.uuid4()),
                book_id=book_id,
                sequence=next_seq,
                stage=status,
                message=message,
                progress_percent=clamped,
                created_at=now,
            )
        )


def reset_book_for_reprocess(database_url: str, book_id: str) -> dict[str, Any] | None:
    now = _utc_now()
    with session_scope(database_url) as session:
        book = session.get(Book, book_id)
        if book is None:
            return None
        file_item = session.get(FileItem, book.file_id)
        if file_item is None:
            return None

        session.execute(delete(BookEvent).where(BookEvent.book_id == book_id))
        book.status = "pending"
        book.progress_percent = 5
        book.status_message = "Re-queued for extraction."
        book.sub_progress_label = "Queued for worker"
        book.sub_progress_percent = None
        book.sub_progress_current = None
        book.sub_progress_total = None
        book.error_message = None
        book.updated_at = now

        event = BookEvent(
            id=str(uuid.uuid4()),
            book_id=book_id,
            sequence=1,
            stage="pending",
            message="Re-processing requested by admin. Queued for extraction.",
            progress_percent=5,
            created_at=now,
        )
        session.add(event)
        session.flush()
        return _serialize_book_base(book, file_item)


def get_book_source_file(
    database_url: str, book_id: str
) -> tuple[str, str, str, str] | None:
    """Return (book_title, owner_user_id, stored_filename, original_filename)."""
    with session_scope(database_url) as session:
        book = session.get(Book, book_id)
        if book is None:
            return None
        file_item = session.get(FileItem, book.file_id)
        if file_item is None:
            return None
        return (
            book.title,
            file_item.user_id,
            file_item.stored_filename,
            file_item.original_filename,
        )


def replace_book_contents(
    database_url: str,
    book_id: str,
    *,
    page_count: int,
    chapters: list[PreparedChapter],
    parser_name: str = "docling",
    formatting_enabled: bool = False,
    formatting_tokens: int = 0,
    formatting_cost_usd: float | None = None,
    artifacts: list[PreparedArtifact] | None = None,
    assets: list[PreparedAsset] | None = None,
) -> tuple[int, int, int]:
    """Atomically replace parsed chapters, artifacts, and assets; mark book ready."""
    now = _utc_now()
    total_concepts = 0
    total_chunks = 0

    with session_scope(database_url) as session:
        book = session.get(Book, book_id)
        if book is None:
            return 0, 0, 0

        # Cascade removes concepts and chunks belonging to old chapters.
        session.execute(delete(BookChunk).where(BookChunk.book_id == book_id))
        session.execute(delete(Chapter).where(Chapter.book_id == book_id))
        if artifacts is not None:
            session.execute(delete(BookArtifact).where(BookArtifact.book_id == book_id))
        if assets is not None:
            session.execute(delete(BookAsset).where(BookAsset.book_id == book_id))
        session.flush()

        for chapter_data in chapters:
            chapter_id = str(uuid.uuid4())
            chapter = Chapter(
                id=chapter_id,
                book_id=book_id,
                chapter_number=chapter_data.chapter_number,
                title=chapter_data.title[:255],
                summary=chapter_data.summary,
                content=chapter_data.content,
                raw_content=chapter_data.raw_content,
                parser_markdown=chapter_data.parser_markdown,
                formatted_markdown=chapter_data.formatted_markdown,
                formatting_status=chapter_data.formatting_status,
                formatting_notes=chapter_data.formatting_notes or [],
                start_page=chapter_data.start_page,
                end_page=chapter_data.end_page,
            )
            session.add(chapter)

            for order_idx, concept_data in enumerate(chapter_data.concepts, start=1):
                total_concepts += 1
                session.add(
                    Concept(
                        id=str(uuid.uuid4()),
                        chapter_id=chapter_id,
                        order_index=order_idx,
                        title=concept_data.title[:255],
                        explanation=concept_data.explanation,
                        key_points=concept_data.key_points,
                        examples=concept_data.examples,
                        difficulty=concept_data.difficulty,
                        page_ref=concept_data.page_ref,
                    )
                )

            for chunk_idx, chunk_data in enumerate(chapter_data.chunks):
                total_chunks += 1
                session.add(
                    BookChunk(
                        id=str(uuid.uuid4()),
                        book_id=book_id,
                        chapter_id=chapter_id,
                        concept_id=None,
                        chunk_index=chunk_idx,
                        page_number=chunk_data.page_number,
                        content=chunk_data.content,
                        embedding=chunk_data.embedding,
                    )
                )

        if artifacts:
            for art in artifacts:
                session.add(
                    BookArtifact(
                        id=str(uuid.uuid4()),
                        book_id=book_id,
                        artifact_type=art.artifact_type,
                        parser_name=art.parser_name,
                        model_name=art.model_name,
                        storage_path=art.storage_path,
                        content_type=art.content_type,
                        size_bytes=art.size_bytes,
                        sha256=art.sha256,
                        status=art.status,
                        error_message=art.error_message,
                        metadata_json=art.metadata_json,
                        created_at=now,
                    )
                )

        if assets:
            for asset in assets:
                session.add(
                    BookAsset(
                        id=asset.asset_id,
                        book_id=book_id,
                        asset_type=asset.asset_type,
                        page_number=asset.page_number,
                        caption=asset.caption,
                        bbox=asset.bbox,
                        storage_path=asset.storage_path,
                        mime_type=asset.mime_type,
                        size_bytes=asset.size_bytes,
                        created_at=now,
                    )
                )

        book.page_count = page_count
        book.chapter_count = len(chapters)
        book.concept_count = total_concepts
        book.chunk_count = total_chunks
        book.parser_name = parser_name
        book.formatting_enabled = formatting_enabled
        book.formatting_tokens = formatting_tokens
        book.formatting_cost_usd = formatting_cost_usd
        book.status = "ready"
        book.progress_percent = 100
        book.sub_progress_label = "All sub-steps complete"
        book.sub_progress_percent = 100
        book.sub_progress_current = None
        book.sub_progress_total = None
        book.status_message = (
            f"Ready ({parser_name}): {page_count} pages, {len(chapters)} chapters"
            + (f", {total_concepts} concepts" if total_concepts else "")
            + (f", {total_chunks} chunks" if total_chunks else "")
            + "."
        )[:255]
        book.error_message = None
        book.updated_at = now

        last_seq = session.scalar(
            select(func.max(BookEvent.sequence)).where(BookEvent.book_id == book_id)
        )
        session.add(
            BookEvent(
                id=str(uuid.uuid4()),
                book_id=book_id,
                sequence=(last_seq or 0) + 1,
                stage="ready",
                message=(
                    f"Saved to PostgreSQL ({parser_name}): {len(chapters)} chapters, "
                    f"{len(artifacts or [])} artifacts, {len(assets or [])} assets"
                    + (
                        f", {total_concepts} concepts, {total_chunks} chunks"
                        if (total_concepts or total_chunks)
                        else ""
                    )
                    + "."
                ),
                progress_percent=100,
                created_at=now,
            )
        )

    return len(chapters), total_concepts, total_chunks


def upsert_ai_formatting_result(
    database_url: str,
    book_id: str,
    *,
    chapter_updates: list[dict[str, Any]],
    artifact: PreparedArtifact,
    formatting_tokens: int,
    formatting_cost_usd: float,
) -> None:
    """Persist only AI-formatted output without overwriting raw or parser artifacts."""
    now = _utc_now()
    with session_scope(database_url) as session:
        book = session.get(Book, book_id)
        if book is None:
            return

        for update in chapter_updates:
            chapter = session.get(Chapter, update["chapter_id"])
            if chapter is None or chapter.book_id != book_id:
                continue
            chapter.formatted_markdown = update["formatted_markdown"]
            chapter.formatting_status = update["formatting_status"]
            chapter.formatting_notes = update["formatting_notes"]
            if update["formatted_markdown"]:
                chapter.content = update["formatted_markdown"]

        session.execute(
            delete(BookArtifact).where(
                BookArtifact.book_id == book_id,
                BookArtifact.artifact_type == artifact.artifact_type,
            )
        )
        session.add(
            BookArtifact(
                id=str(uuid.uuid4()),
                book_id=book_id,
                artifact_type=artifact.artifact_type,
                parser_name=artifact.parser_name,
                model_name=artifact.model_name,
                storage_path=artifact.storage_path,
                content_type=artifact.content_type,
                size_bytes=artifact.size_bytes,
                sha256=artifact.sha256,
                status=artifact.status,
                error_message=artifact.error_message,
                metadata_json=artifact.metadata_json,
                created_at=now,
            )
        )

        book.formatting_enabled = True
        book.formatting_tokens = formatting_tokens
        book.formatting_cost_usd = formatting_cost_usd
        book.status = "ready"
        book.progress_percent = 100
        book.sub_progress_label = "Formatting complete"
        book.sub_progress_percent = 100
        book.sub_progress_current = None
        book.sub_progress_total = None
        book.status_message = (
            f"Formatting pass complete ({formatting_tokens} tokens, "
            f"${formatting_cost_usd:.5f})."
        )[:255]
        book.updated_at = now

        last_seq = session.scalar(
            select(func.max(BookEvent.sequence)).where(BookEvent.book_id == book_id)
        )
        session.add(
            BookEvent(
                id=str(uuid.uuid4()),
                book_id=book_id,
                sequence=(last_seq or 0) + 1,
                stage="ready",
                message=book.status_message,
                progress_percent=100,
                created_at=now,
            )
        )


def list_book_artifacts(database_url: str, book_id: str) -> list[dict[str, Any]]:
    with session_scope(database_url) as session:
        rows = session.scalars(
            select(BookArtifact)
            .where(BookArtifact.book_id == book_id)
            .order_by(BookArtifact.artifact_type)
        ).all()
        return [
            {
                "id": art.id,
                "artifact_type": art.artifact_type,
                "parser_name": art.parser_name,
                "model_name": art.model_name,
                "content_type": art.content_type,
                "size_bytes": art.size_bytes,
                "sha256": art.sha256,
                "status": art.status,
                "error_message": art.error_message,
                "metadata_json": art.metadata_json or {},
                "created_at": _format_ts(art.created_at),
            }
            for art in rows
        ]


def get_book_artifact(
    database_url: str, book_id: str, artifact_type: str
) -> dict[str, Any] | None:
    with session_scope(database_url) as session:
        art = session.scalar(
            select(BookArtifact).where(
                BookArtifact.book_id == book_id,
                BookArtifact.artifact_type == artifact_type,
            )
        )
        if art is None:
            return None
        return {
            "id": art.id,
            "artifact_type": art.artifact_type,
            "parser_name": art.parser_name,
            "model_name": art.model_name,
            "storage_path": art.storage_path,
            "content_type": art.content_type,
            "size_bytes": art.size_bytes,
            "sha256": art.sha256,
            "status": art.status,
            "error_message": art.error_message,
            "metadata_json": art.metadata_json or {},
            "created_at": _format_ts(art.created_at),
        }


def list_book_assets(database_url: str, book_id: str) -> list[dict[str, Any]]:
    with session_scope(database_url) as session:
        rows = session.scalars(
            select(BookAsset)
            .where(BookAsset.book_id == book_id)
            .order_by(BookAsset.page_number, BookAsset.created_at)
        ).all()
        return [
            {
                "id": asset.id,
                "asset_type": asset.asset_type,
                "page_number": asset.page_number,
                "caption": asset.caption,
                "bbox": asset.bbox,
                "mime_type": asset.mime_type,
                "size_bytes": asset.size_bytes,
                "url": f"/api/books/{book_id}/assets/{asset.id}",
                "created_at": _format_ts(asset.created_at),
            }
            for asset in rows
        ]


def get_book_asset(
    database_url: str, book_id: str, asset_id: str
) -> dict[str, Any] | None:
    with session_scope(database_url) as session:
        asset = session.scalar(
            select(BookAsset).where(
                BookAsset.id == asset_id, BookAsset.book_id == book_id
            )
        )
        if asset is None:
            return None
        return {
            "id": asset.id,
            "storage_path": asset.storage_path,
            "mime_type": asset.mime_type,
            "page_number": asset.page_number,
            "caption": asset.caption,
        }


def mark_interrupted_books_failed(database_url: str) -> int:
    """Mark in-flight book jobs interrupted by a server restart as failed."""
    active_statuses = (
        "pending",
        "extracting",
        "chaptering",
        "formatting",
        "analyzing",
        "chunking",
        "embedding",
        "saving",
    )
    now = _utc_now()
    with session_scope(database_url) as session:
        rows = session.scalars(
            select(Book).where(Book.status.in_(active_statuses))
        ).all()
        for book in rows:
            book.status = "failed"
            book.error_message = (
                "Processing was interrupted by a server restart. "
                "Click Retry processing to run again."
            )
            book.status_message = "Interrupted by server restart."
            book.sub_progress_label = "Interrupted by server restart"
            book.sub_progress_percent = None
            book.sub_progress_current = None
            book.sub_progress_total = None
            book.updated_at = now
            last_seq = session.scalar(
                select(func.max(BookEvent.sequence)).where(BookEvent.book_id == book.id)
            )
            session.add(
                BookEvent(
                    id=str(uuid.uuid4()),
                    book_id=book.id,
                    sequence=(last_seq or 0) + 1,
                    stage="failed",
                    message=book.error_message,
                    progress_percent=book.progress_percent,
                    created_at=now,
                )
            )
        return len(rows)


def list_chapters_for_formatting(
    database_url: str, book_id: str
) -> list[dict[str, Any]]:
    with session_scope(database_url) as session:
        chapters = session.scalars(
            select(Chapter)
            .where(Chapter.book_id == book_id)
            .order_by(Chapter.chapter_number)
        ).all()
        return [
            {
                "id": ch.id,
                "chapter_number": ch.chapter_number,
                "title": ch.title,
                "start_page": ch.start_page,
                "end_page": ch.end_page,
                "parser_markdown": ch.parser_markdown or ch.content,
            }
            for ch in chapters
        ]


def list_books(database_url: str) -> list[dict[str, Any]]:
    with session_scope(database_url) as session:
        stmt = (
            select(Book, FileItem)
            .join(FileItem, Book.file_id == FileItem.id)
            .order_by(Book.created_at.desc())
        )
        rows = session.execute(stmt).all()
        return [_serialize_book_base(book, file_item) for book, file_item in rows]


def get_book_detail(database_url: str, book_id: str) -> dict[str, Any] | None:
    with session_scope(database_url) as session:
        row = session.execute(
            select(Book, FileItem)
            .join(FileItem, Book.file_id == FileItem.id)
            .where(Book.id == book_id)
        ).first()
        if row is None:
            return None
        book, file_item = row

        chapters = session.scalars(
            select(Chapter)
            .where(Chapter.book_id == book_id)
            .order_by(Chapter.chapter_number)
        ).all()

        concept_counts: dict[str, int] = {}
        if chapters:
            chapter_ids = [ch.id for ch in chapters]
            count_rows = session.execute(
                select(Concept.chapter_id, func.count(Concept.id))
                .where(Concept.chapter_id.in_(chapter_ids))
                .group_by(Concept.chapter_id)
            ).all()
            concept_counts = {cid: int(cnt) for cid, cnt in count_rows}

        events = session.scalars(
            select(BookEvent)
            .where(BookEvent.book_id == book_id)
            .order_by(BookEvent.sequence)
        ).all()

        data = _serialize_book_base(book, file_item)
        data["chapters"] = [
            {
                "id": ch.id,
                "chapter_number": ch.chapter_number,
                "title": ch.title,
                "summary": ch.summary,
                "start_page": ch.start_page,
                "end_page": ch.end_page,
                "concept_count": concept_counts.get(ch.id, 0),
            }
            for ch in chapters
        ]
        data["events"] = [_serialize_event(ev) for ev in events]
        return data


def get_chapter_detail(
    database_url: str, book_id: str, chapter_id: str
) -> dict[str, Any] | None:
    with session_scope(database_url) as session:
        chapter = session.scalar(
            select(Chapter).where(Chapter.id == chapter_id, Chapter.book_id == book_id)
        )
        if chapter is None:
            return None

        concepts = session.scalars(
            select(Concept)
            .where(Concept.chapter_id == chapter_id)
            .order_by(Concept.order_index)
        ).all()

        full_content = chapter.content
        if not full_content.strip():
            # Fallback for books ingested before chapters.content was added.
            chunks = session.scalars(
                select(BookChunk)
                .where(BookChunk.chapter_id == chapter_id)
                .order_by(BookChunk.chunk_index)
            ).all()
            full_content = "\n\n".join(c.content for c in chunks if c.content.strip())

        return {
            "id": chapter.id,
            "book_id": chapter.book_id,
            "chapter_number": chapter.chapter_number,
            "title": chapter.title,
            "summary": chapter.summary,
            "content": full_content,
            "raw_content": chapter.raw_content,
            "parser_markdown": chapter.parser_markdown,
            "formatted_markdown": chapter.formatted_markdown,
            "formatting_status": chapter.formatting_status,
            "formatting_notes": list(chapter.formatting_notes or []),
            "start_page": chapter.start_page,
            "end_page": chapter.end_page,
            "concept_count": len(concepts),
            "concepts": [
                {
                    "id": c.id,
                    "order_index": c.order_index,
                    "title": c.title,
                    "explanation": c.explanation,
                    "key_points": [str(p) for p in (c.key_points or [])],
                    "examples": [str(e) for e in (c.examples or [])],
                    "difficulty": c.difficulty,
                    "page_ref": c.page_ref,
                }
                for c in concepts
            ],
        }


def delete_book(database_url: str, book_id: str) -> tuple[str, str] | None:
    """Delete book and its source file record. Returns (owner_user_id, stored_filename)."""
    with session_scope(database_url) as session:
        book = session.get(Book, book_id)
        if book is None:
            return None
        file_item = session.get(FileItem, book.file_id)
        disk_info = (
            (file_item.user_id, file_item.stored_filename) if file_item else None
        )
        if file_item is not None:
            session.delete(file_item)
        else:
            session.delete(book)
        return disk_info


def _cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    dot = sum(a * b for a, b in zip(vec_a, vec_b, strict=False))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def search_book_chunks(
    database_url: str,
    *,
    book_id: str,
    query_embedding: list[float],
    chapter_id: str | None = None,
    limit: int = 5,
) -> list[dict[str, Any]]:
    with session_scope(database_url) as session:
        bind = session.get_bind()
        is_postgres = bind.dialect.name == "postgresql"

        if is_postgres:
            query_param = cast(
                bindparam(
                    "query_vec",
                    value=query_embedding,
                    type_=Vector(EMBEDDING_DIMENSIONS),
                ),
                Vector(EMBEDDING_DIMENSIONS),
            )
            distance = BookChunk.embedding.op("<=>", return_type=Float)(
                query_param
            ).label("distance")
            stmt = (
                select(BookChunk, Chapter, distance)
                .join(Chapter, BookChunk.chapter_id == Chapter.id)
                .where(
                    BookChunk.book_id == book_id,
                    BookChunk.embedding.is_not(None),
                )
            )
            if chapter_id:
                stmt = stmt.where(BookChunk.chapter_id == chapter_id)
            stmt = stmt.order_by(distance).limit(limit)
            rows = session.execute(stmt).all()
            return [
                {
                    "chunk_id": chunk.id,
                    "chapter_id": chapter.id,
                    "chapter_number": chapter.chapter_number,
                    "chapter_title": chapter.title,
                    "page_number": chunk.page_number,
                    "content": chunk.content,
                    "similarity": round(max(0.0, 1.0 - float(dist)), 4),
                }
                for chunk, chapter, dist in rows
            ]

        # SQLite fallback for unit tests
        stmt_sqlite = (
            select(BookChunk, Chapter)
            .join(Chapter, BookChunk.chapter_id == Chapter.id)
            .where(BookChunk.book_id == book_id)
        )
        if chapter_id:
            stmt_sqlite = stmt_sqlite.where(BookChunk.chapter_id == chapter_id)
        scored: list[dict[str, Any]] = []
        for chunk, chapter in session.execute(stmt_sqlite).all():
            if not chunk.embedding:
                continue
            sim = _cosine_similarity(query_embedding, list(chunk.embedding))
            scored.append(
                {
                    "chunk_id": chunk.id,
                    "chapter_id": chapter.id,
                    "chapter_number": chapter.chapter_number,
                    "chapter_title": chapter.title,
                    "page_number": chunk.page_number,
                    "content": chunk.content,
                    "similarity": round(sim, 4),
                }
            )
        scored.sort(key=lambda item: item["similarity"], reverse=True)
        return scored[:limit]


def _serialize_attempt(attempt: ChapterAssessmentAttempt) -> dict[str, Any]:
    return {
        "id": attempt.id,
        "assessment_id": attempt.assessment_id,
        "score": attempt.score,
        "total_questions": attempt.total_questions,
        "score_percent": attempt.score_percent,
        "answers": {str(k): int(v) for k, v in (attempt.answers_json or {}).items()},
        "completed_at": _format_ts(attempt.completed_at),
    }


def _serialize_assessment(
    assessment: ChapterAssessment,
    chapter: Chapter,
    *,
    latest_attempt: ChapterAssessmentAttempt | None = None,
) -> dict[str, Any]:
    return {
        "id": assessment.id,
        "book_id": assessment.book_id,
        "chapter_id": assessment.chapter_id,
        "chapter_number": chapter.chapter_number,
        "chapter_title": chapter.title,
        "questions": list(assessment.questions_json or []),
        "created_at": _format_ts(assessment.created_at),
        "latest_attempt": (
            _serialize_attempt(latest_attempt) if latest_attempt is not None else None
        ),
    }


def save_chapter_assessment(
    database_url: str,
    *,
    book_id: str,
    chapter_id: str,
    created_by: str,
    questions: list[dict[str, Any]],
) -> dict[str, Any]:
    now = _utc_now()
    with session_scope(database_url) as session:
        chapter = session.scalar(
            select(Chapter).where(Chapter.id == chapter_id, Chapter.book_id == book_id)
        )
        if chapter is None:
            raise ValueError("Chapter not found")
        record = ChapterAssessment(
            id=str(uuid.uuid4()),
            book_id=book_id,
            chapter_id=chapter_id,
            created_by=created_by,
            question_count=len(questions),
            questions_json=questions,
            created_at=now,
        )
        session.add(record)
        session.flush()
        return _serialize_assessment(record, chapter)


def get_latest_chapter_assessment(
    database_url: str,
    *,
    book_id: str,
    chapter_id: str,
    user_id: str,
) -> dict[str, Any] | None:
    with session_scope(database_url) as session:
        row = session.execute(
            select(ChapterAssessment, Chapter)
            .join(Chapter, Chapter.id == ChapterAssessment.chapter_id)
            .where(
                ChapterAssessment.book_id == book_id,
                ChapterAssessment.chapter_id == chapter_id,
            )
            .order_by(ChapterAssessment.created_at.desc())
            .limit(1)
        ).first()
        if row is None:
            return None
        assessment, chapter = row
        latest_attempt = session.scalar(
            select(ChapterAssessmentAttempt)
            .where(
                ChapterAssessmentAttempt.assessment_id == assessment.id,
                ChapterAssessmentAttempt.user_id == user_id,
            )
            .order_by(ChapterAssessmentAttempt.completed_at.desc())
            .limit(1)
        )
        return _serialize_assessment(
            assessment,
            chapter,
            latest_attempt=latest_attempt,
        )


def get_assessment_for_user(
    database_url: str,
    *,
    assessment_id: str,
    user_id: str,
) -> dict[str, Any] | None:
    with session_scope(database_url) as session:
        row = session.execute(
            select(ChapterAssessment, Chapter)
            .join(Chapter, Chapter.id == ChapterAssessment.chapter_id)
            .where(ChapterAssessment.id == assessment_id)
        ).first()
        if row is None:
            return None
        assessment, chapter = row
        latest_attempt = session.scalar(
            select(ChapterAssessmentAttempt)
            .where(
                ChapterAssessmentAttempt.assessment_id == assessment.id,
                ChapterAssessmentAttempt.user_id == user_id,
            )
            .order_by(ChapterAssessmentAttempt.completed_at.desc())
            .limit(1)
        )
        return _serialize_assessment(
            assessment,
            chapter,
            latest_attempt=latest_attempt,
        )


def submit_chapter_assessment_attempt(
    database_url: str,
    *,
    book_id: str,
    chapter_id: str,
    assessment_id: str,
    user_id: str,
    answers: dict[str, int],
) -> dict[str, Any] | None:
    now = _utc_now()
    with session_scope(database_url) as session:
        assessment = session.scalar(
            select(ChapterAssessment).where(
                ChapterAssessment.id == assessment_id,
                ChapterAssessment.book_id == book_id,
                ChapterAssessment.chapter_id == chapter_id,
            )
        )
        if assessment is None:
            return None

        questions = list(assessment.questions_json or [])
        total = len(questions)
        if total == 0:
            raise ValueError("Assessment contains no questions")

        valid_answers: dict[str, int] = {}
        score = 0
        for q in questions:
            q_id = str(q.get("id", ""))
            if not q_id or q_id not in answers:
                continue
            chosen = answers[q_id]
            if not isinstance(chosen, int) or not (0 <= chosen <= 3):
                continue
            valid_answers[q_id] = chosen
            if chosen == int(q.get("correct_index", -1)):
                score += 1

        score_percent = round((score / total) * 100)
        attempt = ChapterAssessmentAttempt(
            id=str(uuid.uuid4()),
            assessment_id=assessment.id,
            user_id=user_id,
            answers_json=valid_answers,
            score=score,
            total_questions=total,
            score_percent=score_percent,
            completed_at=now,
        )
        session.add(attempt)
        session.flush()
        return _serialize_attempt(attempt)


def list_completed_assessments_for_user(
    database_url: str,
    *,
    user_id: str,
) -> list[dict[str, Any]]:
    with session_scope(database_url) as session:
        rows = session.execute(
            select(ChapterAssessmentAttempt, ChapterAssessment, Chapter, Book)
            .join(
                ChapterAssessment,
                ChapterAssessment.id == ChapterAssessmentAttempt.assessment_id,
            )
            .join(Chapter, Chapter.id == ChapterAssessment.chapter_id)
            .join(Book, Book.id == ChapterAssessment.book_id)
            .where(ChapterAssessmentAttempt.user_id == user_id)
            .order_by(ChapterAssessmentAttempt.completed_at.desc())
        ).all()

        results: list[dict[str, Any]] = []
        for attempt, assessment, chapter, book in rows:
            results.append(
                {
                    "attempt_id": attempt.id,
                    "assessment_id": assessment.id,
                    "book_id": book.id,
                    "book_title": book.title,
                    "book_subject": book.subject,
                    "chapter_id": chapter.id,
                    "chapter_number": chapter.chapter_number,
                    "chapter_title": chapter.title,
                    "score": attempt.score,
                    "total_questions": attempt.total_questions,
                    "score_percent": attempt.score_percent,
                    "completed_at": _format_ts(attempt.completed_at),
                }
            )
        return results


def list_user_library_book_ids(database_url: str, *, user_id: str) -> list[str]:
    with session_scope(database_url) as session:
        rows = session.scalars(
            select(UserLibraryBook.book_id)
            .where(UserLibraryBook.user_id == user_id)
            .order_by(UserLibraryBook.added_at.desc())
        ).all()
        return [str(book_id) for book_id in rows]


def add_book_to_user_library(
    database_url: str,
    *,
    user_id: str,
    book_id: str,
) -> list[str] | None:
    now = _utc_now()
    with session_scope(database_url) as session:
        book_exists = session.scalar(select(Book.id).where(Book.id == book_id))
        if book_exists is None:
            return None
        existing = session.scalar(
            select(UserLibraryBook.id).where(
                UserLibraryBook.user_id == user_id,
                UserLibraryBook.book_id == book_id,
            )
        )
        if existing is None:
            session.add(
                UserLibraryBook(
                    id=str(uuid.uuid4()),
                    user_id=user_id,
                    book_id=book_id,
                    added_at=now,
                )
            )
            session.flush()
        rows = session.scalars(
            select(UserLibraryBook.book_id)
            .where(UserLibraryBook.user_id == user_id)
            .order_by(UserLibraryBook.added_at.desc())
        ).all()
        return [str(bid) for bid in rows]


def remove_book_from_user_library(
    database_url: str,
    *,
    user_id: str,
    book_id: str,
) -> list[str]:
    with session_scope(database_url) as session:
        session.execute(
            delete(UserLibraryBook).where(
                UserLibraryBook.user_id == user_id,
                UserLibraryBook.book_id == book_id,
            )
        )
        rows = session.scalars(
            select(UserLibraryBook.book_id)
            .where(UserLibraryBook.user_id == user_id)
            .order_by(UserLibraryBook.added_at.desc())
        ).all()
        return [str(bid) for bid in rows]


def _serialize_tutor_message(msg: TutorChatMessage) -> dict[str, Any]:
    return {
        "id": msg.id,
        "role": msg.role,
        "content": msg.content,
        "sources": list(msg.sources_json or []),
        "retrieval_mode": msg.retrieval_mode,
        "created_at": _format_ts(msg.created_at),
    }


def save_tutor_exchange(
    database_url: str,
    *,
    user_id: str,
    book_id: str,
    chapter_id: str | None,
    question: str,
    answer: str,
    sources: list[dict[str, Any]],
    retrieval_mode: str,
) -> tuple[dict[str, Any], dict[str, Any]]:
    now = _utc_now()
    user_msg = TutorChatMessage(
        id=str(uuid.uuid4()),
        user_id=user_id,
        book_id=book_id,
        chapter_id=chapter_id,
        role="user",
        content=question.strip(),
        sources_json=[],
        retrieval_mode=None,
        created_at=now,
    )
    assistant_msg = TutorChatMessage(
        id=str(uuid.uuid4()),
        user_id=user_id,
        book_id=book_id,
        chapter_id=chapter_id,
        role="assistant",
        content=answer,
        sources_json=sources,
        retrieval_mode=retrieval_mode,
        created_at=now.replace(microsecond=min(999999, now.microsecond + 1)),
    )
    with session_scope(database_url) as session:
        session.add(user_msg)
        session.add(assistant_msg)
        session.flush()
        return _serialize_tutor_message(user_msg), _serialize_tutor_message(
            assistant_msg
        )


def list_tutor_messages(
    database_url: str,
    *,
    user_id: str,
    book_id: str,
    chapter_id: str | None,
    limit: int = 100,
) -> list[dict[str, Any]]:
    with session_scope(database_url) as session:
        stmt = select(TutorChatMessage).where(
            TutorChatMessage.user_id == user_id,
            TutorChatMessage.book_id == book_id,
        )
        if chapter_id:
            stmt = stmt.where(TutorChatMessage.chapter_id == chapter_id)
        else:
            stmt = stmt.where(TutorChatMessage.chapter_id.is_(None))
        rows = session.scalars(
            stmt.order_by(TutorChatMessage.created_at.asc()).limit(limit)
        ).all()
        return [_serialize_tutor_message(msg) for msg in rows]


def clear_tutor_messages(
    database_url: str,
    *,
    user_id: str,
    book_id: str,
    chapter_id: str | None,
) -> None:
    with session_scope(database_url) as session:
        stmt = delete(TutorChatMessage).where(
            TutorChatMessage.user_id == user_id,
            TutorChatMessage.book_id == book_id,
        )
        if chapter_id:
            stmt = stmt.where(TutorChatMessage.chapter_id == chapter_id)
        else:
            stmt = stmt.where(TutorChatMessage.chapter_id.is_(None))
        session.execute(stmt)
