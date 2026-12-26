from typing import Literal

from openai import OpenAI

from server.books.extractor import embed_texts
from server.books.repository import (
    get_book_detail,
    get_chapter_detail,
    search_book_chunks,
)
from server.books.schemas import TutorMessage, TutorResponse, TutorSource
from server.config import Settings

_MAX_CONTEXT_CHARS = 14000
_MAX_EXCERPT_CHARS = 240

_TUTOR_SYSTEM_PROMPT = """\
You are TutorStuf, a patient, encouraging AI tutor teaching strictly from the provided book excerpts.

Rules:
1. Teach clearly and step by step using ONLY the facts, definitions, formulas, and examples present in the provided book excerpts.
2. Do not invent facts outside the book. If the question asks about something not covered in the provided excerpts, clearly say so and suggest related topics that ARE covered in the excerpts.
3. Cite exact chapters and pages inline where helpful (for example: *(Ch. 2, p. 14)*).
4. Format answers in clean Markdown using short headings, bullet points, bold key terms, and tables/code blocks when appropriate.
5. Keep explanations beginner-friendly yet accurate. When explaining a concept or chapter, end with one brief check-for-understanding question based on the book material.
"""


def _build_sources_from_hits(hits: list[dict[str, object]]) -> list[TutorSource]:
    sources: list[TutorSource] = []
    for hit in hits:
        raw_content = str(hit.get("content", "")).strip()
        excerpt = (
            raw_content[:_MAX_EXCERPT_CHARS].rstrip() + "..."
            if len(raw_content) > _MAX_EXCERPT_CHARS
            else raw_content
        )
        similarity_val = hit.get("similarity")
        similarity = (
            float(similarity_val) if isinstance(similarity_val, (int, float)) else None
        )
        sources.append(
            TutorSource(
                chapter_id=str(hit["chapter_id"]),
                chapter_number=int(str(hit["chapter_number"])),
                chapter_title=str(hit["chapter_title"]),
                page_number=int(str(hit["page_number"])),
                excerpt=excerpt,
                similarity=similarity,
            )
        )
    return sources


def _format_context_from_hits(hits: list[dict[str, object]]) -> str:
    blocks: list[str] = []
    total_chars = 0
    for idx, hit in enumerate(hits, start=1):
        header = (
            f"[Excerpt {idx} — Chapter {hit['chapter_number']}: "
            f"{hit['chapter_title']}, p. {hit['page_number']}]"
        )
        body = str(hit.get("content", "")).strip()
        block = f"{header}\n{body}"
        if total_chars + len(block) > _MAX_CONTEXT_CHARS and blocks:
            break
        blocks.append(block)
        total_chars += len(block)
    return "\n\n".join(blocks)


