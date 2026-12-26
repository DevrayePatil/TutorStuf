import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pymupdf
from server.books.metadata import extract_pdf_metadata


class BookMetadataExtractionTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self._tmpdir.name)

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def test_uses_cover_heading_when_metadata_is_missing(self) -> None:
        pdf_path = self.tmp_path / "1706.03762v7.pdf"
        doc = pymupdf.open()
        page = doc.new_page()
        page.insert_text((72, 120), "Attention Is All You Need", fontsize=24)
        page.insert_text((72, 170), "Ashish Vaswani et al.", fontsize=12)
        doc.save(str(pdf_path))
        doc.close()

        extracted = extract_pdf_metadata(pdf_path, "1706.03762v7.pdf")
        self.assertEqual(extracted.title, "Attention Is All You Need")
        self.assertEqual(extracted.source, "cover_heading")

    def test_prefers_clean_pdf_metadata_title_and_author(self) -> None:
        pdf_path = self.tmp_path / "random_file.pdf"
        doc = pymupdf.open()
        doc.set_metadata({"title": "Ganita Prakash", "author": "NCERT"})
        doc.new_page().insert_text((72, 120), "Some text", fontsize=12)
        doc.save(str(pdf_path))
        doc.close()

        extracted = extract_pdf_metadata(pdf_path, "gegp1ps_merged.pdf")
        self.assertEqual(extracted.title, "Ganita Prakash")
        self.assertEqual(extracted.author, "NCERT")
        self.assertEqual(extracted.source, "pdf_metadata")

    def test_rejects_junk_metadata_and_falls_back_to_cover(self) -> None:
        pdf_path = self.tmp_path / "scan.pdf"
        doc = pymupdf.open()
        doc.set_metadata({"title": "Microsoft Word - Untitled"})
        doc.new_page().insert_text((72, 120), "Linear Algebra Done Right", fontsize=22)
        doc.save(str(pdf_path))
        doc.close()

        extracted = extract_pdf_metadata(pdf_path, "scan.pdf")
        self.assertEqual(extracted.title, "Linear Algebra Done Right")
        self.assertEqual(extracted.source, "cover_heading")

    def test_falls_back_to_filename_when_pdf_has_no_text(self) -> None:
        pdf_path = self.tmp_path / "organic_chem_notes.pdf"
        with (
            patch(
                "server.books.metadata._extract_embedded_metadata",
                return_value=(None, None),
            ),
            patch(
                "server.books.metadata._extract_largest_heading_from_first_pages",
                return_value=None,
            ),
        ):
            extracted = extract_pdf_metadata(pdf_path, "organic_chem_notes.pdf")
        self.assertEqual(extracted.title, "organic chem notes")
        self.assertEqual(extracted.source, "filename")
