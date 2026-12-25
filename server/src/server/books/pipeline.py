from pathlib import Path

from openai import OpenAI

from server.books.artifacts import (
    render_pdf_pages_to_png,
    resolve_book_dir,
    save_ai_markdown_artifact,
    save_parser_json_artifact,
    save_parser_markdown_artifact,
    save_raw_text_artifact,
)
from server.books.extractor import (
    DetectedChapter,
    PageText,
    TextChunk,
    chunk_chapter_pages,
    detect_chapters,
    embed_texts,
    extract_concepts_for_chapter,
)
from server.books.formatter import (
    FormattingMode,
    detect_repeated_headers_footers,
    extract_page_numbers,
    format_section_with_openai,
    split_markdown_into_sections,
)
from server.books.parsers import ParsedPage, get_document_parser
from server.books.repository import (
    PreparedArtifact,
    PreparedAsset,
    PreparedChapter,
    PreparedChunk,
    get_book_source_file,
    list_chapters_for_formatting,
    record_book_progress,
    replace_book_contents,
    upsert_ai_formatting_result,
)
from server.config import Settings
from server.files.storage import resolve_user_file_path


def _normalize_formatting_mode(raw: str) -> FormattingMode:
    value = raw.strip().lower()
    if value in {"off", "auto", "always"}:
        return value  # type: ignore[return-value]
    return "auto"


def _slice_parsed_pages_for_chapter(
    pages: list[ParsedPage],
    start_page: int,
    end_page: int,
) -> list[ParsedPage]:
    return [p for p in pages if start_page <= p.page_number <= end_page]


def _format_chapter_markdown(
    *,
    chapter_markdown: str,
    pdf_path: Path | None,
    pages_dir: Path,
    repeated_lines: set[str],
    openai_client: OpenAI | None,
    settings: Settings,
    mode: FormattingMode,
) -> tuple[str | None, str, list[dict[str, object]], int, float]:
    sections = split_markdown_into_sections(
        chapter_markdown,
        max_section_chars=settings.openai_format_max_section_chars,
    )
    if not sections:
        return None, "skipped", [], 0, 0.0

    page_images = {}
    if settings.openai_format_send_page_images and pdf_path is not None:
        needed_pages = extract_page_numbers(chapter_markdown)[:4]
        if needed_pages:
            page_images = render_pdf_pages_to_png(pdf_path, pages_dir, needed_pages)

    output_sections: list[str] = []
    notes: list[dict[str, object]] = []
    statuses: list[str] = []
    total_tokens = 0
    total_cost = 0.0

    for sec in sections:
        result = format_section_with_openai(
            sec,
            openai_client=openai_client,
            model=settings.openai_chat_model,
            mode=mode,
            repeated_lines=repeated_lines,
            page_images=page_images,
            send_page_images=settings.openai_format_send_page_images,
            input_cost_per_1m=settings.openai_input_cost_per_1m_tokens,
            output_cost_per_1m=settings.openai_output_cost_per_1m_tokens,
        )
        output_sections.append(result.markdown)
        statuses.append(result.status)
        total_tokens += result.input_tokens + result.output_tokens
        total_cost += result.estimated_cost_usd
        notes.extend(result.flagged_issues)
        for reason in result.reasons:
            if result.status == "skipped" and "API" not in reason:
                continue
            notes.append(
                {"issue_type": f"status:{result.status}", "description": reason}
            )

    if all(s == "skipped" for s in statuses):
        return None, "skipped", notes, total_tokens, round(total_cost, 6)
    if any(s == "failed" for s in statuses) and not any(
        s in {"formatted", "flagged"} for s in statuses
    ):
        return None, "failed", notes, total_tokens, round(total_cost, 6)
    if any(s == "flagged" for s in statuses) or any(s == "failed" for s in statuses):
        status = "flagged"
    else:
        status = "formatted"

    return (
        "\n\n".join(output_sections).strip(),
        status,
        notes,
        total_tokens,
        round(total_cost, 6),
    )


