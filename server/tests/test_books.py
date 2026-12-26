import tempfile
import unittest
from io import BytesIO
from pathlib import Path

from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import (
    DecodedStreamObject,
    DictionaryObject,
    NameObject,
)

from server.books.formatter import (
    assess_section_quality,
    format_section_with_openai,
    validate_formatted_markdown,
)
from server.config import Settings, get_settings
from server.db import dispose_engine, ensure_admin_user, init_db
from server.main import create_app
from server.security import hash_password


def _make_pdf_with_text(
    pages_text: list[str], bookmarks: list[tuple[str, int]] | None = None
) -> bytes:
    """Create a real valid PDF containing selectable text and optional bookmarks."""
    writer = PdfWriter()
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    font_ref = writer._add_object(font)

    for text in pages_text:
        page = writer.add_blank_page(width=612, height=792)
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        lines = escaped.split("\n")
        commands = ["BT", "/F1 12 Tf", "50 740 Td", "14 TL"]
        for idx, line in enumerate(lines):
            if idx == 0:
                commands.append(f"({line}) Tj")
            else:
                commands.append(f"T* ({line}) Tj")
        commands.append("ET")
        stream = DecodedStreamObject()
        stream.set_data("\n".join(commands).encode("latin-1", errors="replace"))
        page[NameObject("/Contents")] = writer._add_object(stream)
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})}
        )

    if bookmarks:
        for title, page_index in bookmarks:
            writer.add_outline_item(title=title, page_number=page_index)

    buffer = BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


class BooksApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test.db"
        self.db_url = f"sqlite:///{self.db_path.as_posix()}"
        self.upload_dir = Path(self._tmpdir.name) / "uploads"
        self.books_data_dir = Path(self._tmpdir.name) / "books"
        self.settings = Settings(
            _env_file=None,
            app_env="test",
            database_url=self.db_url,
            data_dir=self._tmpdir.name,
            upload_dir=str(self.upload_dir),
            books_data_dir=str(self.books_data_dir),
            pdf_parser="pypdf",
            openai_formatting_mode="off",
            enable_concept_extraction=True,
            enable_embeddings=True,
            openai_api_key="",
            jwt_secret_key="test-secret-key-at-least-32-bytes-long",
            cookie_secure=False,
        )
        init_db(self.db_url)
        self.app = create_app()
        self.app.dependency_overrides[get_settings] = lambda: self.settings
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.client.close()
        dispose_engine(self.db_url)
        self._tmpdir.cleanup()

    def _create_client(self, email: str, *, is_admin: bool = False) -> TestClient:
        client = TestClient(self.app)
        if is_admin:
            ensure_admin_user(
                self.db_url,
                name="Admin",
                email=email,
                study_track="cs",
                password_hash=hash_password("supersecret123"),
            )
            res = client.post(
                "/api/auth/login",
                json={"email": email, "password": "supersecret123"},
            )
            self.assertEqual(res.status_code, 200, res.text)
            return client

        res = client.post(
            "/api/auth/register",
            json={
                "name": "Learner",
                "email": email,
                "study_track": "cs",
                "password": "supersecret123",
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        return client

    def test_admin_uploads_and_ingests_pdf_book_with_chapters_and_concepts(
        self,
    ) -> None:
        admin = self._create_client("admin@example.edu", is_admin=True)
        learner = self._create_client("learner@example.edu")
        self.addCleanup(admin.close)
        self.addCleanup(learner.close)

        pdf_bytes = _make_pdf_with_text(
            [
                (
                    "Chapter 1: Foundations of Organic Chemistry\n"
                    "Carbon atoms form four covalent bonds allowing stable chains and rings. "
                    "Hybridization explains molecular geometry across alkanes, alkenes, and alkynes."
                ),
                (
                    "Chapter 2: Reaction Mechanisms\n"
                    "Nucleophiles donate an electron pair to electrophiles during substitution reactions. "
                    "SN2 reactions proceed in a single concerted step with inversion of configuration."
                ),
            ],
            bookmarks=[
                ("Foundations of Organic Chemistry", 0),
                ("Reaction Mechanisms", 1),
            ],
        )

        # Learner cannot upload a book
        forbidden = learner.post(
            "/api/books",
            files={"file": ("orgo.pdf", pdf_bytes, "application/pdf")},
            data={"title": "Organic Chemistry"},
        )
        self.assertEqual(forbidden.status_code, 403)

        # Admin uploads PDF book; TestClient runs BackgroundTasks before returning
        upload = admin.post(
            "/api/books",
            files={"file": ("orgo.pdf", pdf_bytes, "application/pdf")},
            data={
                "title": "Organic Chemistry",
                "author": "Dr. Ada",
                "subject": "Chemistry",
            },
        )
        self.assertEqual(upload.status_code, 201, upload.text)
        book_id = upload.json()["id"]

        # Learner can list and read the processed book and its event timeline
        books_list = learner.get("/api/books")
        self.assertEqual(books_list.status_code, 200)
        self.assertEqual(len(books_list.json()), 1)

        detail = learner.get(f"/api/books/{book_id}")
        self.assertEqual(detail.status_code, 200, detail.text)
        body = detail.json()
        self.assertEqual(body["status"], "ready", body)
        self.assertEqual(body["progress_percent"], 100)
        self.assertEqual(body["page_count"], 2)
        self.assertEqual(body["chapter_count"], 2)
        self.assertGreaterEqual(body["concept_count"], 2)
        self.assertGreaterEqual(body["chunk_count"], 2)

        stages = [ev["stage"] for ev in body["events"]]
        self.assertIn("extracting", stages)
        self.assertIn("chaptering", stages)
        self.assertIn("formatting", stages)
        self.assertIn("analyzing", stages)
        self.assertIn("chunking", stages)
        self.assertNotIn("embedding", stages)
        self.assertIn("saving", stages)
        self.assertEqual(stages[-1], "ready")

        # Separate immutable artifacts persisted
        artifacts = learner.get(f"/api/books/{book_id}/artifacts")
        self.assertEqual(artifacts.status_code, 200)
        artifact_types = {a["artifact_type"] for a in artifacts.json()}
        self.assertEqual(artifact_types, {"raw_text", "parser_json", "parser_markdown"})
        raw_art = learner.get(f"/api/books/{book_id}/artifacts/raw_text")
        self.assertEqual(raw_art.status_code, 200)
        self.assertIn("Carbon atoms form four covalent bonds", raw_art.text)

        # Learner cannot trigger formatting pass
        self.assertEqual(learner.post(f"/api/books/{book_id}/format").status_code, 403)

        chapter_id = body["chapters"][0]["id"]
        chapter = learner.get(f"/api/books/{book_id}/chapters/{chapter_id}")
        self.assertEqual(chapter.status_code, 200)
        self.assertEqual(chapter.json()["title"], "Foundations of Organic Chemistry")
        self.assertIn(
            "Carbon atoms form four covalent bonds", chapter.json()["content"]
        )
        self.assertGreaterEqual(len(chapter.json()["concepts"]), 1)

        # Learner cannot reprocess or delete
        self.assertEqual(
            learner.post(f"/api/books/{book_id}/reprocess").status_code, 403
        )
        self.assertEqual(learner.delete(f"/api/books/{book_id}").status_code, 403)

        # Search requires OPENAI_API_KEY
        search = learner.get(f"/api/books/{book_id}/search?q=carbon")
        self.assertEqual(search.status_code, 503)

        # AI tutor requires OPENAI_API_KEY
        tutor_no_key = learner.post(
            f"/api/books/{book_id}/tutor",
            json={"question": "Teach me chapter 1"},
        )
        self.assertEqual(tutor_no_key.status_code, 503)

        # AI tutor returns 404 for unknown book
        tutor_missing = learner.post(
            "/api/books/does-not-exist/tutor",
            json={"question": "Teach me chapter 1"},
        )
        self.assertEqual(tutor_missing.status_code, 404)

        # Admin can reprocess and delete
        reprocess = admin.post(f"/api/books/{book_id}/reprocess")
        self.assertEqual(reprocess.status_code, 202)
        self.assertEqual(admin.get(f"/api/books/{book_id}").json()["status"], "ready")

        self.assertEqual(admin.delete(f"/api/books/{book_id}").status_code, 204)
        self.assertEqual(admin.get(f"/api/books/{book_id}").status_code, 404)
        remaining_files = [p for p in self.upload_dir.rglob("*") if p.is_file()]
        self.assertEqual(remaining_files, [])

    def test_pymupdf4llm_fast_parser_extracts_markdown_and_outline(self) -> None:
        from server.books.parsers.pymupdf4llm_parser import (
            PyMuPdf4LlmOptions,
            PyMuPdf4LlmParser,
        )

        pdf_bytes = _make_pdf_with_text(
            [
                "Chapter 1: Kinematics\nVelocity is the rate of change of displacement.",
                "Chapter 2: Dynamics\nForce equals mass times acceleration.",
            ],
            bookmarks=[("Kinematics", 0), ("Dynamics", 1)],
        )
        pdf_path = Path(self._tmpdir.name) / "physics.pdf"
        pdf_path.write_bytes(pdf_bytes)
        assets_dir = Path(self._tmpdir.name) / "physics_assets"

        parser = PyMuPdf4LlmParser(
            PyMuPdf4LlmOptions(use_layout=False, use_ocr=False, write_images=False)
        )
        parsed = parser.parse(pdf_path, assets_dir=assets_dir)

        self.assertEqual(parsed.parser_name, "pymupdf4llm")
        self.assertEqual(parsed.page_count, 2)
        self.assertEqual(len(parsed.outline), 2)
        self.assertEqual(parsed.outline[0].title, "Kinematics")
        self.assertIn("Velocity is the rate of change", parsed.markdown)
        self.assertIn("Force equals mass times acceleration", parsed.raw_text)

    def test_non_pdf_upload_is_rejected(self) -> None:
        admin = self._create_client("admin2@example.edu", is_admin=True)
        self.addCleanup(admin.close)

        res = admin.post(
            "/api/books",
            files={"file": ("notes.txt", b"plain text", "text/plain")},
        )
        self.assertEqual(res.status_code, 415)

    def test_quality_gate_and_faithfulness_validator(self) -> None:
        # Clean markdown skips OpenAI API calls in auto mode
        clean_md = (
            "<!-- page: 1 -->\n"
            "# Chapter 1\n\n"
            "## Motion\n\n"
            "An object moves with constant velocity of 5 m/s."
        )
        signal = assess_section_quality(clean_md)
        self.assertFalse(signal.needs_formatting)

        skipped = format_section_with_openai(
            clean_md,
            openai_client=None,
            model="gpt-4o-mini",
            mode="auto",
        )
        self.assertEqual(skipped.status, "skipped")

        # Broken table & formula placeholder trigger visual context
        broken_md = (
            "<!-- page: 2 -->\n"
            "<!-- formula-not-decoded -->\n"
            "| A | B |\n"
            "| 1 | 2 | 3 |\n"
            "Reprint 2025-26\n"
        )
        broken_signal = assess_section_quality(broken_md)
        self.assertTrue(broken_signal.needs_formatting)
        self.assertTrue(broken_signal.needs_visual_context)

        # Validator rejects truncated output or dropped page marker
        ok_trunc, issues_trunc = validate_formatted_markdown(clean_md, "Short text")
        self.assertFalse(ok_trunc)
        self.assertTrue(issues_trunc)

        ok_valid, issues_valid = validate_formatted_markdown(
            clean_md,
            "<!-- page: 1 -->\n# Chapter 1\n\n## Motion\n\nAn object moves with constant velocity of 5 m/s.",
        )
        self.assertTrue(ok_valid, issues_valid)


if __name__ == "__main__":
    unittest.main()
