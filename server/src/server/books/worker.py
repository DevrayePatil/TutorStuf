"""Isolated subprocess worker for heavy PDF ingestion and formatting jobs.

Running Docling / PyTorch in a separate process prevents GIL contention from
blocking FastAPI session checks (/api/auth/me, /api/health) and releases all
model memory back to the OS when the job finishes.
"""

import argparse

from server.books.formatter import FormattingMode
from server.books.pipeline import run_book_formatting_only, run_book_ingestion
from server.config import get_settings
from server.db import dispose_engines


def main() -> None:
    parser = argparse.ArgumentParser(description="TeachStuf book ingestion worker")
    parser.add_argument(
        "--mode",
        choices=("ingest", "format"),
        required=True,
        help="Job mode to execute",
    )
    parser.add_argument("--book-id", required=True, help="Target book UUID")
    parser.add_argument(
        "--format-mode",
        choices=("auto", "always"),
        default=None,
        help="Optional formatting mode override when --mode format",
    )
    args = parser.parse_args()

    settings = get_settings()
    try:
        if args.mode == "ingest":
            run_book_ingestion(args.book_id, settings)
        else:
            override: FormattingMode | None = (
                args.format_mode if args.format_mode in {"auto", "always"} else None
            )
            run_book_formatting_only(
                args.book_id,
                settings,
                mode_override=override,
            )
    finally:
        dispose_engines()


if __name__ == "__main__":
    main()