def run_book_ingestion(book_id: str, settings: Settings) -> None:
    """Parse PDF via pluggable parser, save immutable artifacts, optionally format."""
    db_url = settings.resolved_database_url

    try:
        source = get_book_source_file(db_url, book_id)
        if source is None:
            record_book_progress(
                db_url,
                book_id,
                status="failed",
                progress_percent=0,
                message="Source PDF metadata could not be found.",
                error_message="Source PDF metadata missing",
                sub_progress_label="Source metadata missing",
            )
            return

        book_title, owner_user_id, stored_filename, original_filename = source
        pdf_path = resolve_user_file_path(
            settings.resolved_upload_dir,
            owner_user_id,
            stored_filename,
        )
        if not pdf_path.is_file():
            raise FileNotFoundError(
                f"Uploaded PDF '{original_filename}' is missing on disk."
            )

        parser = get_document_parser(settings)
        book_dir = resolve_book_dir(settings.resolved_books_data_dir, book_id)
        assets_dir = book_dir / "assets"
        pages_dir = book_dir / "pages"

        record_book_progress(
            db_url,
            book_id,
            status="extracting",
            progress_percent=12,
            message=(
                f"Parsing '{original_filename}' with {parser.name} "
                "(preserving layout, tables, formulas, and figures)..."
            ),
            sub_progress_label=f"Initializing {parser.name} parser",
            sub_progress_percent=None,
        )

        def _on_parse_progress(done: int, total: int, message: str) -> None:
            ratio = done / max(1, total)
            percent = 12 + int(ratio * 22)
            is_init = done == 0 and "initializing" in message.lower()
            sub_percent = None if is_init else int(ratio * 100)
            sub_label = (
                "Loading layout models"
                if is_init
                else f"Parsing pages with {parser.name}"
            )
            record_book_progress(
                db_url,
                book_id,
                status="extracting",
                progress_percent=min(34, percent),
                page_count=total if total > 0 else None,
                message=message,
                sub_progress_label=sub_label,
                sub_progress_percent=sub_percent,
                sub_progress_current=done,
                sub_progress_total=total if total > 0 else None,
            )

        parsed = parser.parse(
            pdf_path,
            assets_dir=assets_dir,
            on_progress=_on_parse_progress,
        )
        page_count = parsed.page_count

        # Always persist immutable source representations immediately after parsing.
        raw_artifact = save_raw_text_artifact(book_dir, parsed.raw_text)
        json_artifact = save_parser_json_artifact(book_dir, parsed.structured_json)
        md_artifact = save_parser_markdown_artifact(book_dir, parsed.markdown)

        artifacts: list[PreparedArtifact] = [
            PreparedArtifact(
                artifact_type=raw_artifact.artifact_type,
                parser_name=parsed.parser_name,
                model_name=None,
                storage_path=str(raw_artifact.storage_path),
                content_type=raw_artifact.content_type,
                size_bytes=raw_artifact.size_bytes,
                sha256=raw_artifact.sha256,
                status="ready",
                error_message=None,
                metadata_json={
                    "page_count": page_count,
                    "parser_version": parsed.parser_version,
                    "warnings": parsed.warnings,
                },
            ),
            PreparedArtifact(
                artifact_type=json_artifact.artifact_type,
                parser_name=parsed.parser_name,
                model_name=None,
                storage_path=str(json_artifact.storage_path),
                content_type=json_artifact.content_type,
                size_bytes=json_artifact.size_bytes,
                sha256=json_artifact.sha256,
                status="ready",
                error_message=None,
                metadata_json={
                    "page_count": page_count,
                    "parser_version": parsed.parser_version,
                    "duration_seconds": parsed.duration_seconds,
                    "asset_count": len(parsed.assets),
                    "warnings": parsed.warnings,
                },
            ),
            PreparedArtifact(
                artifact_type=md_artifact.artifact_type,
                parser_name=parsed.parser_name,
                model_name=None,
                storage_path=str(md_artifact.storage_path),
                content_type=md_artifact.content_type,
                size_bytes=md_artifact.size_bytes,
                sha256=md_artifact.sha256,
                status="ready",
                error_message=None,
                metadata_json={
                    "page_count": page_count,
                    "parser_version": parsed.parser_version,
                    "duration_seconds": parsed.duration_seconds,
                },
            ),
        ]

        prepared_assets: list[PreparedAsset] = [
            PreparedAsset(
                asset_id=asset.asset_id,
                asset_type=asset.asset_type,
                page_number=asset.page_number,
                caption=asset.caption,
                bbox=asset.bbox,
                storage_path=str(asset.file_path),
                mime_type=asset.mime_type,
                size_bytes=asset.file_path.stat().st_size
                if asset.file_path.is_file()
                else 0,
            )
            for asset in parsed.assets
        ]

        record_book_progress(
            db_url,
            book_id,
            status="chaptering",
            progress_percent=35,
            page_count=page_count,
            message=(
                f"Parsed {page_count} pages in {parsed.duration_seconds:.1f}s "
                f"({len(prepared_assets)} figures). Detecting chapters..."
            ),
            sub_progress_label="Detecting chapter boundaries",
            sub_progress_percent=None,
        )

        # Build PageText list from raw_text for existing chapter detector.
        page_texts = [
            PageText(page_number=p.page_number, text=p.raw_text) for p in parsed.pages
        ]
        detected_chapters, method = detect_chapters(
            page_texts, parsed.outline, book_title
        )
        if not detected_chapters:
            raise ValueError("No chapters could be detected from this PDF.")

        openai_client = (
            OpenAI(api_key=settings.openai_api_key.strip())
            if settings.openai_api_key.strip()
            else None
        )
        formatting_mode = _normalize_formatting_mode(settings.openai_formatting_mode)
        repeated_lines = detect_repeated_headers_footers(
            [p.markdown or p.raw_text for p in parsed.pages]
        )

        should_format = formatting_mode != "off" and openai_client is not None
        if should_format:
            record_book_progress(
                db_url,
                book_id,
                status="formatting",
                progress_percent=52,
                message=(
                    f"Detected {len(detected_chapters)} chapters via {method}. "
                    f"Running optional OpenAI formatting pass (mode={formatting_mode})..."
                ),
                sub_progress_label="Formatting chapters",
                sub_progress_percent=0,
                sub_progress_current=0,
                sub_progress_total=len(detected_chapters),
            )
        else:
            skip_reason = (
                "mode=off"
                if formatting_mode == "off"
                else "OPENAI_API_KEY not configured"
            )
            record_book_progress(
                db_url,
                book_id,
                status="formatting",
                progress_percent=52,
                message=(
                    f"Detected {len(detected_chapters)} chapters via {method}. "
                    f"Skipping OpenAI formatting ({skip_reason})."
                ),
                sub_progress_label="Formatting skipped",
                sub_progress_percent=100,
            )

        total_tokens = 0
        total_cost = 0.0
        formatted_sections_all: list[str] = []
        any_formatted = False
        chapter_results: list[
            tuple[
                DetectedChapter,
                str,
                str,
                str | None,
                str,
                list[dict[str, object]],
            ]
        ] = []

        for idx, chapter in enumerate(detected_chapters, start=1):
            chapter_pages = _slice_parsed_pages_for_chapter(
                parsed.pages, chapter.start_page, chapter.end_page
            )
            raw_content = "\n\n".join(
                f"<!-- page: {p.page_number} -->\n{p.raw_text}"
                for p in chapter_pages
                if p.raw_text.strip()
            )
            parser_markdown = "\n\n".join(
                f"<!-- page: {p.page_number} -->\n{p.markdown}"
                for p in chapter_pages
                if p.markdown.strip()
            )
            if not parser_markdown:
                parser_markdown = raw_content

            formatted_md: str | None = None
            fmt_status = "skipped"
            fmt_notes: list[dict[str, object]] = []

            if should_format:
                (
                    formatted_md,
                    fmt_status,
                    fmt_notes,
                    used_tokens,
                    used_cost,
                ) = _format_chapter_markdown(
                    chapter_markdown=parser_markdown,
                    pdf_path=pdf_path,
                    pages_dir=pages_dir,
                    repeated_lines=repeated_lines,
                    openai_client=openai_client,
                    settings=settings,
                    mode=formatting_mode,
                )
                total_tokens += used_tokens
                total_cost += used_cost
                if formatted_md:
                    any_formatted = True
                    formatted_sections_all.append(formatted_md)
                else:
                    formatted_sections_all.append(parser_markdown)
                percent = 52 + int((idx / len(detected_chapters)) * 22)
                record_book_progress(
                    db_url,
                    book_id,
                    status="formatting",
                    progress_percent=percent,
                    message=(
                        f"Formatted chapter {idx}/{len(detected_chapters)} "
                        f"'{chapter.title}' (status={fmt_status})."
                    ),
                    sub_progress_label="Formatting chapters",
                    sub_progress_percent=int((idx / len(detected_chapters)) * 100),
                    sub_progress_current=idx,
                    sub_progress_total=len(detected_chapters),
                )

            chapter_results.append(
                (
                    chapter,
                    raw_content,
                    parser_markdown,
                    formatted_md,
                    fmt_status,
                    fmt_notes,
                )
            )

        if any_formatted:
            ai_artifact = save_ai_markdown_artifact(
                book_dir, "\n\n".join(formatted_sections_all).strip()
            )
            artifacts.append(
                PreparedArtifact(
                    artifact_type=ai_artifact.artifact_type,
                    parser_name=parsed.parser_name,
                    model_name=settings.openai_chat_model,
                    storage_path=str(ai_artifact.storage_path),
                    content_type=ai_artifact.content_type,
                    size_bytes=ai_artifact.size_bytes,
                    sha256=ai_artifact.sha256,
                    status="ready",
                    error_message=None,
                    metadata_json={
                        "mode": formatting_mode,
                        "total_tokens": total_tokens,
                        "estimated_cost_usd": round(total_cost, 6),
                    },
                )
            )

        # Downstream concept segmentation & embeddings stay gated in this iteration.
        chapter_analyses: list[tuple[str, list]] = [("", [])] * len(chapter_results)
        chapter_chunks_map: list[list[TextChunk]] = [[] for _ in chapter_results]
        embeddings_by_chapter: list[list[list[float] | None]] = [
            [] for _ in chapter_results
        ]

        if settings.enable_concept_extraction:
            total_chapters = len(detected_chapters)
            record_book_progress(
                db_url,
                book_id,
                status="analyzing",
                progress_percent=78,
                message="Extracting chapter concepts...",
                sub_progress_label="Extracting chapter concepts",
                sub_progress_percent=0,
                sub_progress_current=0,
                sub_progress_total=total_chapters,
            )
            chapter_analyses = []
            for idx, chapter in enumerate(detected_chapters, start=1):
                summary, concepts, _mode = extract_concepts_for_chapter(
                    chapter,
                    openai_client=openai_client,
                    chat_model=settings.openai_chat_model,
                )
                chapter_analyses.append((summary, concepts))
                record_book_progress(
                    db_url,
                    book_id,
                    status="analyzing",
                    progress_percent=78 + int((idx / max(1, total_chapters)) * 5),
                    message=(
                        f"Extracted concepts for chapter {idx}/{total_chapters} "
                        f"'{chapter.title}'."
                    ),
                    sub_progress_label="Extracting chapter concepts",
                    sub_progress_percent=int((idx / max(1, total_chapters)) * 100),
                    sub_progress_current=idx,
                    sub_progress_total=total_chapters,
                )

        if settings.enable_embeddings:
            record_book_progress(
                db_url,
                book_id,
                status="chunking",
                progress_percent=84,
                message="Chunking chapters for embeddings...",
                sub_progress_label="Chunking chapter text",
                sub_progress_percent=None,
            )
            flat_texts: list[str] = []
            chapter_chunks_map = []
            for chapter in detected_chapters:
                chunks = chunk_chapter_pages(
                    chapter.pages,
                    chunk_size_chars=settings.chunk_size_chars,
                    chunk_overlap_chars=settings.chunk_overlap_chars,
                )
                chapter_chunks_map.append(chunks)
                flat_texts.extend(ch.content for ch in chunks)
            flat_vecs: list[list[float] | None] = [None] * len(flat_texts)
            if openai_client is not None and flat_texts:
                record_book_progress(
                    db_url,
                    book_id,
                    status="embedding",
                    progress_percent=89,
                    message=f"Generating OpenAI embeddings for {len(flat_texts)} chunks...",
                    sub_progress_label=f"Embedding {len(flat_texts)} chunks",
                    sub_progress_percent=None,
                )
                vectors = embed_texts(
                    flat_texts,
                    openai_client=openai_client,
                    embedding_model=settings.openai_embedding_model,
                    dimensions=settings.openai_embedding_dimensions,
                )
                flat_vecs = [v for v in vectors]
            cursor = 0
            embeddings_by_chapter = []
            for chunks in chapter_chunks_map:
                embeddings_by_chapter.append(flat_vecs[cursor : cursor + len(chunks)])
                cursor += len(chunks)

        record_book_progress(
            db_url,
            book_id,
            status="saving",
            progress_percent=95,
            message=(
                f"Saving {len(detected_chapters)} chapters, "
                f"{len(artifacts)} artifacts, and {len(prepared_assets)} assets..."
            ),
            sub_progress_label="Saving to database",
            sub_progress_percent=None,
        )

        prepared_chapters: list[PreparedChapter] = []
        for (
            chapter,
            raw_content,
            parser_markdown,
            formatted_md,
            fmt_status,
            fmt_notes,
        ), (summary, concepts), raw_chunks, chunk_vecs in zip(
            chapter_results,
            chapter_analyses,
            chapter_chunks_map,
            embeddings_by_chapter,
            strict=True,
        ):
            prepared_chunks = [
                PreparedChunk(
                    page_number=raw_chunk.page_number,
                    content=raw_chunk.content,
                    embedding=vec,
                )
                for raw_chunk, vec in zip(raw_chunks, chunk_vecs, strict=True)
            ]
            display_content = formatted_md or parser_markdown or raw_content
            prepared_chapters.append(
                PreparedChapter(
                    chapter_number=chapter.chapter_number,
                    title=chapter.title,
                    summary=summary,
                    content=display_content,
                    raw_content=raw_content,
                    parser_markdown=parser_markdown,
                    formatted_markdown=formatted_md,
                    formatting_status=fmt_status,
                    formatting_notes=fmt_notes,
                    start_page=chapter.start_page,
                    end_page=chapter.end_page,
                    concepts=concepts,
                    chunks=prepared_chunks,
                )
            )

        replace_book_contents(
            db_url,
            book_id,
            page_count=page_count,
            chapters=prepared_chapters,
            parser_name=parsed.parser_name,
            formatting_enabled=any_formatted,
            formatting_tokens=total_tokens,
            formatting_cost_usd=round(total_cost, 6) if should_format else None,
            artifacts=artifacts,
            assets=prepared_assets,
        )
    except Exception as exc:  # noqa: BLE001 — surface failure message on book record
        record_book_progress(
            db_url,
            book_id,
            status="failed",
            progress_percent=100,
            message=f"Processing failed: {exc}",
            error_message=str(exc),
            sub_progress_label="Stopped due to error",
        )


