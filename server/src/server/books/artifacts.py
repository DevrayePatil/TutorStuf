import hashlib
import json
import logging
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SavedArtifact:
    artifact_type: str
    storage_path: Path
    content_type: str
    size_bytes: int
    sha256: str


def resolve_book_dir(books_data_dir: Path, book_id: str) -> Path:
    base = books_data_dir.resolve()
    target = (base / book_id).resolve()
    if not target.is_relative_to(base):
        raise ValueError("Invalid book storage path")
    return target


def resolve_safe_path(base_dir: Path, relative_or_absolute: Path) -> Path:
    base = base_dir.resolve()
    target = (
        relative_or_absolute.resolve()
        if relative_or_absolute.is_absolute()
        else (base / relative_or_absolute).resolve()
    )
    if not target.is_relative_to(base):
        raise ValueError("Invalid artifact storage path")
    return target


def resolve_stored_book_path(
    book_dir: Path,
    book_id: str,
    stored_path: str,
) -> Path:
    """Resolve a stored artifact/asset path safely inside ``book_dir``.

    Supports both relative paths and legacy absolute paths created on another
    machine or directory (e.g. ``C:\\other\\data\\books\\<book_id>\\raw\\...``).
    """
    base = book_dir.resolve()
    raw = stored_path.strip()
    if not raw:
        raise ValueError("Invalid artifact storage path")

    candidate = Path(raw)
    try:
        return resolve_safe_path(base, candidate)
    except ValueError:
        # Handle legacy Windows/POSIX absolute paths from another checkout by
        # locating the `<book_id>` segment and re-anchoring safely under base.
        parts = [p for p in raw.replace("\\", "/").split("/") if p]
        if book_id in parts:
            idx = len(parts) - 1 - parts[::-1].index(book_id)
            suffix_parts = parts[idx + 1 :]
            if suffix_parts and ".." not in suffix_parts:
                return resolve_safe_path(base, Path(*suffix_parts))
        raise


def _write_text_artifact(
    book_dir: Path,
    relative_path: str,
    artifact_type: str,
    content: str,
    content_type: str,
) -> SavedArtifact:
    target = resolve_safe_path(book_dir, Path(relative_path))
    target.parent.mkdir(parents=True, exist_ok=True)
    encoded = content.encode("utf-8")
    target.write_bytes(encoded)
    return SavedArtifact(
        artifact_type=artifact_type,
        storage_path=Path(relative_path),
        content_type=content_type,
        size_bytes=len(encoded),
        sha256=hashlib.sha256(encoded).hexdigest(),
    )


def save_raw_text_artifact(book_dir: Path, content: str) -> SavedArtifact:
    return _write_text_artifact(
        book_dir,
        "raw/extracted.txt",
        "raw_text",
        content,
        "text/plain; charset=utf-8",
    )


def save_parser_json_artifact(book_dir: Path, payload: dict[str, Any]) -> SavedArtifact:
    serialized = json.dumps(payload, ensure_ascii=False, indent=2)
    return _write_text_artifact(
        book_dir,
        "docling/document.json",
        "parser_json",
        serialized,
        "application/json; charset=utf-8",
    )


def save_parser_markdown_artifact(book_dir: Path, markdown: str) -> SavedArtifact:
    return _write_text_artifact(
        book_dir,
        "docling/document.md",
        "parser_markdown",
        markdown,
        "text/markdown; charset=utf-8",
    )


def save_ai_markdown_artifact(book_dir: Path, markdown: str) -> SavedArtifact:
    return _write_text_artifact(
        book_dir,
        "formatted/document.md",
        "ai_markdown",
        markdown,
        "text/markdown; charset=utf-8",
    )


def remove_book_dir_if_exists(books_data_dir: Path, book_id: str) -> None:
    try:
        book_dir = resolve_book_dir(books_data_dir, book_id)
        if book_dir.exists():
            shutil.rmtree(book_dir, ignore_errors=True)
    except Exception as exc:  # noqa: BLE001 — cleanup must not break delete flow
        logger.debug("Failed to remove book directory for %s: %s", book_id, exc)


def render_pdf_pages_to_png(
    pdf_path: Path,
    pages_dir: Path,
    page_numbers: list[int],
    *,
    scale: float = 1.5,
) -> dict[int, Path]:
    """Render specific PDF pages to PNG for optional visual formatting context."""
    if not page_numbers:
        return {}
    try:
        import pypdfium2 as pdfium
    except ImportError:
        logger.debug("pypdfium2 not installed; skipping page image rendering")
        return {}

    pages_dir.mkdir(parents=True, exist_ok=True)
    rendered: dict[int, Path] = {}
    pdf = pdfium.PdfDocument(str(pdf_path))
    try:
        total = len(pdf)
        for page_num in sorted(set(page_numbers)):
            if not (1 <= page_num <= total):
                continue
            target = pages_dir / f"page_{page_num:03d}.png"
            if not target.is_file():
                bitmap = pdf[page_num - 1].render(scale=scale)
                bitmap.to_pil().save(target, format="PNG")
            rendered[page_num] = target
    finally:
        pdf.close()
    return rendered
