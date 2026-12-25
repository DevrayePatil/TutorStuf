import logging
import re
import time
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path
from typing import Any

from pypdf import PdfReader

from server.books.parsers.base import (
    OutlineEntry,
    ParsedDocument,
    ParsedPage,
    ProgressCallback,
)

logger = logging.getLogger(__name__)

_WHITESPACE_RE = re.compile(r"[ \t]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")


def _clean_text(raw: str) -> str:
    text = raw.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    lines = [_WHITESPACE_RE.sub(" ", line).strip() for line in text.split("\n")]
    return _MULTI_NEWLINE_RE.sub("\n\n", "\n".join(lines)).strip()


def _flatten_outline(
    reader: PdfReader,
    items: list[Any],
    total_pages: int,
    result: list[OutlineEntry],
) -> None:
    for item in items:
        if isinstance(item, list):
            _flatten_outline(reader, item, total_pages, result)
            continue
        title = getattr(item, "title", None)
        if not isinstance(title, str) or not title.strip():
            continue
        try:
            page_index = reader.get_destination_page_number(item)
        except Exception as exc:  # noqa: BLE001 — malformed bookmarks vary across PDFs
            logger.debug("Skipping malformed PDF bookmark %r: %s", title, exc)
            continue
        if isinstance(page_index, int) and 0 <= page_index < total_pages:
            result.append(
                OutlineEntry(title=title.strip()[:255], page_number=page_index + 1)
            )


def extract_pdf_outline(pdf_path: Path) -> list[OutlineEntry]:
    """Read embedded PDF bookmarks/outline safely for chapter detection."""
    try:
        reader = PdfReader(str(pdf_path))
        total_pages = len(reader.pages)
        raw_outline = reader.outline
        if not isinstance(raw_outline, list):
            return []
        entries: list[OutlineEntry] = []
        _flatten_outline(reader, raw_outline, total_pages, entries)
        return entries
    except Exception as exc:  # noqa: BLE001 — outline is optional metadata
        logger.debug("Unable to read PDF outline from %s: %s", pdf_path, exc)
        return []


def extract_raw_pages_with_pypdf(
    pdf_path: Path,
    *,
    page_range: tuple[int, int] | None = None,
) -> tuple[list[ParsedPage], list[OutlineEntry], list[str]]:
    reader = PdfReader(str(pdf_path))
    total_pages = len(reader.pages)
    if total_pages == 0:
        raise ValueError("PDF file contains no readable pages")

    start_idx = 1 if page_range is None else max(1, page_range[0])
    end_idx = total_pages if page_range is None else min(total_pages, page_range[1])

    pages: list[ParsedPage] = []
    warnings: list[str] = []
    for page_num in range(start_idx, end_idx + 1):
        try:
            raw_text = reader.pages[page_num - 1].extract_text() or ""
        except Exception as exc:  # noqa: BLE001 — skip single corrupted page
            warnings.append(f"Failed to read text on page {page_num}: {exc}")
            raw_text = ""
        cleaned = _clean_text(raw_text)
        pages.append(
            ParsedPage(page_number=page_num, raw_text=cleaned, markdown=cleaned)
        )

    outline: list[OutlineEntry] = []
    try:
        raw_outline = reader.outline
        if isinstance(raw_outline, list):
            _flatten_outline(reader, raw_outline, total_pages, outline)
    except Exception as exc:  # noqa: BLE001 — outline is optional metadata
        logger.debug("Skipping unreadable PDF outline: %s", exc)

    return pages, outline, warnings


class PyPdfParser:
    """Lightweight fallback parser using pypdf for tests and quick ingestion."""

    @property
    def name(self) -> str:
        return "pypdf"

    def parse(
        self,
        pdf_path: Path,
        *,
        assets_dir: Path,
        page_range: tuple[int, int] | None = None,
        on_progress: ProgressCallback | None = None,
    ) -> ParsedDocument:
        started = time.perf_counter()
        pages, outline, warnings = extract_raw_pages_with_pypdf(
            pdf_path, page_range=page_range
        )
        try:
            pkg_version = version("pypdf")
        except PackageNotFoundError:
            pkg_version = "unknown"

        raw_text = "\n\n".join(
            f"<!-- page: {p.page_number} -->\n{p.raw_text}" for p in pages if p.raw_text
        )
        structured_json: dict[str, Any] = {
            "parser": self.name,
            "version": pkg_version,
            "page_count": len(pages),
            "pages": [
                {"page_number": p.page_number, "text": p.raw_text} for p in pages
            ],
            "outline": [
                {"title": o.title, "page_number": o.page_number} for o in outline
            ],
        }
        if on_progress is not None:
            on_progress(
                len(pages),
                len(pages),
                f"Extracted {len(pages)} pages with pypdf.",
            )
        return ParsedDocument(
            parser_name=self.name,
            parser_version=pkg_version,
            page_count=len(pages),
            pages=pages,
            outline=outline,
            raw_text=raw_text,
            structured_json=structured_json,
            markdown=raw_text,
            assets=[],
            warnings=warnings,
            duration_seconds=round(time.perf_counter() - started, 3),
        )