def run_book_formatting_only(
    book_id: str,
    settings: Settings,
    *,
    mode_override: FormattingMode | None = None,
) -> None:
    """Re-run only the optional OpenAI formatting pass without re-running Docling."""
    db_url = settings.resolved_database_url
    try:
        source = get_book_source_file(db_url, book_id)
        if source is None:
            record_book_progress(
                db_url,
                book_id,
                status="failed",
                progress_percent=0,
                message="Source book not found.",
                error_message="Book missing",
            )
            return

        _title, owner_user_id, stored_filename, _orig = source
        pdf_path = resolve_user_file_path(
            settings.resolved_upload_dir, owner_user_id, stored_filename
        )
        book_dir = resolve_book_dir(settings.resolved_books_data_dir, book_id)
        pages_dir = book_dir / "pages"
        chapters = list_chapters_for_formatting(db_url, book_id)
        if not chapters:
            return

        mode = mode_override or _normalize_formatting_mode(
            settings.openai_formatting_mode
        )
        openai_client = (
            OpenAI(api_key=settings.openai_api_key.strip())
            if settings.openai_api_key.strip()
            else None
        )
        if openai_client is None:
            record_book_progress(
                db_url,
                book_id,
                status="ready",
                progress_percent=100,
                message="Skipped formatting pass: OPENAI_API_KEY not configured.",
            )
            return

        record_book_progress(
            db_url,
            book_id,
            status="formatting",
            progress_percent=40,
            message=f"Running OpenAI formatting pass (mode={mode})...",
            sub_progress_label="Formatting chapters",
            sub_progress_percent=0,
            sub_progress_current=0,
            sub_progress_total=len(chapters),
        )

        repeated_lines = detect_repeated_headers_footers(
            [ch["parser_markdown"] for ch in chapters]
        )
        chapter_updates: list[dict[str, object]] = []
        full_sections: list[str] = []
        total_tokens = 0
        total_cost = 0.0

        for idx, ch in enumerate(chapters, start=1):
            formatted_md, fmt_status, fmt_notes, used_tokens, used_cost = (
                _format_chapter_markdown(
                    chapter_markdown=ch["parser_markdown"],
                    pdf_path=pdf_path if pdf_path.is_file() else None,
                    pages_dir=pages_dir,
                    repeated_lines=repeated_lines,
                    openai_client=openai_client,
                    settings=settings,
                    mode=mode,
                )
            )
            total_tokens += used_tokens
            total_cost += used_cost
            full_sections.append(formatted_md or ch["parser_markdown"])
            chapter_updates.append(
                {
                    "chapter_id": ch["id"],
                    "formatted_markdown": formatted_md,
                    "formatting_status": fmt_status,
                    "formatting_notes": fmt_notes,
                }
            )
            record_book_progress(
                db_url,
                book_id,
                status="formatting",
                progress_percent=40 + int((idx / len(chapters)) * 55),
                message=(
                    f"Formatted chapter {idx}/{len(chapters)} "
                    f"'{ch['title']}' (status={fmt_status})."
                ),
                sub_progress_label="Formatting chapters",
                sub_progress_percent=int((idx / len(chapters)) * 100),
                sub_progress_current=idx,
                sub_progress_total=len(chapters),
            )

        ai_artifact = save_ai_markdown_artifact(
            book_dir, "\n\n".join(full_sections).strip()
        )
        upsert_ai_formatting_result(
            db_url,
            book_id,
            chapter_updates=chapter_updates,
            artifact=PreparedArtifact(
                artifact_type=ai_artifact.artifact_type,
                parser_name="openai-format",
                model_name=settings.openai_chat_model,
                storage_path=str(ai_artifact.storage_path),
                content_type=ai_artifact.content_type,
                size_bytes=ai_artifact.size_bytes,
                sha256=ai_artifact.sha256,
                status="ready",
                error_message=None,
                metadata_json={
                    "mode": mode,
                    "total_tokens": total_tokens,
                    "estimated_cost_usd": round(total_cost, 6),
                },
            ),
            formatting_tokens=total_tokens,
            formatting_cost_usd=round(total_cost, 6),
        )
    except Exception as exc:  # noqa: BLE001 — keep parser artifacts intact
        record_book_progress(
            db_url,
            book_id,
            status="ready",
            progress_percent=100,
            message=f"Formatting pass failed (original extraction preserved): {exc}",
        )
