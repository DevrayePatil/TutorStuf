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
    resolve_safe_path,
)
from server.books.extractor import embed_texts
from server.books.pipeline import run_book_formatting_only, run_book_ingestion
from server.books.repository import (
    create_book_with_event,
    delete_book,
    get_book_artifact,
    get_book_asset,
    get_book_detail,
    get_chapter_detail,
    list_book_artifacts,
    list_book_assets,
    list_books,
    reset_book_for_reprocess,
    search_book_chunks,
)
from server.books.schemas import (
    ArtifactType,
    BookArtifactPublic,
    BookAssetPublic,
    BookChunkSearchResult,
    BookDetailPublic,
    BookPublic,
    ChapterDetailPublic,
)
from server.config import Settings, get_settings
from server.db import UserRecord, create_file_record
from server.files.storage import (
    remove_file_if_exists,
    resolve_user_file_path,
    save_upload_file,
)

router = APIRouter(prefix="/api/books", tags=["books"])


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

    resolved_title = (
        title.strip()
        if title and title.strip()
        else Path(saved.original_filename).stem.replace("_", " ").replace("-", " ")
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
            author=author,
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
    book_dir = resolve_book_dir(settings.resolved_books_data_dir, book_id)
    disk_path = resolve_safe_path(book_dir, Path(art["storage_path"]))
    if not disk_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Artifact file missing on server",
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
    book_dir = resolve_book_dir(settings.resolved_books_data_dir, book_id)
    disk_path = resolve_safe_path(book_dir, Path(asset["storage_path"]))
    if not disk_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset file missing on server",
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
