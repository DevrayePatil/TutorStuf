"""Compare Docling-only vs Docling + OpenAI formatting on NCERT PDF samples.

Usage:
    cd server
    uv run --no-sync python scripts/evaluate_extraction.py path/to/ncert_sample.pdf
    uv run --no-sync python scripts/evaluate_extraction.py eval_samples/ --out reports/eval
"""

import argparse
import difflib
import itertools
import json
import re
import time
from pathlib import Path
from typing import Any

from openai import OpenAI

from server.books.artifacts import render_pdf_pages_to_png
from server.books.formatter import (
    detect_repeated_headers_footers,
    extract_page_numbers,
    format_section_with_openai,
    split_markdown_into_sections,
)
from server.books.parsers import get_document_parser
from server.config import get_settings

_NUMBER_RE = re.compile(r"\b\d+(?:\.\d+)?\b")
_TABLE_ROW_RE = re.compile(r"^\|.*\|$", re.MULTILINE)
_HEADING_RE = re.compile(r"^#{1,6}\s+.+", re.MULTILINE)


def _compute_metrics(raw_text: str, markdown: str) -> dict[str, Any]:
    raw_words = raw_text.split()
    md_words = markdown.split()
    raw_nums = set(_NUMBER_RE.findall(raw_text))
    md_nums = set(_NUMBER_RE.findall(markdown))
    retained_nums = (
        round(len(raw_nums & md_nums) / len(raw_nums), 4) if raw_nums else 1.0
    )

    headings = [len(m.group(0).split()[0]) for m in _HEADING_RE.finditer(markdown)]
    heading_skips = sum(1 for a, b in itertools.pairwise(headings) if b - a > 1)

    return {
        "word_count": len(md_words),
        "char_count": len(markdown),
        "word_ratio_vs_raw": round(len(md_words) / max(1, len(raw_words)), 3),
        "number_retention_ratio": retained_nums,
        "heading_count": len(headings),
        "heading_hierarchy_skips": heading_skips,
        "table_rows": len(_TABLE_ROW_RE.findall(markdown)),
        "display_math_blocks": markdown.count("$$") // 2,
        "page_markers": len(extract_page_numbers(markdown)),
    }


