import re
import uuid
from dataclasses import dataclass
from pathlib import Path, PureWindowsPath

from fastapi import HTTPException, UploadFile, status

CHUNK_SIZE = 64 * 1024
MAX_FILENAME_LENGTH = 255
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True)
class FileTypeRule:
    canonical_mime: str
    accepted_mimes: frozenset[str]


ALLOWED_FILE_TYPES: dict[str, FileTypeRule] = {
    ".pdf": FileTypeRule("application/pdf", frozenset({"application/pdf"})),
    ".txt": FileTypeRule("text/plain", frozenset({"text/plain"})),
    ".md": FileTypeRule(
        "text/markdown",
        frozenset({"text/markdown", "text/x-markdown", "text/plain"}),
    ),
    ".docx": FileTypeRule(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        frozenset(
            {
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/zip",
                "application/x-zip-compressed",
            }
        ),
    ),
    ".png": FileTypeRule("image/png", frozenset({"image/png"})),
    ".jpg": FileTypeRule("image/jpeg", frozenset({"image/jpeg"})),
    ".jpeg": FileTypeRule("image/jpeg", frozenset({"image/jpeg"})),
    ".webp": FileTypeRule("image/webp", frozenset({"image/webp"})),
}

GENERIC_MIMES = frozenset({"", "application/octet-stream"})

ALLOWED_EXTENSIONS_LABEL = ", ".join(sorted(ALLOWED_FILE_TYPES))


@dataclass(frozen=True)
class SavedFile:
    file_id: str
    original_filename: str
    stored_filename: str
    content_type: str
    size_bytes: int
    disk_path: Path


def sanitize_filename(raw_filename: str | None) -> str:
    if not raw_filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Filename is required",
        )
    # PureWindowsPath handles both '/' and '\' separators consistently.
    name = PureWindowsPath(raw_filename).name
    name = _CONTROL_CHARS_RE.sub("", name).strip()
    if not name or name in {".", ".."}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid filename",
        )
    if len(name) > MAX_FILENAME_LENGTH:
        stem = Path(name).stem
        ext = Path(name).suffix
        max_stem_len = max(1, MAX_FILENAME_LENGTH - len(ext))
        name = f"{stem[:max_stem_len]}{ext}"
    return name


def validate_file_type(filename: str, content_type: str | None) -> tuple[str, str]:
    ext = Path(filename).suffix.lower()
    rule = ALLOWED_FILE_TYPES.get(ext)
    if rule is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported file type. Allowed extensions: {ALLOWED_EXTENSIONS_LABEL}",
        )

    normalized_mime = (content_type or "").split(";", 1)[0].strip().lower()
    if (
        normalized_mime not in GENERIC_MIMES
        and normalized_mime not in rule.accepted_mimes
    ):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Content type '{normalized_mime}' does not match file extension '{ext}'",
        )

    return ext, rule.canonical_mime


def _matches_signature(ext: str, header: bytes) -> bool:
    if ext == ".pdf":
        return header.startswith(b"%PDF-")
    if ext == ".png":
        return header.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in {".jpg", ".jpeg"}:
        return header.startswith(b"\xff\xd8\xff")
    if ext == ".webp":
        return len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"
    if ext == ".docx":
        return header.startswith(b"PK\x03\x04")
    if ext in {".txt", ".md"}:
        return b"\x00" not in header
    return True


def resolve_user_file_path(
    upload_dir: Path, user_id: str, stored_filename: str
) -> Path:
    base_dir = upload_dir.resolve()
    user_dir = (base_dir / user_id).resolve()
    if not user_dir.is_relative_to(base_dir):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage path",
        )
    target_path = (user_dir / stored_filename).resolve()
    if not target_path.is_relative_to(user_dir):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage path",
        )
    return target_path


async def save_upload_file(
    upload: UploadFile,
    *,
    upload_dir: Path,
    user_id: str,
    max_size_bytes: int,
) -> SavedFile:
    original_filename = sanitize_filename(upload.filename)
    ext, canonical_mime = validate_file_type(original_filename, upload.content_type)

    file_id = str(uuid.uuid4())
    stored_filename = f"{file_id}{ext}"
    disk_path = resolve_user_file_path(upload_dir, user_id, stored_filename)
    disk_path.parent.mkdir(parents=True, exist_ok=True)

    total_bytes = 0
    header = b""
    signature_checked = False

    try:
        with disk_path.open("wb") as out_file:
            while True:
                chunk = await upload.read(CHUNK_SIZE)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_size_bytes:
                    max_mb = max_size_bytes / (1024 * 1024)
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail=f"File exceeds the maximum allowed size of {max_mb:g} MB",
                    )
                if not signature_checked:
                    header += chunk[: 16 - len(header)]
                    if len(header) >= 12:
                        if not _matches_signature(ext, header):
                            raise HTTPException(
                                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                                detail=f"File content does not match the '{ext}' format",
                            )
                        signature_checked = True
                out_file.write(chunk)

        if total_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty",
            )

        if not signature_checked and not _matches_signature(ext, header):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail=f"File content does not match the '{ext}' format",
            )
    except Exception:
        remove_file_if_exists(disk_path)
        raise
    finally:
        await upload.close()

    return SavedFile(
        file_id=file_id,
        original_filename=original_filename,
        stored_filename=stored_filename,
        content_type=canonical_mime,
        size_bytes=total_bytes,
        disk_path=disk_path,
    )


def remove_file_if_exists(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass
