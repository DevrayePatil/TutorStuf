from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse

from server.auth.dependencies import get_current_user, require_admin
from server.config import Settings, get_settings
from server.db import (
    UserRecord,
    create_file_record,
    delete_file_by_id,
    get_file_by_id,
)
from server.db import list_files as db_list_files
from server.files.schemas import FilePublic
from server.files.storage import (
    remove_file_if_exists,
    resolve_user_file_path,
    save_upload_file,
)

router = APIRouter(prefix="/api/files", tags=["files"])


@router.post("", response_model=FilePublic, status_code=status.HTTP_201_CREATED)
async def upload_file(
    file: Annotated[UploadFile, File(...)],
    current_admin: Annotated[UserRecord, Depends(require_admin)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> FilePublic:
    saved = await save_upload_file(
        file,
        upload_dir=settings.resolved_upload_dir,
        user_id=current_admin.id,
        max_size_bytes=settings.max_upload_size_bytes,
    )
    try:
        record = create_file_record(
            settings.resolved_database_url,
            file_id=saved.file_id,
            user_id=current_admin.id,
            original_filename=saved.original_filename,
            stored_filename=saved.stored_filename,
            content_type=saved.content_type,
            size_bytes=saved.size_bytes,
        )
    except Exception:
        remove_file_if_exists(saved.disk_path)
        raise

    return FilePublic.model_validate(record)


@router.get("", response_model=list[FilePublic])
def list_files(
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> list[FilePublic]:
    records = db_list_files(settings.resolved_database_url)
    return [FilePublic.model_validate(record) for record in records]


@router.get("/{file_id}", response_model=FilePublic)
def get_file_metadata(
    file_id: str,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> FilePublic:
    record = get_file_by_id(settings.resolved_database_url, file_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found",
        )
    return FilePublic.model_validate(record)


@router.get("/{file_id}/content")
def download_file(
    file_id: str,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
    inline: Annotated[bool, Query()] = False,
) -> FileResponse:
    record = get_file_by_id(settings.resolved_database_url, file_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found",
        )

    disk_path = resolve_user_file_path(
        settings.resolved_upload_dir,
        record.user_id,
        record.stored_filename,
    )
    if not disk_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File content not found on server",
        )

    disposition = "inline" if inline else "attachment"
    return FileResponse(
        path=disk_path,
        media_type=record.content_type,
        filename=record.original_filename,
        content_disposition_type=disposition,
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_file(
    file_id: str,
    _current_admin: Annotated[UserRecord, Depends(require_admin)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> None:
    deleted = delete_file_by_id(settings.resolved_database_url, file_id)
    if deleted is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found",
        )

    disk_path = resolve_user_file_path(
        settings.resolved_upload_dir,
        deleted.user_id,
        deleted.stored_filename,
    )
    remove_file_if_exists(disk_path)