def evaluate_pdf(pdf_path: Path, output_dir: Path) -> dict[str, Any]:
    settings = get_settings()
    sample_out = output_dir / pdf_path.stem
    sample_out.mkdir(parents=True, exist_ok=True)

    parser = get_document_parser(settings)
    parse_started = time.perf_counter()
    parsed = parser.parse(pdf_path, assets_dir=sample_out / "assets")
    parse_seconds = round(time.perf_counter() - parse_started, 3)

    (sample_out / "raw.txt").write_text(parsed.raw_text, encoding="utf-8")
    (sample_out / "docling.md").write_text(parsed.markdown, encoding="utf-8")
    (sample_out / "docling.json").write_text(
        json.dumps(parsed.structured_json, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    docling_metrics = _compute_metrics(parsed.raw_text, parsed.markdown)

    # Optional OpenAI formatting pass
    openai_client = (
        OpenAI(api_key=settings.openai_api_key.strip())
        if settings.openai_api_key.strip()
        else None
    )
    sections = split_markdown_into_sections(
        parsed.markdown, max_section_chars=settings.openai_format_max_section_chars
    )
    repeated = detect_repeated_headers_footers(
        [p.markdown or p.raw_text for p in parsed.pages]
    )
    page_images = (
        render_pdf_pages_to_png(
            pdf_path,
            sample_out / "pages",
            [p.page_number for p in parsed.pages],
        )
        if settings.openai_format_send_page_images and openai_client is not None
        else {}
    )

    formatted_parts: list[str] = []
    flagged_issues: list[dict[str, Any]] = []
    changes_made: list[str] = []
    sections_sent = 0
    sections_skipped = 0
    input_tokens = 0
    output_tokens = 0
    cost_usd = 0.0
    format_seconds = 0.0

    for sec in sections:
        result = format_section_with_openai(
            sec,
            openai_client=openai_client,
            model=settings.openai_chat_model,
            mode="auto",
            repeated_lines=repeated,
            page_images=page_images,
            send_page_images=settings.openai_format_send_page_images,
            input_cost_per_1m=settings.openai_input_cost_per_1m_tokens,
            output_cost_per_1m=settings.openai_output_cost_per_1m_tokens,
        )
        formatted_parts.append(result.markdown)
        flagged_issues.extend(result.flagged_issues)
        changes_made.extend(result.changes_made)
        input_tokens += result.input_tokens
        output_tokens += result.output_tokens
        cost_usd += result.estimated_cost_usd
        format_seconds += result.duration_seconds
        if result.status == "skipped":
            sections_skipped += 1
        else:
            sections_sent += 1

    ai_markdown = "\n\n".join(formatted_parts).strip()
    (sample_out / "formatted.md").write_text(ai_markdown, encoding="utf-8")

    ai_metrics = _compute_metrics(parsed.raw_text, ai_markdown)
    similarity = round(
        difflib.SequenceMatcher(None, parsed.markdown, ai_markdown).ratio(), 4
    )

    return {
        "file": str(pdf_path),
        "parser": parsed.parser_name,
        "parser_version": parsed.parser_version,
        "page_count": parsed.page_count,
        "figure_assets": len(parsed.assets),
        "warnings": parsed.warnings,
        "docling_time_s": parse_seconds,
        "docling_metrics": docling_metrics,
        "openai_enabled": openai_client is not None,
        "openai_model": settings.openai_chat_model if openai_client else None,
        "openai_time_s": round(format_seconds, 3),
        "sections_total": len(sections),
        "sections_sent_to_openai": sections_sent,
        "sections_skipped": sections_skipped,
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "estimated_cost_usd": round(cost_usd, 6),
        "faithfulness_similarity_to_docling": similarity,
        "changes_made": changes_made,
        "flagged_issues": flagged_issues,
        "ai_metrics": ai_metrics,
    }


def _render_markdown_report(results: list[dict[str, Any]]) -> str:
    lines = [
        "# Extraction Evaluation Report",
        "",
        "| File | Pages | Figures | Parser Time (s) | OpenAI Time (s) | Sections Sent/Total | Tokens | Cost (USD) | Similarity | Flagged Issues |",
        "| :--- | ---: | ---: | ---: | ---: | :---: | ---: | ---: | ---: | ---: |",
    ]
    for r in results:
        lines.append(
            f"| `{Path(r['file']).name}` | {r['page_count']} | {r['figure_assets']} "
            f"| {r['docling_time_s']} | {r['openai_time_s']} "
            f"| {r['sections_sent_to_openai']}/{r['sections_total']} "
            f"| {r['input_tokens'] + r['output_tokens']} | ${r['estimated_cost_usd']:.5f} "
            f"| {r['faithfulness_similarity_to_docling']} | {len(r['flagged_issues'])} |"
        )
    return "\n".join(lines) + "\n"


def main() -> None:
    arg_parser = argparse.ArgumentParser(
        description="Evaluate Docling vs Docling + OpenAI formatting on PDF samples."
    )
    arg_parser.add_argument("target", help="Path to a PDF file or folder of PDFs")
    arg_parser.add_argument(
        "--out", default="reports/extraction_eval", help="Output report directory"
    )
    args = arg_parser.parse_args()

    target = Path(args.target)
    output_dir = Path(args.out)
    output_dir.mkdir(parents=True, exist_ok=True)

    pdf_files = sorted(target.glob("*.pdf")) if target.is_dir() else [target]
    if not pdf_files:
        raise SystemExit(f"No PDF files found at {target}")

    results = [evaluate_pdf(pdf_path, output_dir) for pdf_path in pdf_files]
    (output_dir / "report.json").write_text(
        json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    report_md = _render_markdown_report(results)
    (output_dir / "report.md").write_text(report_md, encoding="utf-8")
    print(report_md)


if __name__ == "__main__":
    main()
