import subprocess
import sys
from pathlib import Path
from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from openai import OpenAI

from server.auth.dependencies import get_current_user, require_admin
from server.books.artifacts import (
    remove_book_dir_if_exists,
    resolve_book_dir,
    resolve_stored_book_path,
)
from server.books.assessment import generate_chapter_assessment
from server.books.extractor import embed_texts
from server.books.metadata import extract_pdf_metadata
from server.books.pipeline import run_book_formatting_only, run_book_ingestion
from server.books.repository import (
    add_book_to_user_library,
    clear_tutor_messages,
    create_book_with_event,
    delete_book,
    get_assessment_for_user,
    get_book_artifact,
    get_book_asset,
    get_book_detail,
    get_chapter_detail,
    get_latest_chapter_assessment,
    list_book_artifacts,
    list_book_assets,
    list_books,
    list_completed_assessments_for_user,
    list_tutor_messages,
    list_user_library_book_ids,
    remove_book_from_user_library,
    reset_book_for_reprocess,
    save_chapter_assessment,
    save_tutor_exchange,
    search_book_chunks,
    submit_chapter_assessment_attempt,
)
from server.books.schemas import (
    ArtifactType,
    AssessmentAttemptPublic,
    AssessmentAttemptRequest,
    BookArtifactPublic,
    BookAssetPublic,
    BookChunkSearchResult,
    BookDetailPublic,
    BookPublic,
    ChapterAssessmentRequest,
    ChapterAssessmentResponse,
    ChapterDetailPublic,
    CompletedAssessmentItem,
    TutorMessagePublic,
    TutorRequest,
    TutorResponse,
    UserLibraryResponse,
)
from server.books.tutor import answer_book_question
from server.config import Settings, get_settings
from server.db import UserRecord, create_file_record
from server.files.storage import (
    remove_file_if_exists,
    resolve_user_file_path,
    save_upload_file,
)

router = APIRouter(prefix="/api/books", tags=["books"])
assessments_router = APIRouter(prefix="/api/assessments", tags=["assessments"])
library_router = APIRouter(prefix="/api/library", tags=["library"])


def _schedule_book_job(
    background_tasks: BackgroundTasks,
    settings: Settings,
    *,
    mode: str,
    book_id: str,
    format_mode: str | None = None,
) -> None:
    # Keep unit tests deterministic and in-process so TestClient waits for completion.
    if settings.app_env.lower() == "test":
        if mode == "ingest":
            background_tasks.add_task(run_book_ingestion, book_id, settings)
        else:
            override = "always" if format_mode == "always" else "auto"
            background_tasks.add_task(
                run_book_formatting_only,
                book_id,
                settings,
                mode_override=override,
            )
        return

    cmd = [
        sys.executable,
        "-m",
        "server.books.worker",
        "--mode",
        mode,
        "--book-id",
        book_id,
    ]
    if format_mode in {"auto", "always"}:
        cmd.extend(["--format-mode", format_mode])

    # Run Docling/PyTorch in an isolated process so FastAPI stays responsive.
    if sys.platform == "win32":
        subprocess.Popen(
            cmd,
            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
        )
    else:
        subprocess.Popen(cmd, start_new_session=True)


@router.post("", response_model=BookDetailPublic, status_code=status.HTTP_201_CREATED)
async def upload_and_ingest_book(
    background_tasks: BackgroundTasks,
    file: Annotated[UploadFile, File(...)],
    current_admin: Annotated[UserRecord, Depends(require_admin)],
    settings: Annotated[Settings, Depends(get_settings)],
    title: Annotated[str | None, Form()] = None,
    author: Annotated[str | None, Form()] = None,
    subject: Annotated[str | None, Form()] = None,
) -> BookDetailPublic:
    saved = await save_upload_file(
        file,
        upload_dir=settings.resolved_upload_dir,
        user_id=current_admin.id,
        max_size_bytes=settings.max_upload_size_bytes,
    )
    if saved.content_type != "application/pdf":
        remove_file_if_exists(saved.disk_path)
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF files can be ingested as books",
        )

    extracted_meta = (
        None
        if (title and title.strip()) and (author and author.strip())
        else extract_pdf_metadata(saved.disk_path, saved.original_filename)
    )
    resolved_title = (
        title.strip()
        if title and title.strip()
        else (
            extracted_meta.title
            if extracted_meta is not None
            else Path(saved.original_filename).stem.replace("_", " ").replace("-", " ")
        )
    )
    resolved_author = (
        author.strip()
        if author and author.strip()
        else (extracted_meta.author if extracted_meta is not None else None)
    )

    try:
        create_file_record(
            settings.resolved_database_url,
            file_id=saved.file_id,
            user_id=current_admin.id,
            original_filename=saved.original_filename,
            stored_filename=saved.stored_filename,
            content_type=saved.content_type,
            size_bytes=saved.size_bytes,
        )
        book_data = create_book_with_event(
            settings.resolved_database_url,
            file_id=saved.file_id,
            uploaded_by=current_admin.id,
            title=resolved_title[:255],
            author=resolved_author,
            subject=subject,
        )
    except Exception:
        remove_file_if_exists(saved.disk_path)
        raise

    _schedule_book_job(
        background_tasks,
        settings,
        mode="ingest",
        book_id=book_data["id"],
    )
    return BookDetailPublic.model_validate(book_data)


