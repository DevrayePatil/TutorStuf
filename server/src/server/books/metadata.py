from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

_WHITESPACE_RE = re.compile(r"\s+")
_JUNK_TITLE_RE = re.compile(
    r"^(?:"
    r"untitled(?:\s*\d+)?|"
    r"document\s*\d*|"
    r"presentation\s*\d*|"
    r"slide\s*\d*|"
    r"microsoft\s+(?:word|powerpoint|excel)\b.*|"
    r"reprint\s+\d{4}.*|"
    r"chapter\s+\d+\s*$|"
    r"arxiv:\s*.*|"
    r"doi:\s*.*|"
    r"\d{4}\.\d{4,5}(?:v\d+)?|"
    r"[\d\s.\-_/]+|"
    r"http\S+"
    r")$",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ExtractedBookMetadata:
    title: str
    author: str | None = None
    source: str = "filename"


def _normalize(value: str) -> str:
    return _WHITESPACE_RE.sub(" ", value).strip()


def _filename_fallback(original_filename: str) -> str:
    stem = Path(original_filename).stem
    cleaned = _normalize(re.sub(r"[_\-]+", " ", stem))
    return (cleaned or "Untitled Book")[:255]


def _is_usable_title(candidate: str, original_filename: str) -> bool:
    title = _normalize(candidate)
    if len(title) < 3 or len(title) > 180:
        return False
    if title.lower().endswith(".pdf"):
        return False
    if _JUNK_TITLE_RE.match(title):
        return False
    if "@" in title or "www." in title.lower():
        return False
    # Reject titles that merely echo the raw PDF filename stem.
    filename_norm = re.sub(r"[^a-z0-9]+", "", Path(original_filename).stem.lower())
    cand_norm = re.sub(r"[^a-z0-9]+", "", title.lower())
    if not cand_norm:
        return False
    echoes_noisy_filename = bool(
        filename_norm
        and cand_norm == filename_norm
        and re.search(r"\d{4}|merged|copy|final|v\d+", filename_norm)
    )
    return not echoes_noisy_filename


def _extract_embedded_metadata(pdf_path: Path) -> tuple[str | None, str | None]:
    try:
        from pypdf import PdfReader

        reader = PdfReader(str(pdf_path))
        meta = reader.metadata
        if meta is None:
            return None, None
        raw_title = str(meta.title or "").strip() or None
        raw_author = str(meta.author or "").strip() or None
        return raw_title, raw_author
    except Exception as exc:  # noqa: BLE001 — metadata is optional best-effort
        logger.debug("Unable to read PDF metadata for %s: %s", pdf_path, exc)
        return None, None


def _extract_largest_heading_from_first_pages(
    pdf_path: Path,
    original_filename: str,
    *,
    max_pages: int = 2,
) -> str | None:
    try:
        import pymupdf

        with pymupdf.open(str(pdf_path)) as doc:
            pages_to_scan = min(len(doc), max_pages)
            for page_idx in range(pages_to_scan):
                page_dict: dict[str, Any] = doc[page_idx].get_text("dict")
                lines_info: list[tuple[float, float, str]] = []
                for block in page_dict.get("blocks", []):
                    if block.get("type") != 0:
                        continue
                    for line in block.get("lines", []):
                        # Skip rotated vertical margin stamps (e.g. arXiv IDs).
                        direction = line.get("dir")
                        if (
                            isinstance(direction, (list, tuple))
                            and len(direction) == 2
                            and abs(float(direction[0]) - 1.0) > 0.1
                        ):
                            continue
                        spans = line.get("spans", [])
                        if not spans:
                            continue
                        line_text = _normalize(
                            "".join(str(s.get("text", "")) for s in spans)
                        )
                        if not line_text or len(line_text) < 2:
                            continue
                        # Weight font size by span character length.
                        weighted_size = 0.0
                        total_chars = 0
                        for span in spans:
                            text = str(span.get("text", "")).strip()
                            if not text:
                                continue
                            size = float(span.get("size", 0.0))
                            weighted_size += size * len(text)
                            total_chars += len(text)
                        if total_chars == 0:
                            continue
                        avg_size = weighted_size / total_chars
                        bbox = line.get("bbox", (0.0, 0.0, 0.0, 0.0))
                        y_top = float(bbox[1]) if len(bbox) >= 2 else 0.0
                        lines_info.append((avg_size, y_top, line_text))

                if not lines_info:
                    continue

                # Ignore tiny footnotes/headers and keep candidates >= 11pt.
                candidates = [
                    item
                    for item in lines_info
                    if item[0] >= 11.0
                    and not _JUNK_TITLE_RE.match(item[2])
                    and "@" not in item[2]
                ]
                if not candidates:
                    continue

                max_size = max(item[0] for item in candidates)
                # Group consecutive lines near the largest font size (multi-line titles).
                title_lines = [
                    item for item in candidates if item[0] >= max_size * 0.90
                ]
                title_lines.sort(key=lambda item: item[1])
                combined = _normalize(" ".join(item[2] for item in title_lines[:3]))
                if _is_usable_title(combined, original_filename):
                    return combined[:255]
    except Exception as exc:  # noqa: BLE001 — visual extraction is best-effort
        logger.debug("Unable to scan PDF title heading for %s: %s", pdf_path, exc)
    return None


def extract_pdf_metadata(
    pdf_path: Path,
    original_filename: str,
) -> ExtractedBookMetadata:
    """Extract a human-readable book title and author from PDF metadata or cover text."""
    meta_title, meta_author = _extract_embedded_metadata(pdf_path)
    clean_author = (
        _normalize(meta_author)[:255]
        if meta_author and len(_normalize(meta_author)) >= 2
        else None
    )

    if meta_title and _is_usable_title(meta_title, original_filename):
        return ExtractedBookMetadata(
            title=_normalize(meta_title)[:255],
            author=clean_author,
            source="pdf_metadata",
        )

    heading_title = _extract_largest_heading_from_first_pages(
        pdf_path,
        original_filename,
    )
    if heading_title:
        return ExtractedBookMetadata(
            title=heading_title,
            author=clean_author,
            source="cover_heading",
        )

    return ExtractedBookMetadata(
        title=_filename_fallback(original_filename),
        author=clean_author,
        source="filename",
    )
