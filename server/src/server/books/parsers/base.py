from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal, Protocol

AssetType = Literal["figure", "table_image", "page_render"]
ProgressCallback = Callable[[int, int, str], None]


@dataclass(frozen=True)
class OutlineEntry:
    title: str
    page_number: int


@dataclass(frozen=True)
class ParsedPage:
    page_number: int
    raw_text: str
    markdown: str


@dataclass(frozen=True)
class ParsedAsset:
    asset_id: str
    asset_type: AssetType
    page_number: int
    caption: str | None
    bbox: dict[str, float] | None
    file_path: Path
    mime_type: str = "image/png"


@dataclass(frozen=True)
class ParsedDocument:
    parser_name: str
    parser_version: str
    page_count: int
    pages: list[ParsedPage]
    outline: list[OutlineEntry]
    raw_text: str
    structured_json: dict[str, Any]
    markdown: str
    assets: list[ParsedAsset] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    duration_seconds: float = 0.0


class DocumentParser(Protocol):
    """Pluggable PDF parser contract (Docling, PyPDF, future Marker PDF)."""

    @property
    def name(self) -> str: ...

    def parse(
        self,
        pdf_path: Path,
        *,
        assets_dir: Path,
        page_range: tuple[int, int] | None = None,
        on_progress: ProgressCallback | None = None,
    ) -> ParsedDocument: ...
