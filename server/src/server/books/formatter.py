import base64
import itertools
import re
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from openai import OpenAI
from openai.types.responses import (
    EasyInputMessageParam,
    ResponseInputContentParam,
    ResponseInputImageParam,
    ResponseInputTextParam,
)
from pydantic import BaseModel, Field

FormattingMode = Literal["off", "auto", "always"]

_PAGE_MARKER_RE = re.compile(r"<!--\s*page:\s*(\d+)\s*-->")
_HEADING_RE = re.compile(r"^(#{1,6})\s+.+", re.MULTILINE)
_FORMULA_PLACEHOLDER_RE = re.compile(
    r"<!--\s*formula-not-decoded\s*-->|\[\[formula\]\]", re.IGNORECASE
)
_NUMBER_TOKEN_RE = re.compile(r"\b\d+(?:\.\d+)?\b")
_REPEATED_BOILERPLATE_RE = re.compile(
    r"(?:reprint\s+\d{4}-\d{2}|rationalised\s+\d{4}-\d{2}|not to be republished)",
    re.IGNORECASE,
)


class FlaggedIssue(BaseModel):
    page_number: int | None = None
    issue_type: str = Field(
        description="e.g. incomplete_text, ambiguous_formula, broken_table, missing_diagram"
    )
    excerpt: str = Field(default="")
    description: str


class FormattedSectionResponse(BaseModel):
    formatted_markdown: str = Field(min_length=1)
    changes_made: list[str] = Field(default_factory=list)
    flagged_issues: list[FlaggedIssue] = Field(default_factory=list)


@dataclass(frozen=True)
class QualitySignal:
    needs_formatting: bool
    needs_visual_context: bool
    reasons: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class SectionFormatResult:
    markdown: str
    status: Literal["skipped", "formatted", "flagged", "failed"]
    changes_made: list[str]
    flagged_issues: list[dict[str, Any]]
    reasons: list[str]
    input_tokens: int = 0
    output_tokens: int = 0
    estimated_cost_usd: float = 0.0
    duration_seconds: float = 0.0
    used_visual_context: bool = False


def extract_page_numbers(markdown: str) -> list[int]:
    return sorted({int(m.group(1)) for m in _PAGE_MARKER_RE.finditer(markdown)})


def detect_repeated_headers_footers(pages_text: list[str]) -> set[str]:
    """Identify short lines repeating across >= 3 pages (running headers/footers)."""
    counts: Counter[str] = Counter()
    for text in pages_text:
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        edge_lines = set(lines[:2] + lines[-2:])
        for line in edge_lines:
            if 4 <= len(line) <= 100:
                counts[line] += 1
    return {line for line, count in counts.items() if count >= 3}


def assess_section_quality(
    markdown: str,
    *,
    repeated_lines: set[str] | None = None,
) -> QualitySignal:
    reasons: list[str] = []
    needs_visual = False

    if _FORMULA_PLACEHOLDER_RE.search(markdown):
        reasons.append("Undecoded formula placeholder detected")
        needs_visual = True

    if markdown.count("$$") % 2 != 0:
        reasons.append("Unbalanced display math delimiters ($$)")
        needs_visual = True

    if _REPEATED_BOILERPLATE_RE.search(markdown):
        reasons.append("Publisher boilerplate header/footer detected")

    if repeated_lines:
        for line in markdown.splitlines():
            if line.strip() in repeated_lines:
                reasons.append("Repeated running header/footer line detected")
                break

    # Check unbalanced pipe table column counts.
    table_cols: set[int] = set()
    for line in markdown.splitlines():
        stripped = line.strip()
        if stripped.startswith("|") and stripped.endswith("|"):
            table_cols.add(stripped.count("|"))
        else:
            if len(table_cols) > 1:
                reasons.append("Inconsistent Markdown table column counts")
                needs_visual = True
                break
            table_cols.clear()
    if (
        len(table_cols) > 1
        and "Inconsistent Markdown table column counts" not in reasons
    ):
        reasons.append("Inconsistent Markdown table column counts")
        needs_visual = True

    # Check skipped heading levels (e.g. # followed directly by ###).
    levels = [len(m.group(1)) for m in _HEADING_RE.finditer(markdown)]
    for prev, curr in itertools.pairwise(levels):
        if curr - prev > 1:
            reasons.append("Skipped Markdown heading hierarchy level")
            break

    # Check excessive broken mid-sentence single line wraps.
    lines = [line.strip() for line in markdown.splitlines() if line.strip()]
    content_lines = [
        line
        for line in lines
        if not line.startswith(("#", "|", "-", "*", ">", "<!--", "```", "$$"))
    ]
    if len(content_lines) >= 6:
        lowercase_starts = sum(
            1 for line in content_lines[1:] if line and line[0].islower()
        )
        if lowercase_starts / len(content_lines) >= 0.25:
            reasons.append("Broken mid-sentence line/paragraph boundaries")

    return QualitySignal(
        needs_formatting=bool(reasons),
        needs_visual_context=needs_visual,
        reasons=reasons,
    )


