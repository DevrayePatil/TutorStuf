import logging
import time
import uuid
from dataclasses import dataclass
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path
from typing import Any

from server.books.parsers.base import (
    ParsedAsset,
    ParsedDocument,
    ParsedPage,
    ProgressCallback,
)
from server.books.parsers.pypdf_parser import (
    extract_pdf_outline,
    extract_raw_pages_with_pypdf,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class DoclingOptions:
    do_ocr: bool = False
    do_formula_enrichment: bool = True
    export_images: bool = True
    image_scale: float = 2.0
    num_threads: int = 4
    page_batch_size: int = 5


_converter_cache: dict[DoclingOptions, Any] = {}


def _get_docling_converter(options: DoclingOptions) -> Any:
    cached = _converter_cache.get(options)
    if cached is not None:
        return cached

    # Lazy import keeps startup and unit tests fast without loading ML weights.
    from docling.datamodel.accelerator_options import AcceleratorOptions
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption

    pipeline_options = PdfPipelineOptions()
    pipeline_options.do_ocr = options.do_ocr
    pipeline_options.do_table_structure = True
    pipeline_options.do_formula_enrichment = options.do_formula_enrichment
    pipeline_options.generate_picture_images = options.export_images
    pipeline_options.images_scale = options.image_scale
    pipeline_options.accelerator_options = AcceleratorOptions(
        num_threads=max(1, options.num_threads),
        device="auto",
    )

    converter = DocumentConverter(
        format_options={
            InputFormat.PDF: PdfFormatOption(pipeline_options=pipeline_options)
        }
    )
    _converter_cache[options] = converter
    return converter


def _extract_bbox(item: Any) -> dict[str, float] | None:
    prov = getattr(item, "prov", None)
    if not prov:
        return None
    bbox = getattr(prov[0], "bbox", None)
    if bbox is None:
        return None
    try:
        return {
            "left": float(bbox.l),
            "top": float(bbox.t),
            "right": float(bbox.r),
            "bottom": float(bbox.b),
        }
    except Exception:  # noqa: BLE001 — optional provenance metadata
        return None


def _extract_page_no(item: Any, default_page: int = 1) -> int:
    prov = getattr(item, "prov", None)
    if prov:
        page_no = getattr(prov[0], "page_no", None)
        if isinstance(page_no, int) and page_no >= 1:
            return page_no
    return default_page


def _export_picture_assets(
    doc: Any,
    assets_dir: Path,
    warnings: list[str],
    *,
    page_offset: int = 0,
    asset_index_start: int = 1,
) -> list[ParsedAsset]:
    pictures = getattr(doc, "pictures", None)
    if not pictures:
        return []

    assets_dir.mkdir(parents=True, exist_ok=True)
    assets: list[ParsedAsset] = []
    for idx, picture in enumerate(pictures, start=asset_index_start):
        try:
            image = picture.get_image(doc)
        except Exception as exc:  # noqa: BLE001 — continue if one crop fails
            warnings.append(f"Could not export figure #{idx}: {exc}")
            continue
        if image is None:
            continue

        page_num = _extract_page_no(picture) + page_offset
        filename = f"figure_p{page_num:03d}_{idx:03d}.png"
        target_path = assets_dir / filename
        try:
            image.save(target_path, format="PNG")
        except Exception as exc:  # noqa: BLE001 — skip unreadable image buffer
            warnings.append(f"Failed to save figure #{idx} ({filename}): {exc}")
            continue

        caption_text: str | None = None
        try:
            raw_caption = picture.caption_text(doc)
            if isinstance(raw_caption, str) and raw_caption.strip():
                caption_text = raw_caption.strip()
        except Exception as exc:  # noqa: BLE001 — captions are optional
            logger.debug("No caption extracted for figure #%d: %s", idx, exc)

        assets.append(
            ParsedAsset(
                asset_id=str(uuid.uuid4()),
                asset_type="figure",
                page_number=page_num,
                caption=caption_text,
                bbox=_extract_bbox(picture),
                file_path=target_path,
                mime_type="image/png",
            )
        )
    return assets


def _build_page_markdown_map(doc: Any, page_numbers: list[int]) -> dict[int, str]:
    page_md: dict[int, str] = {}
    for page_num in page_numbers:
        try:
            rendered = doc.export_to_markdown(page_no=page_num)
            if isinstance(rendered, str):
                page_md[page_num] = rendered.strip()
        except TypeError:
            # Older Docling versions without page_no parameter fall back below.
            return {}
        except Exception as exc:  # noqa: BLE001 — fall back to full export
            logger.debug(
                "Per-page markdown export failed on page %d: %s", page_num, exc
            )
            page_md[page_num] = ""
    return page_md


class DoclingParser:
    """Primary PDF parser preserving layout, tables, formulas, figures, and page refs."""

    def __init__(self, options: DoclingOptions | None = None) -> None:
        self._options = options or DoclingOptions()

    @property
    def name(self) -> str:
        return "docling"

    def parse(
        self,
        pdf_path: Path,
        *,
        assets_dir: Path,
        page_range: tuple[int, int] | None = None,
        on_progress: ProgressCallback | None = None,
    ) -> ParsedDocument:
        started = time.perf_counter()
        warnings: list[str] = []

        # Preserve unmodified raw text extracted independently via pypdf.
        raw_pages, outline, raw_warnings = extract_raw_pages_with_pypdf(
            pdf_path, page_range=page_range
        )
        warnings.extend(raw_warnings)
        if not outline:
            outline = extract_pdf_outline(pdf_path)

        total_pages = len(raw_pages)
        if total_pages == 0:
            raise ValueError("PDF file contains no readable pages")

        if on_progress is not None:
            on_progress(
                0,
                total_pages,
                f"Loaded {total_pages} pages. Initializing Docling layout models...",
            )

        converter = _get_docling_converter(self._options)
        first_page = raw_pages[0].page_number
        last_page = raw_pages[-1].page_number
        batch_size = max(1, self._options.page_batch_size)
        raw_by_page = {p.page_number: p for p in raw_pages}

        pages: list[ParsedPage] = []
        assets: list[ParsedAsset] = []
        batch_dicts: list[dict[str, Any]] = []
        asset_counter = 1
        single_batch_doc: Any = None
        single_batch_md: str | None = None

        done_pages = 0
        for batch_start in range(first_page, last_page + 1, batch_size):
            batch_end = min(last_page, batch_start + batch_size - 1)
            batch_started = time.perf_counter()

            if on_progress is not None:
                on_progress(
                    done_pages,
                    total_pages,
                    (
                        f"Parsing pages {batch_start}-{batch_end} of {last_page} "
                        "with Docling..."
                    ),
                )

            result = converter.convert(
                pdf_path,
                page_range=(batch_start, batch_end),
            )
            doc = result.document

            batch_dict: dict[str, Any] = doc.export_to_dict()
            batch_dicts.append(batch_dict)

            batch_page_nums = list(range(batch_start, batch_end + 1))
            per_page_md = _build_page_markdown_map(doc, batch_page_nums)

            if total_pages <= batch_size and not per_page_md:
                single_batch_doc = doc
                single_batch_md = str(doc.export_to_markdown()).strip()

            batch_fallback_md = (
                "" if per_page_md else str(doc.export_to_markdown()).strip()
            )
            for idx, page_num in enumerate(batch_page_nums):
                raw_page = raw_by_page[page_num]
                if per_page_md:
                    md_text = per_page_md.get(page_num, "")
                elif idx == 0:
                    md_text = batch_fallback_md
                else:
                    md_text = ""
                pages.append(
                    ParsedPage(
                        page_number=page_num,
                        raw_text=raw_page.raw_text,
                        markdown=md_text or raw_page.raw_text,
                    )
                )

            if self._options.export_images:
                batch_assets = _export_picture_assets(
                    doc,
                    assets_dir,
                    warnings,
                    asset_index_start=asset_counter,
                )
                assets.extend(batch_assets)
                asset_counter += len(batch_assets)

            done_pages += len(batch_page_nums)
            batch_secs = time.perf_counter() - batch_started
            if on_progress is not None:
                on_progress(
                    done_pages,
                    total_pages,
                    (
                        f"Parsed pages {batch_start}-{batch_end} of {last_page} "
                        f"with Docling ({batch_secs:.1f}s)."
                    ),
                )

        if len(batch_dicts) == 1:
            structured_json: dict[str, Any] = batch_dicts[0]
        else:
            structured_json = {
                "parser": self.name,
                "page_count": total_pages,
                "batch_size": batch_size,
                "batches": [
                    {
                        "start_page": first_page + i * batch_size,
                        "end_page": min(
                            last_page, first_page + (i + 1) * batch_size - 1
                        ),
                        "document": payload,
                    }
                    for i, payload in enumerate(batch_dicts)
                ],
            }

        if single_batch_doc is not None and single_batch_md is not None:
            full_markdown = single_batch_md
        else:
            full_markdown = "\n\n".join(
                f"<!-- page: {p.page_number} -->\n{p.markdown}"
                for p in pages
                if p.markdown.strip()
            )

        raw_text = "\n\n".join(
            f"<!-- page: {p.page_number} -->\n{p.raw_text}"
            for p in raw_pages
            if p.raw_text.strip()
        )

        try:
            pkg_version = version("docling")
        except PackageNotFoundError:
            pkg_version = "unknown"

        return ParsedDocument(
            parser_name=self.name,
            parser_version=pkg_version,
            page_count=len(pages),
            pages=pages,
            outline=outline,
            raw_text=raw_text,
            structured_json=structured_json,
            markdown=full_markdown,
            assets=assets,
            warnings=warnings,
            duration_seconds=round(time.perf_counter() - started, 3),
        )
