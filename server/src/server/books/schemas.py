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
