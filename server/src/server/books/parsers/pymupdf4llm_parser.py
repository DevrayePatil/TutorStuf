import logging
import re
import time
import uuid
from dataclasses import dataclass
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path
from typing import Any

from server.books.parsers.base import (
    OutlineEntry,
    ParsedAsset,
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


@dataclass(frozen=True)
class PyMuPdf4LlmOptions:
    """Options for the fast local PyMuPDF4LLM Markdown parser."""

    use_layout: bool = False
    use_ocr: bool = False
    write_images: bool = False
    page_batch_size: int = 20


def _extract_outline(doc: Any, total_pages: int) -> list[OutlineEntry]:
    entries: list[OutlineEntry] = []
    try:
        toc = doc.get_toc(simple=True)
    except Exception as exc:  # noqa: BLE001 — outline is optional metadata
        logger.debug("Unable to read PDF TOC via PyMuPDF: %s", exc)
        return entries

    for item in toc:
        if not isinstance(item, (list, tuple)) or len(item) < 3:
            continue
        title = item[1]
        page_num = item[2]
        if (
            isinstance(title, str)
            and title.strip()
            and isinstance(page_num, int)
            and 1 <= page_num <= total_pages
        ):
            entries.append(
                OutlineEntry(title=title.strip()[:255], page_number=page_num)
            )
    return entries


def _collect_written_images(
    chunk: dict[str, Any],
    assets_dir: Path,
    page_number: int,
    existing_paths: set[Path],
) -> list[ParsedAsset]:
    assets: list[ParsedAsset] = []
    images = chunk.get("images")
    if not isinstance(images, list) or not images:
        return assets

    for img_meta in images:
        if not isinstance(img_meta, dict):
            continue
        path_str = img_meta.get("filename") or img_meta.get("path")
        if not isinstance(path_str, str) or not path_str.strip():
            continue
        candidate = Path(path_str)
        if not candidate.is_absolute():
            candidate = assets_dir / candidate
        try:
            resolved = candidate.resolve()
        except OSError:
            continue
        if resolved in existing_paths or not resolved.is_file():
            continue
        existing_paths.add(resolved)

        bbox_raw = img_meta.get("bbox")
        bbox: dict[str, float] | None = None
        if isinstance(bbox_raw, (list, tuple)) and len(bbox_raw) == 4:
            try:
                bbox = {
                    "left": float(bbox_raw[0]),
                    "top": float(bbox_raw[1]),
                    "right": float(bbox_raw[2]),
                    "bottom": float(bbox_raw[3]),
                }
            except (TypeError, ValueError):
                bbox = None

        suffix = resolved.suffix.lower()
        mime_type = "image/jpeg" if suffix in {".jpg", ".jpeg"} else "image/png"
        assets.append(
            ParsedAsset(
                asset_id=str(uuid.uuid4()),
                asset_type="figure",
                page_number=page_number,
                caption=None,
                bbox=bbox,
                file_path=resolved,
                mime_type=mime_type,
            )
        )
    return assets


class PyMuPdf4LlmParser:
    """Fastest local PDF-to-Markdown parser using PyMuPDF4LLM."""

    def __init__(self, options: PyMuPdf4LlmOptions | None = None) -> None:
        self._options = options or PyMuPdf4LlmOptions()

    @property
    def name(self) -> str:
        return "pymupdf4llm"

    def parse(
        self,
        pdf_path: Path,
        *,
        assets_dir: Path,
        page_range: tuple[int, int] | None = None,
        on_progress: ProgressCallback | None = None,
    ) -> ParsedDocument:
        started = time.perf_counter()

        # Lazy import keeps FastAPI startup fast when another parser is selected.
        import pymupdf
        import pymupdf4llm

        if hasattr(pymupdf4llm, "use_layout"):
            pymupdf4llm.use_layout(self._options.use_layout)

        warnings: list[str] = []
        pages: list[ParsedPage] = []
        assets: list[ParsedAsset] = []
        seen_asset_paths: set[Path] = set()

        with pymupdf.open(str(pdf_path)) as doc:
            total_doc_pages = len(doc)
            if total_doc_pages == 0:
                raise ValueError("PDF file contains no readable pages")

            first_page = 1 if page_range is None else max(1, page_range[0])
            last_page = (
                total_doc_pages
                if page_range is None
                else min(total_doc_pages, page_range[1])
            )
            if first_page > last_page:
                raise ValueError("Requested page range contains no pages")

            total_pages = last_page - first_page + 1
            outline = _extract_outline(doc, total_doc_pages)
            batch_size = max(1, self._options.page_batch_size)

            if self._options.write_images:
                assets_dir.mkdir(parents=True, exist_ok=True)

            if on_progress is not None:
                on_progress(
                    0,
                    total_pages,
                    f"Loaded {total_pages} pages. Converting PDF to Markdown with PyMuPDF4LLM...",
                )

            done_pages = 0
            for batch_start in range(first_page, last_page + 1, batch_size):
                batch_end = min(last_page, batch_start + batch_size - 1)
                batch_started = time.perf_counter()
                zero_based_pages = list(range(batch_start - 1, batch_end))

                if on_progress is not None:
                    on_progress(
                        done_pages,
                        total_pages,
                        (
                            f"Parsing pages {batch_start}-{batch_end} of {last_page} "
                            "with PyMuPDF4LLM..."
                        ),
                    )

                kwargs: dict[str, Any] = {
                    "pages": zero_based_pages,
                    "page_chunks": True,
                    "show_progress": False,
                    "write_images": self._options.write_images,
                    "ignore_images": not self._options.write_images,
                }
                if self._options.write_images:
                    kwargs["image_path"] = str(assets_dir)
                if self._options.use_layout:
                    kwargs["use_ocr"] = self._options.use_ocr

                chunks_raw = pymupdf4llm.to_markdown(doc, **kwargs)
                chunks = chunks_raw if isinstance(chunks_raw, list) else []

                md_by_page: dict[int, str] = {}
                for offset, chunk in enumerate(chunks):
                    if not isinstance(chunk, dict):
                        continue
                    meta = chunk.get("metadata")
                    page_num = (
                        meta.get("page_number")
                        if isinstance(meta, dict)
                        and isinstance(meta.get("page_number"), int)
                        else batch_start + offset
                    )
                    md_text = str(chunk.get("text") or "").strip()
                    md_by_page[page_num] = md_text
                    if self._options.write_images:
                        assets.extend(
                            _collect_written_images(
                                chunk, assets_dir, page_num, seen_asset_paths
                            )
                        )

                for page_num in range(batch_start, batch_end + 1):
                    try:
                        raw_text = doc[page_num - 1].get_text("text") or ""
                    except Exception as exc:  # noqa: BLE001 — skip single corrupted page
                        warnings.append(
                            f"Failed to read text on page {page_num}: {exc}"
                        )
                        raw_text = ""
                    cleaned_raw = _clean_text(raw_text)
                    md_text = md_by_page.get(page_num, "")
                    pages.append(
                        ParsedPage(
                            page_number=page_num,
                            raw_text=cleaned_raw,
                            markdown=md_text or cleaned_raw,
                        )
                    )

                done_pages += len(zero_based_pages)
                batch_secs = time.perf_counter() - batch_started
                if on_progress is not None:
                    on_progress(
                        done_pages,
                        total_pages,
                        (
                            f"Parsed pages {batch_start}-{batch_end} of {last_page} "
                            f"with PyMuPDF4LLM ({batch_secs:.2f}s)."
                        ),
                    )

        full_markdown = "\n\n".join(
            f"<!-- page: {p.page_number} -->\n{p.markdown}"
            for p in pages
            if p.markdown.strip()
        )
        raw_text_all = "\n\n".join(
            f"<!-- page: {p.page_number} -->\n{p.raw_text}"
            for p in pages
            if p.raw_text.strip()
        )

        try:
            pkg_version = version("pymupdf4llm")
        except PackageNotFoundError:
            pkg_version = getattr(pymupdf4llm, "__version__", "unknown")

        structured_json: dict[str, Any] = {
            "parser": self.name,
            "version": pkg_version,
            "use_layout": self._options.use_layout,
            "use_ocr": self._options.use_ocr if self._options.use_layout else False,
            "page_count": len(pages),
            "outline": [
                {"title": o.title, "page_number": o.page_number} for o in outline
            ],
            "pages": [
                {
                    "page_number": p.page_number,
                    "raw_chars": len(p.raw_text),
                    "markdown_chars": len(p.markdown),
                }
                for p in pages
            ],
        }

        return ParsedDocument(
            parser_name=self.name,
            parser_version=pkg_version,
            page_count=len(pages),
            pages=pages,
            outline=outline,
            raw_text=raw_text_all,
            structured_json=structured_json,
            markdown=full_markdown,
            assets=assets,
            warnings=warnings,
            duration_seconds=round(time.perf_counter() - started, 3),
        )
