from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

BookStatus = Literal[
    "pending",
    "extracting",
    "chaptering",
    "formatting",
    "analyzing",
    "chunking",
    "embedding",
    "saving",
    "ready",
    "failed",
]

ArtifactType = Literal["raw_text", "parser_json", "parser_markdown", "ai_markdown"]

ConceptDifficulty = Literal["intro", "intermediate", "advanced"]


class BookEventPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    sequence: int
    stage: str
    message: str
    progress_percent: int
    created_at: str


class ConceptPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    order_index: int
    title: str
    explanation: str
    key_points: list[str]
    examples: list[str]
    difficulty: str
    page_ref: int | None


class ChapterSummaryPublic(BaseModel):
    id: str
    chapter_number: int
    title: str
    summary: str
    start_page: int
    end_page: int
    concept_count: int


class BookArtifactPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    artifact_type: str
    parser_name: str
    model_name: str | None
    content_type: str
    size_bytes: int
    sha256: str
    status: str
    error_message: str | None
    metadata_json: dict[str, object]
    created_at: str


class BookAssetPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    asset_type: str
    page_number: int
    caption: str | None
    bbox: dict[str, object] | None
    mime_type: str
    size_bytes: int
    url: str
    created_at: str


class ChapterDetailPublic(ChapterSummaryPublic):
    book_id: str
    content: str = ""
    raw_content: str = ""
    parser_markdown: str = ""
    formatted_markdown: str | None = None
    formatting_status: str = "skipped"
    formatting_notes: list[dict[str, object]] = Field(default_factory=list)
    concepts: list[ConceptPublic]


class BookPublic(BaseModel):
    id: str
    file_id: str
    original_filename: str
    size_bytes: int
    title: str
    author: str | None
    subject: str | None
    page_count: int
    status: BookStatus
    progress_percent: int
    status_message: str
    sub_progress_label: str | None = None
    sub_progress_percent: int | None = None
    sub_progress_current: int | None = None
    sub_progress_total: int | None = None
    chapter_count: int
    concept_count: int
    chunk_count: int
    parser_name: str = "docling"
    formatting_enabled: bool = False
    formatting_tokens: int = 0
    formatting_cost_usd: float | None = None
    error_message: str | None
    created_at: str
    updated_at: str


class BookDetailPublic(BookPublic):
    chapters: list[ChapterSummaryPublic]
    events: list[BookEventPublic]


class BookChunkSearchResult(BaseModel):
    chunk_id: str
    chapter_id: str
    chapter_number: int
    chapter_title: str
    page_number: int
    content: str
    similarity: float


class TutorMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class TutorRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    chapter_id: str | None = None
    history: list[TutorMessage] = Field(default_factory=list, max_length=12)


class TutorSource(BaseModel):
    chapter_id: str
    chapter_number: int
    chapter_title: str
    page_number: int
    excerpt: str
    similarity: float | None = None


class TutorResponse(BaseModel):
    answer: str
    sources: list[TutorSource]
    retrieval_mode: Literal["chunks", "chapter_text"]


class TutorMessagePublic(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    content: str
    sources: list[TutorSource] = Field(default_factory=list)
    retrieval_mode: Literal["chunks", "chapter_text"] | None = None
    created_at: str


class ExtractedConcept(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    explanation: str = Field(min_length=1)
    key_points: list[str] = Field(default_factory=list)
    examples: list[str] = Field(default_factory=list)
    difficulty: ConceptDifficulty = "intermediate"
    page_ref: int | None = None


class ExtractedChapterAnalysis(BaseModel):
    summary: str = Field(default="")
    concepts: list[ExtractedConcept] = Field(default_factory=list)


class ChapterAssessmentRequest(BaseModel):
    question_count: int = Field(default=6, ge=3, le=15)


class GeneratedAssessmentQuestion(BaseModel):
    question: str = Field(min_length=1)
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str = Field(min_length=1)
    difficulty: ConceptDifficulty = "intermediate"
    page_ref: int | None = None


class GeneratedChapterAssessment(BaseModel):
    questions: list[GeneratedAssessmentQuestion] = Field(default_factory=list)


class AssessmentQuestionPublic(BaseModel):
    id: str
    question: str
    options: list[str]
    correct_index: int
    explanation: str
    difficulty: ConceptDifficulty
    page_ref: int | None = None


class ChapterAssessmentResponse(BaseModel):
    id: str = ""
    book_id: str
    chapter_id: str
    chapter_number: int
    chapter_title: str
    questions: list[AssessmentQuestionPublic]
    created_at: str = ""
    latest_attempt: "AssessmentAttemptPublic | None" = None


class AssessmentAttemptRequest(BaseModel):
    answers: dict[str, int] = Field(default_factory=dict)


class AssessmentAttemptPublic(BaseModel):
    id: str
    assessment_id: str
    score: int
    total_questions: int
    score_percent: int
    answers: dict[str, int]
    completed_at: str


class CompletedAssessmentItem(BaseModel):
    attempt_id: str
    assessment_id: str
    book_id: str
    book_title: str
    book_subject: str | None = None
    chapter_id: str
    chapter_number: int
    chapter_title: str
    score: int
    total_questions: int
    score_percent: int
    completed_at: str


class UserLibraryResponse(BaseModel):
    book_ids: list[str] = Field(default_factory=list)
