from __future__ import annotations

import uuid

from openai import OpenAI

from server.books.schemas import (
    AssessmentQuestionPublic,
    ChapterAssessmentResponse,
    GeneratedChapterAssessment,
)
from server.config import Settings

_MAX_ASSESSMENT_INPUT_CHARS = 24000

_ASSESSMENT_INSTRUCTIONS = """\
You are TutorStuf, an expert educator creating a chapter assessment strictly grounded in the provided chapter text.

Rules:
1. Generate multiple-choice questions that test understanding, application, and recall of the material in this chapter ONLY.
2. Each question must have exactly 4 plausible, distinct options and exactly 1 unambiguously correct answer (`correct_index` 0-3).
3. Include a clear, concise explanation referencing the concept or reasoning from the chapter.
4. Set `page_ref` to the exact integer page number from `<!-- page: N -->` markers when known, otherwise null.
5. Mix difficulties (`intro`, `intermediate`, `advanced`) appropriately.
6. Do not invent facts outside the provided chapter text.
"""


def generate_chapter_assessment(
    *,
    book_id: str,
    book_title: str,
    chapter_id: str,
    chapter_number: int,
    chapter_title: str,
    start_page: int,
    end_page: int,
    chapter_text: str,
    question_count: int,
    openai_client: OpenAI,
    settings: Settings,
) -> ChapterAssessmentResponse:
    cleaned = chapter_text.strip()
    if not cleaned:
        raise ValueError("This chapter does not have readable text to assess yet.")

    prompt_text = cleaned[:_MAX_ASSESSMENT_INPUT_CHARS]
    response = openai_client.responses.parse(
        model=settings.openai_chat_model,
        instructions=_ASSESSMENT_INSTRUCTIONS,
        input=(
            f"Book: {book_title}\n"
            f"Chapter {chapter_number}: {chapter_title} (pp. {start_page}-{end_page})\n"
            f"Number of questions to generate: {question_count}\n\n"
            f"Chapter content:\n{prompt_text}"
        ),
        text_format=GeneratedChapterAssessment,
    )

    parsed = response.output_parsed
    if parsed is None or not parsed.questions:
        raise RuntimeError("The AI did not return any assessment questions.")

    questions: list[AssessmentQuestionPublic] = []
    for item in parsed.questions[:question_count]:
        options = [opt.strip() for opt in item.options if opt.strip()]
        if len(options) != 4:
            continue
        page_ref = (
            item.page_ref
            if item.page_ref is not None and start_page <= item.page_ref <= end_page
            else None
        )
        questions.append(
            AssessmentQuestionPublic(
                id=str(uuid.uuid4()),
                question=item.question.strip(),
                options=options,
                correct_index=item.correct_index,
                explanation=item.explanation.strip(),
                difficulty=item.difficulty,
                page_ref=page_ref,
            )
        )

    if not questions:
        raise RuntimeError("Generated assessment questions were invalid. Please retry.")

    return ChapterAssessmentResponse(
        book_id=book_id,
        chapter_id=chapter_id,
        chapter_number=chapter_number,
        chapter_title=chapter_title,
        questions=questions,
    )
