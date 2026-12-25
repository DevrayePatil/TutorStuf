import logging
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openai import OpenAI
from pypdf import PdfReader

from server.books.parsers.base import OutlineEntry
from server.books.repository import PreparedConcept
from server.books.schemas import ExtractedChapterAnalysis

logger = logging.getLogger(__name__)

_CHAPTER_HEADING_RE = re.compile(
    r"^\s*(?:chapter|unit|module|lesson)\s+(\d+|[IVXLCDM]+)\s*(?:[:.\-–—]\s*(.*))?$",
    re.IGNORECASE,
)
_WHITESPACE_RE = re.compile(r"[ \t]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")
_EMBEDDING_BATCH_SIZE = 64
_MAX_CONCEPT_INPUT_CHARS = 24000


@dataclass(frozen=True)
class PageText:
    page_number: int
    text: str


@dataclass(frozen=True)
class DetectedChapter:
    chapter_number: int
    title: str
    start_page: int
    end_page: int
    pages: list[PageText]


@dataclass(frozen=True)
class TextChunk:
    page_number: int
    content: str


def _clean_text(raw: str) -> str:
    text = raw.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    lines = [_WHITESPACE_RE.sub(" ", line).strip() for line in text.split("\n")]
    joined = "\n".join(lines)
    return _MULTI_NEWLINE_RE.sub("\n\n", joined).strip()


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


def extract_pdf_pages(pdf_path: Path) -> tuple[list[PageText], list[OutlineEntry]]:
    reader = PdfReader(str(pdf_path))
    total_pages = len(reader.pages)
    if total_pages == 0:
        raise ValueError("PDF file contains no readable pages")

    pages: list[PageText] = []
    for idx, page in enumerate(reader.pages, start=1):
        try:
            raw_text = page.extract_text() or ""
        except Exception:  # noqa: BLE001 — skip unreadable single page
            raw_text = ""
        pages.append(PageText(page_number=idx, text=_clean_text(raw_text)))

    outline: list[OutlineEntry] = []
    try:
        raw_outline = reader.outline
        if isinstance(raw_outline, list):
            _flatten_outline(reader, raw_outline, total_pages, outline)
    except Exception:  # noqa: BLE001 — PDFs often have missing/corrupt outlines
        outline = []

    return pages, outline


def _build_chapters_from_markers(
    pages: list[PageText],
    markers: list[tuple[str, int]],
) -> list[DetectedChapter]:
    if not markers:
        return []

    total_pages = len(pages)
    # Deduplicate by start page keeping the first marker for each page.
    deduped: list[tuple[str, int]] = []
    seen_pages: set[int] = set()
    for title, start_page in sorted(markers, key=lambda item: item[1]):
        if 1 <= start_page <= total_pages and start_page not in seen_pages:
            deduped.append((title, start_page))
            seen_pages.add(start_page)

    chapters: list[DetectedChapter] = []
    for idx, (title, start_page) in enumerate(deduped):
        next_start = deduped[idx + 1][1] if idx + 1 < len(deduped) else total_pages + 1
        end_page = max(start_page, next_start - 1)
        chapter_pages = [p for p in pages if start_page <= p.page_number <= end_page]
        chapters.append(
            DetectedChapter(
                chapter_number=idx + 1,
                title=title[:255],
                start_page=start_page,
                end_page=end_page,
                pages=chapter_pages,
            )
        )
    return chapters


def detect_chapters(
    pages: list[PageText],
    outline: list[OutlineEntry],
    book_title: str,
) -> tuple[list[DetectedChapter], str]:
    total_pages = len(pages)
    if total_pages == 0:
        return [], "empty"

    # 1. Prefer embedded PDF bookmarks/outline when they cover multiple sections.
    if outline:
        markers = [(entry.title, entry.page_number) for entry in outline]
        chapters = _build_chapters_from_markers(pages, markers)
        if chapters:
            return chapters, "bookmarks"

    # 2. Fall back to heading regex heuristics on the first lines of each page.
    heading_markers: list[tuple[str, int]] = []
    for page in pages:
        first_lines = [line for line in page.text.split("\n") if line.strip()][:6]
        for line in first_lines:
            match = _CHAPTER_HEADING_RE.match(line)
            if match:
                number = match.group(1)
                subtitle = (match.group(2) or "").strip()
                title = f"Chapter {number}: {subtitle}" if subtitle else line.strip()
                heading_markers.append((title[:255], page.page_number))
                break

    if heading_markers:
        chapters = _build_chapters_from_markers(pages, heading_markers)
        if chapters:
            return chapters, "headings"

    # 3. Clean fallback: treat the book as a single chapter (or sections of ~15 pages).
    if total_pages <= 20:
        return (
            [
                DetectedChapter(
                    chapter_number=1,
                    title=book_title[:255],
                    start_page=1,
                    end_page=total_pages,
                    pages=pages,
                )
            ],
            "single-chapter",
        )

    section_size = 15
    section_markers = [
        (
            f"Section {idx + 1} (Pages {start}-{min(start + section_size - 1, total_pages)})",
            start,
        )
        for idx, start in enumerate(range(1, total_pages + 1, section_size))
    ]
    return _build_chapters_from_markers(pages, section_markers), "page-sections"