@router.get("", response_model=list[BookPublic])
def list_all_books(
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> list[BookPublic]:
    return [
        BookPublic.model_validate(item)
        for item in list_books(settings.resolved_database_url)
    ]


@router.get("/{book_id}", response_model=BookDetailPublic)
def get_book(
    book_id: str,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> BookDetailPublic:
    data = get_book_detail(settings.resolved_database_url, book_id)
    if data is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    return BookDetailPublic.model_validate(data)


@router.get("/{book_id}/chapters/{chapter_id}", response_model=ChapterDetailPublic)
def get_book_chapter(
    book_id: str,
    chapter_id: str,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ChapterDetailPublic:
    data = get_chapter_detail(settings.resolved_database_url, book_id, chapter_id)
    if data is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Chapter not found",
        )
    return ChapterDetailPublic.model_validate(data)


@router.get("/{book_id}/search", response_model=list[BookChunkSearchResult])
def search_book(
    book_id: str,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
    q: Annotated[str, Query(min_length=2, max_length=500)],
    chapter_id: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=20)] = 5,
) -> list[BookChunkSearchResult]:
    if not settings.openai_api_key.strip():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Semantic search requires OPENAI_API_KEY to be configured on the server",
        )
    client = OpenAI(api_key=settings.openai_api_key.strip())
    vectors = embed_texts(
        [q.strip()],
        openai_client=client,
        embedding_model=settings.openai_embedding_model,
        dimensions=settings.openai_embedding_dimensions,
    )
    results = search_book_chunks(
        settings.resolved_database_url,
        book_id=book_id,
        query_embedding=vectors[0],
        chapter_id=chapter_id,
        limit=limit,
    )
    return [BookChunkSearchResult.model_validate(item) for item in results]