def split_markdown_into_sections(
    markdown: str,
    *,
    max_section_chars: int = 8000,
) -> list[str]:
    """Split markdown along page markers/headings without exceeding budget."""
    text = markdown.strip()
    if not text:
        return []
    limit = max(1500, max_section_chars)
    if len(text) <= limit:
        return [text]

    blocks = re.split(r"(?=<!--\s*page:\s*\d+\s*-->)", text)
    sections: list[str] = []
    current = ""
    for block in blocks:
        stripped = block.strip()
        if not stripped:
            continue
        if len(current) + len(stripped) + 2 <= limit:
            current = f"{current}\n\n{stripped}".strip() if current else stripped
            continue
        if current:
            sections.append(current)
        if len(stripped) <= limit:
            current = stripped
        else:
            # Split oversized page block on paragraph boundaries.
            part = ""
            for para in stripped.split("\n\n"):
                if len(part) + len(para) + 2 <= limit:
                    part = f"{part}\n\n{para}".strip() if part else para
                else:
                    if part:
                        sections.append(part)
                    part = para
            current = part
    if current:
        sections.append(current)
    return sections


def validate_formatted_markdown(
    source_markdown: str,
    formatted_markdown: str,
) -> tuple[bool, list[str]]:
    """Verify AI output did not drop page markers, numbers, or invent bulk text."""
    issues: list[str] = []
    candidate = formatted_markdown.strip()
    if not candidate:
        return False, ["Formatted output is empty"]

    src_len = max(1, len(source_markdown.strip()))
    ratio = len(candidate) / src_len
    if ratio < 0.70:
        issues.append(f"Output too short compared to source (ratio={ratio:.2f})")
    if ratio > 1.35:
        issues.append(f"Output unexpectedly expanded vs source (ratio={ratio:.2f})")

    src_pages = set(extract_page_numbers(source_markdown))
    out_pages = set(extract_page_numbers(candidate))
    missing_pages = sorted(src_pages - out_pages)
    if missing_pages:
        issues.append(f"Missing source page markers: {missing_pages}")

    src_numbers = Counter(_NUMBER_TOKEN_RE.findall(source_markdown))
    out_numbers = Counter(_NUMBER_TOKEN_RE.findall(candidate))
    missing_numbers = [
        num for num, count in src_numbers.items() if out_numbers.get(num, 0) < count
    ]
    if src_numbers and len(missing_numbers) / max(1, len(src_numbers)) > 0.25:
        issues.append(
            f"Too many numeric tokens missing from formatted output: {missing_numbers[:10]}"
        )

    return len(issues) == 0, issues


def _build_editor_instructions() -> str:
    return (
        "You are a strict textbook copy-editor formatting OCR/PDF Markdown output. "
        "Your ONLY allowed edits are:\n"
        "- Fix broken paragraph/line wraps and reading order.\n"
        "- Remove obvious repeated page headers, footers, or publisher stamps.\n"
        "- Restore clean heading hierarchy (#, ##, ###) without changing heading words.\n"
        "- Fix Markdown table syntax and LaTeX math formatting ($...$ / $$...$$).\n"
        "- Preserve ALL <!-- page: N --> markers in place.\n"
        "- Preserve original wording, numbers, exercises, questions, and captions EXACTLY.\n"
        "STRICT PROHIBITIONS:\n"
        "- Do NOT summarize, paraphrase, translate, or omit textbook content.\n"
        "- Do NOT invent missing text, answers, explanations, or facts.\n"
        "- If any formula, table cell, or text is ambiguous or incomplete, keep what "
        "is readable and add an entry to flagged_issues explaining the ambiguity."
    )