def chunk_chapter_pages(
    pages: list[PageText],
    *,
    chunk_size_chars: int = 1800,
    chunk_overlap_chars: int = 250,
) -> list[TextChunk]:
    chunks: list[TextChunk] = []
    size = max(400, chunk_size_chars)
    overlap = max(0, min(chunk_overlap_chars, size // 2))

    for page in pages:
        text = page.text.strip()
        if not text:
            continue

        start = 0
        length = len(text)
        while start < length:
            end = min(length, start + size)
            if end < length:
                # Prefer splitting on a paragraph or sentence boundary.
                para_break = text.rfind("\n\n", start + size // 2, end)
                sentence_break = text.rfind(". ", start + size // 2, end)
                if para_break != -1:
                    end = para_break
                elif sentence_break != -1:
                    end = sentence_break + 1

            piece = text[start:end].strip()
            if piece:
                chunks.append(TextChunk(page_number=page.page_number, content=piece))

            if end >= length:
                break
            next_start = max(start + 1, end - overlap)
            start = next_start

    return chunks


def _extract_concepts_heuristic(
    chapter: DetectedChapter,
) -> tuple[str, list[PreparedConcept]]:
    combined_paragraphs: list[tuple[int, str]] = []
    for page in chapter.pages:
        for para in page.text.split("\n\n"):
            cleaned = para.strip()
            if len(cleaned) >= 40:
                combined_paragraphs.append((page.page_number, cleaned))

    if not combined_paragraphs:
        return (
            f"Section covering pages {chapter.start_page}-{chapter.end_page}.",
            [],
        )

    summary = combined_paragraphs[0][1][:400]
    concepts: list[PreparedConcept] = []
    for idx, (page_num, para) in enumerate(combined_paragraphs[:5], start=1):
        first_sentence = para.split(". ")[0].strip()
        title = first_sentence[:80] if first_sentence else f"Key Idea {idx}"
        sentences = [s.strip() for s in para.split(". ") if len(s.strip()) >= 15]
        key_points = [f"{s.rstrip('.')}." for s in sentences[1:4]]
        concepts.append(
            PreparedConcept(
                title=title,
                explanation=para[:800],
                key_points=key_points,
                examples=[],
                difficulty="intermediate",
                page_ref=page_num,
            )
        )
    return summary, concepts


def extract_concepts_for_chapter(
    chapter: DetectedChapter,
    *,
    openai_client: OpenAI | None,
    chat_model: str,
) -> tuple[str, list[PreparedConcept], str]:
    chapter_text = "\n\n".join(
        f"[Page {p.page_number}]\n{p.text}" for p in chapter.pages if p.text.strip()
    )
    if not chapter_text.strip():
        return (
            f"No selectable text found on pages {chapter.start_page}-{chapter.end_page}.",
            [],
            "empty",
        )

    if openai_client is None:
        summary, concepts = _extract_concepts_heuristic(chapter)
        return summary, concepts, "heuristic"

    prompt_text = chapter_text[:_MAX_CONCEPT_INPUT_CHARS]
    response = openai_client.responses.parse(
        model=chat_model,
        instructions=(
            "You are an educational curriculum designer. Extract a concise chapter "
            "summary and the core concepts taught in this chapter. Ground every "
            "concept strictly in the provided text. Include page_ref using the "
            "[Page N] markers when known."
        ),
        input=(
            f"Chapter {chapter.chapter_number}: {chapter.title}\n"
            f"Pages: {chapter.start_page}-{chapter.end_page}\n\n"
            f"{prompt_text}"
        ),
        text_format=ExtractedChapterAnalysis,
    )
    parsed = response.output_parsed
    if parsed is None:
        summary, concepts = _extract_concepts_heuristic(chapter)
        return summary, concepts, "heuristic"

    concepts = [
        PreparedConcept(
            title=item.title.strip(),
            explanation=item.explanation.strip(),
            key_points=[p.strip() for p in item.key_points if p.strip()],
            examples=[e.strip() for e in item.examples if e.strip()],
            difficulty=item.difficulty,
            page_ref=item.page_ref,
        )
        for item in parsed.concepts
    ]
    return parsed.summary.strip(), concepts, "openai"


def embed_texts(
    texts: list[str],
    *,
    openai_client: OpenAI,
    embedding_model: str,
    dimensions: int,
) -> list[list[float]]:
    vectors: list[list[float]] = []
    for start in range(0, len(texts), _EMBEDDING_BATCH_SIZE):
        batch = texts[start : start + _EMBEDDING_BATCH_SIZE]
        response = openai_client.embeddings.create(
            model=embedding_model,
            input=batch,
            dimensions=dimensions,
        )
        ordered = sorted(response.data, key=lambda item: item.index)
        vectors.extend(list(item.embedding) for item in ordered)
    return vectors