@router.get("/{book_id}/tutor/messages", response_model=list[TutorMessagePublic])
def get_book_tutor_messages(
    book_id: str,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
    chapter_id: Annotated[str | None, Query()] = None,
) -> list[TutorMessagePublic]:
    if get_book_detail(settings.resolved_database_url, book_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    items = list_tutor_messages(
        settings.resolved_database_url,
        user_id=current_user.id,
        book_id=book_id,
        chapter_id=chapter_id,
    )
    return [TutorMessagePublic.model_validate(item) for item in items]


@router.delete(
    "/{book_id}/tutor/messages",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_book_tutor_messages(
    book_id: str,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
    chapter_id: Annotated[str | None, Query()] = None,
) -> None:
    if get_book_detail(settings.resolved_database_url, book_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    clear_tutor_messages(
        settings.resolved_database_url,
        user_id=current_user.id,
        book_id=book_id,
        chapter_id=chapter_id,
    )


@router.post("/{book_id}/tutor", response_model=TutorResponse)
def tutor_from_book(
    book_id: str,
    payload: TutorRequest,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> TutorResponse:
    book = get_book_detail(settings.resolved_database_url, book_id)
    if book is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    if not settings.openai_api_key.strip():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI tutor requires OPENAI_API_KEY to be configured on the server",
        )

    client = OpenAI(api_key=settings.openai_api_key.strip())
    result = answer_book_question(
        settings.resolved_database_url,
        book_id=book_id,
        book_title=str(book["title"]),
        question=payload.question,
        chapter_id=payload.chapter_id,
        history=payload.history,
        openai_client=client,
        settings=settings,
    )
    save_tutor_exchange(
        settings.resolved_database_url,
        user_id=current_user.id,
        book_id=book_id,
        chapter_id=payload.chapter_id,
        question=payload.question,
        answer=result.answer,
        sources=[src.model_dump() for src in result.sources],
        retrieval_mode=result.retrieval_mode,
    )
    return result


@router.get(
    "/{book_id}/chapters/{chapter_id}/assessment",
    response_model=ChapterAssessmentResponse | None,
)
def get_saved_chapter_assessment(
    book_id: str,
    chapter_id: str,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ChapterAssessmentResponse | None:
    if get_chapter_detail(settings.resolved_database_url, book_id, chapter_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Chapter not found",
        )
    saved = get_latest_chapter_assessment(
        settings.resolved_database_url,
        book_id=book_id,
        chapter_id=chapter_id,
        user_id=current_user.id,
    )
    return ChapterAssessmentResponse.model_validate(saved) if saved else None


@router.post(
    "/{book_id}/chapters/{chapter_id}/assessment",
    response_model=ChapterAssessmentResponse,
)
def create_chapter_assessment(
    book_id: str,
    chapter_id: str,
    payload: ChapterAssessmentRequest,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ChapterAssessmentResponse:
    book = get_book_detail(settings.resolved_database_url, book_id)
    if book is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    chapter = get_chapter_detail(settings.resolved_database_url, book_id, chapter_id)
    if chapter is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Chapter not found",
        )
    if not settings.openai_api_key.strip():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Assessment generation requires OPENAI_API_KEY to be configured on the server",
        )

    chapter_text = str(
        chapter.get("formatted_markdown")
        or chapter.get("parser_markdown")
        or chapter.get("content")
        or chapter.get("raw_content")
        or ""
    ).strip()

    client = OpenAI(api_key=settings.openai_api_key.strip())
    try:
        generated = generate_chapter_assessment(
            book_id=book_id,
            book_title=str(book["title"]),
            chapter_id=chapter_id,
            chapter_number=int(str(chapter["chapter_number"])),
            chapter_title=str(chapter["title"]),
            start_page=int(str(chapter["start_page"])),
            end_page=int(str(chapter["end_page"])),
            chapter_text=chapter_text,
            question_count=payload.question_count,
            openai_client=client,
            settings=settings,
        )
        saved = save_chapter_assessment(
            settings.resolved_database_url,
            book_id=book_id,
            chapter_id=chapter_id,
            created_by=current_user.id,
            questions=[q.model_dump() for q in generated.questions],
        )
        return ChapterAssessmentResponse.model_validate(saved)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc


@router.post(
    "/{book_id}/chapters/{chapter_id}/assessment/{assessment_id}/attempts",
    response_model=AssessmentAttemptPublic,
    status_code=status.HTTP_201_CREATED,
)
def submit_assessment_attempt(
    book_id: str,
    chapter_id: str,
    assessment_id: str,
    payload: AssessmentAttemptRequest,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AssessmentAttemptPublic:
    try:
        attempt = submit_chapter_assessment_attempt(
            settings.resolved_database_url,
            book_id=book_id,
            chapter_id=chapter_id,
            assessment_id=assessment_id,
            user_id=current_user.id,
            answers=payload.answers,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    if attempt is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found",
        )
    return AssessmentAttemptPublic.model_validate(attempt)


@assessments_router.get("/completed", response_model=list[CompletedAssessmentItem])
def list_my_completed_assessments(
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> list[CompletedAssessmentItem]:
    items = list_completed_assessments_for_user(
        settings.resolved_database_url,
        user_id=current_user.id,
    )
    return [CompletedAssessmentItem.model_validate(item) for item in items]


@assessments_router.get("/{assessment_id}", response_model=ChapterAssessmentResponse)
def get_saved_assessment_detail(
    assessment_id: str,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ChapterAssessmentResponse:
    saved = get_assessment_for_user(
        settings.resolved_database_url,
        assessment_id=assessment_id,
        user_id=current_user.id,
    )
    if saved is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found",
        )
    return ChapterAssessmentResponse.model_validate(saved)


@library_router.get("", response_model=UserLibraryResponse)
def get_my_library(
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UserLibraryResponse:
    book_ids = list_user_library_book_ids(
        settings.resolved_database_url,
        user_id=current_user.id,
    )
    return UserLibraryResponse(book_ids=book_ids)


@library_router.post("/{book_id}", response_model=UserLibraryResponse)
def add_to_my_library(
    book_id: str,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UserLibraryResponse:
    book_ids = add_book_to_user_library(
        settings.resolved_database_url,
        user_id=current_user.id,
        book_id=book_id,
    )
    if book_ids is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    return UserLibraryResponse(book_ids=book_ids)


@library_router.delete("/{book_id}", response_model=UserLibraryResponse)
def remove_from_my_library(
    book_id: str,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UserLibraryResponse:
    book_ids = remove_book_from_user_library(
        settings.resolved_database_url,
        user_id=current_user.id,
        book_id=book_id,
    )
    return UserLibraryResponse(book_ids=book_ids)


@router.post(
    "/{book_id}/reprocess",
    response_model=BookPublic,
    status_code=status.HTTP_202_ACCEPTED,
)
def reprocess_book(
    book_id: str,
    background_tasks: BackgroundTasks,
    _current_admin: Annotated[UserRecord, Depends(require_admin)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> BookPublic:
    updated = reset_book_for_reprocess(settings.resolved_database_url, book_id)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    _schedule_book_job(
        background_tasks,
        settings,
        mode="ingest",
        book_id=book_id,
    )
    return BookPublic.model_validate(updated)


@router.delete("/{book_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_book(
    book_id: str,
    _current_admin: Annotated[UserRecord, Depends(require_admin)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> None:
    disk_info = delete_book(settings.resolved_database_url, book_id)
    if disk_info is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    owner_user_id, stored_filename = disk_info
    disk_path = resolve_user_file_path(
        settings.resolved_upload_dir,
        owner_user_id,
        stored_filename,
    )
    remove_file_if_exists(disk_path)
    remove_book_dir_if_exists(settings.resolved_books_data_dir, book_id)


@router.get("/{book_id}/artifacts", response_model=list[BookArtifactPublic])
def get_book_artifacts(
    book_id: str,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> list[BookArtifactPublic]:
    if get_book_detail(settings.resolved_database_url, book_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    return [
        BookArtifactPublic.model_validate(item)
        for item in list_book_artifacts(settings.resolved_database_url, book_id)
    ]


@router.get("/{book_id}/artifacts/{artifact_type}")
def download_book_artifact(
    book_id: str,
    artifact_type: ArtifactType,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> FileResponse:
    art = get_book_artifact(settings.resolved_database_url, book_id, artifact_type)
    if art is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Artifact '{artifact_type}' not found for this book",
        )
    try:
        book_dir = resolve_book_dir(settings.resolved_books_data_dir, book_id)
        disk_path = resolve_stored_book_path(book_dir, book_id, art["storage_path"])
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid artifact storage path",
        ) from exc
    if not disk_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Artifact file is not available on this server",
        )
    return FileResponse(
        path=disk_path,
        media_type=art["content_type"],
        filename=disk_path.name,
        content_disposition_type="inline",
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.get("/{book_id}/assets", response_model=list[BookAssetPublic])
def list_assets_for_book(
    book_id: str,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> list[BookAssetPublic]:
    if get_book_detail(settings.resolved_database_url, book_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    return [
        BookAssetPublic.model_validate(item)
        for item in list_book_assets(settings.resolved_database_url, book_id)
    ]


@router.get("/{book_id}/assets/{asset_id}")
def get_asset_file(
    book_id: str,
    asset_id: str,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> FileResponse:
    asset = get_book_asset(settings.resolved_database_url, book_id, asset_id)
    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found",
        )
    try:
        book_dir = resolve_book_dir(settings.resolved_books_data_dir, book_id)
        disk_path = resolve_stored_book_path(book_dir, book_id, asset["storage_path"])
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid asset storage path",
        ) from exc
    if not disk_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset file is not available on this server",
        )
    return FileResponse(
        path=disk_path,
        media_type=asset["mime_type"],
        filename=disk_path.name,
        content_disposition_type="inline",
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.post("/{book_id}/format", status_code=status.HTTP_202_ACCEPTED)
def format_book(
    book_id: str,
    background_tasks: BackgroundTasks,
    _current_admin: Annotated[UserRecord, Depends(require_admin)],
    settings: Annotated[Settings, Depends(get_settings)],
    mode: Annotated[str, Query(pattern="^(auto|always)$")] = "auto",
) -> dict[str, str]:
    if get_book_detail(settings.resolved_database_url, book_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    mode_value = "always" if mode == "always" else "auto"
    _schedule_book_job(
        background_tasks,
        settings,
        mode="format",
        book_id=book_id,
        format_mode=mode_value,
    )
    return {"status": "queued", "book_id": book_id, "mode": mode_value}
