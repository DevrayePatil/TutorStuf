from server.books.parsers.base import DocumentParser
from server.books.parsers.docling_parser import DoclingOptions, DoclingParser
from server.books.parsers.pymupdf4llm_parser import (
    PyMuPdf4LlmOptions,
    PyMuPdf4LlmParser,
)
from server.books.parsers.pypdf_parser import PyPdfParser
from server.config import Settings


def get_document_parser(settings: Settings) -> DocumentParser:
    parser_name = settings.pdf_parser.strip().lower()
    if parser_name == "pymupdf4llm":
        return PyMuPdf4LlmParser(
            PyMuPdf4LlmOptions(
                use_layout=settings.pymupdf4llm_use_layout,
                use_ocr=settings.pymupdf4llm_use_ocr,
                write_images=settings.pymupdf4llm_write_images,
                page_batch_size=settings.pymupdf4llm_page_batch_size,
            )
        )
    if parser_name == "docling":
        return DoclingParser(
            DoclingOptions(
                do_ocr=settings.docling_do_ocr,
                do_formula_enrichment=settings.docling_formula_enrichment,
                export_images=settings.docling_export_images,
                image_scale=settings.docling_image_scale,
                num_threads=settings.docling_num_threads,
                page_batch_size=settings.docling_page_batch_size,
            )
        )
    if parser_name == "pypdf":
        return PyPdfParser()
    raise ValueError(
        f"Unsupported PDF_PARSER '{settings.pdf_parser}'. "
        "Supported values: pymupdf4llm, docling, pypdf."
    )