def _encode_image_data_url(image_path: Path) -> str:
    encoded = base64.b64encode(image_path.read_bytes()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _estimate_cost(
    input_tokens: int,
    output_tokens: int,
    input_per_1m: float,
    output_per_1m: float,
) -> float:
    return round(
        (input_tokens / 1_000_000) * input_per_1m
        + (output_tokens / 1_000_000) * output_per_1m,
        6,
    )


def format_section_with_openai(
    source_markdown: str,
    *,
    openai_client: OpenAI | None,
    model: str,
    mode: FormattingMode = "auto",
    repeated_lines: set[str] | None = None,
    page_images: dict[int, Path] | None = None,
    send_page_images: bool = False,
    input_cost_per_1m: float = 0.15,
    output_cost_per_1m: float = 0.60,
) -> SectionFormatResult:
    if mode == "off" or not source_markdown.strip():
        return SectionFormatResult(
            markdown=source_markdown,
            status="skipped",
            changes_made=[],
            flagged_issues=[],
            reasons=["Formatting mode is off"] if mode == "off" else ["Empty section"],
        )

    signal = assess_section_quality(source_markdown, repeated_lines=repeated_lines)
    if mode == "auto" and not signal.needs_formatting:
        return SectionFormatResult(
            markdown=source_markdown,
            status="skipped",
            changes_made=[],
            flagged_issues=[],
            reasons=["Passed deterministic quality checks — skipped API call"],
        )

    if openai_client is None:
        return SectionFormatResult(
            markdown=source_markdown,
            status="skipped",
            changes_made=[],
            flagged_issues=[],
            reasons=[*signal.reasons, "OPENAI_API_KEY not configured"],
        )

    started = time.perf_counter()
    input_content: list[ResponseInputContentParam] = [
        ResponseInputTextParam(
            type="input_text",
            text=(
                "Format the following extracted textbook section faithfully. "
                f"Detected issues: {', '.join(signal.reasons) or 'manual format pass'}.\n\n"
                f"{source_markdown}"
            ),
        )
    ]
    used_visual = False
    if send_page_images and signal.needs_visual_context and page_images:
        for page_num in extract_page_numbers(source_markdown)[:2]:
            img_path = page_images.get(page_num)
            if img_path and img_path.is_file():
                input_content.append(
                    ResponseInputImageParam(
                        type="input_image",
                        detail="high",
                        image_url=_encode_image_data_url(img_path),
                    )
                )
                used_visual = True

    try:
        response = openai_client.responses.parse(
            model=model,
            instructions=_build_editor_instructions(),
            input=[EasyInputMessageParam(role="user", content=input_content)],
            text_format=FormattedSectionResponse,
        )
    except Exception as exc:  # noqa: BLE001 — preserve source markdown on API failure
        return SectionFormatResult(
            markdown=source_markdown,
            status="failed",
            changes_made=[],
            flagged_issues=[
                {
                    "issue_type": "api_error",
                    "description": f"OpenAI formatting failed: {exc}",
                }
            ],
            reasons=signal.reasons,
            duration_seconds=round(time.perf_counter() - started, 3),
            used_visual_context=used_visual,
        )

    usage = getattr(response, "usage", None)
    input_tokens = int(getattr(usage, "input_tokens", 0) or 0)
    output_tokens = int(getattr(usage, "output_tokens", 0) or 0)
    cost = _estimate_cost(
        input_tokens, output_tokens, input_cost_per_1m, output_cost_per_1m
    )

    parsed = response.output_parsed
    if parsed is None:
        return SectionFormatResult(
            markdown=source_markdown,
            status="failed",
            changes_made=[],
            flagged_issues=[
                {
                    "issue_type": "parse_error",
                    "description": "OpenAI returned no structured formatting response",
                }
            ],
            reasons=signal.reasons,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            estimated_cost_usd=cost,
            duration_seconds=round(time.perf_counter() - started, 3),
            used_visual_context=used_visual,
        )

    is_valid, validation_issues = validate_formatted_markdown(
        source_markdown, parsed.formatted_markdown
    )
    flagged = [issue.model_dump() for issue in parsed.flagged_issues]
    if not is_valid:
        for msg in validation_issues:
            flagged.append({"issue_type": "validation_rejected", "description": msg})
        return SectionFormatResult(
            markdown=source_markdown,
            status="failed",
            changes_made=[],
            flagged_issues=flagged,
            reasons=signal.reasons,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            estimated_cost_usd=cost,
            duration_seconds=round(time.perf_counter() - started, 3),
            used_visual_context=used_visual,
        )

    status: Literal["formatted", "flagged"] = "flagged" if flagged else "formatted"
    return SectionFormatResult(
        markdown=parsed.formatted_markdown.strip(),
        status=status,
        changes_made=parsed.changes_made,
        flagged_issues=flagged,
        reasons=signal.reasons,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        estimated_cost_usd=cost,
        duration_seconds=round(time.perf_counter() - started, 3),
        used_visual_context=used_visual,
    )