def _fallback_chapter_context(
    database_url: str,
    book_id: str,
    chapter_id: str | None,
) -> tuple[str, list[TutorSource]]:
    book = get_book_detail(database_url, book_id)
    if book is None or not book.get("chapters"):
        return "", []

    chapters: list[dict[str, object]] = list(book["chapters"])
    target_chapters: list[dict[str, object]]
    if chapter_id:
        match = [ch for ch in chapters if ch["id"] == chapter_id]
        target_chapters = match if match else chapters[:1]
    else:
        target_chapters = chapters[:3]

    blocks: list[str] = []
    sources: list[TutorSource] = []
    total_chars = 0
    per_chapter_budget = max(3000, _MAX_CONTEXT_CHARS // max(1, len(target_chapters)))

    for ch in target_chapters:
        detail = get_chapter_detail(database_url, book_id, str(ch["id"]))
        if detail is None:
            continue
        text = str(
            detail.get("formatted_markdown")
            or detail.get("parser_markdown")
            or detail.get("content")
            or ""
        ).strip()
        if not text:
            continue
        trimmed = text[:per_chapter_budget]
        if total_chars + len(trimmed) > _MAX_CONTEXT_CHARS and blocks:
            break
        ch_num = int(str(detail["chapter_number"]))
        ch_title = str(detail["title"])
        start_page = int(str(detail["start_page"]))
        end_page = int(str(detail["end_page"]))
        blocks.append(
            f"[Chapter {ch_num}: {ch_title} (pp. {start_page}-{end_page})]\n{trimmed}"
        )
        total_chars += len(trimmed)
        sources.append(
            TutorSource(
                chapter_id=str(detail["id"]),
                chapter_number=ch_num,
                chapter_title=ch_title,
                page_number=start_page,
                excerpt=(
                    trimmed[:_MAX_EXCERPT_CHARS].rstrip() + "..."
                    if len(trimmed) > _MAX_EXCERPT_CHARS
                    else trimmed
                ),
                similarity=None,
            )
        )

    return "\n\n".join(blocks), sources


def answer_book_question(
    database_url: str,
    *,
    book_id: str,
    book_title: str,
    question: str,
    chapter_id: str | None,
    history: list[TutorMessage],
    openai_client: OpenAI,
    settings: Settings,
) -> TutorResponse:
    """Answer a learner question strictly grounded in the book's indexed content."""
    clean_question = question.strip()
    retrieval_mode: Literal["chunks", "chapter_text"] = "chunks"
    context_text = ""
    sources: list[TutorSource] = []

    query_vectors = embed_texts(
        [clean_question],
        openai_client=openai_client,
        embedding_model=settings.openai_embedding_model,
        dimensions=settings.openai_embedding_dimensions,
    )
    query_embedding = query_vectors[0] if query_vectors else []

    hits: list[dict[str, object]] = []
    if query_embedding:
        hits = search_book_chunks(
            database_url,
            book_id=book_id,
            query_embedding=query_embedding,
            chapter_id=chapter_id,
            limit=6,
        )
        if chapter_id and len(hits) < 2:
            extra_hits = search_book_chunks(
                database_url,
                book_id=book_id,
                query_embedding=query_embedding,
                chapter_id=None,
                limit=6,
            )
            seen_ids = {str(h["chunk_id"]) for h in hits}
            for item in extra_hits:
                if str(item["chunk_id"]) not in seen_ids:
                    hits.append(item)
                    seen_ids.add(str(item["chunk_id"]))
                if len(hits) >= 6:
                    break

    if hits:
        context_text = _format_context_from_hits(hits)
        sources = _build_sources_from_hits(hits)
        retrieval_mode = "chunks"
    else:
        context_text, sources = _fallback_chapter_context(
            database_url, book_id, chapter_id
        )
        retrieval_mode = "chapter_text"

    if not context_text.strip():
        return TutorResponse(
            answer=(
                f"I don't have any readable content extracted from **{book_title}** yet. "
                "Please wait until the book finishes processing, then ask again."
            ),
            sources=[],
            retrieval_mode=retrieval_mode,
        )

    history_lines: list[str] = []
    for msg in history[-8:]:
        role_label = "Student" if msg.role == "user" else "Tutor"
        history_lines.append(f"{role_label}: {msg.content.strip()}")
    history_section = (
        "Previous conversation:\n" + "\n".join(history_lines) + "\n\n"
        if history_lines
        else ""
    )

    user_prompt = (
        f"Book: {book_title}\n\n"
        f"Book excerpts:\n{context_text}\n\n"
        f"{history_section}"
        f"Student question: {clean_question}"
    )

    response = openai_client.responses.create(
        model=settings.openai_chat_model,
        instructions=_TUTOR_SYSTEM_PROMPT,
        input=user_prompt,
    )
    answer_text = (response.output_text or "").strip()
    if not answer_text:
        answer_text = (
            "I couldn't generate an answer from the book excerpts right now. "
            "Please try rephrasing your question."
        )

    return TutorResponse(
        answer=answer_text,
        sources=sources,
        retrieval_mode=retrieval_mode,
    )
