import tempfile
import unittest
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
from server.books.schemas import (
    GeneratedAssessmentQuestion,
    GeneratedChapterAssessment,
)
from server.config import Settings, get_settings
from server.db import create_file_record, dispose_engine, init_db, session_scope
from server.main import create_app
from server.models import Book, Chapter


class ChapterAssessmentApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test.db"
        self.db_url = f"sqlite:///{self.db_path.as_posix()}"
        self.settings = Settings(
            app_env="test",
            database_url=self.db_url,
            data_dir=self._tmpdir.name,
            upload_dir=str(Path(self._tmpdir.name) / "uploads"),
            openai_api_key="test-openai-key",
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

    def _register_user(self, email: str = "ada@example.edu") -> tuple[TestClient, str]:
        client = TestClient(self.app)
        res = client.post(
            "/api/auth/register",
            json={
                "name": "Ada Lovelace",
                "email": email,
                "study_track": "cs",
                "password": "supersecret123",
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        user_id = str(res.json()["user"]["id"])
        self.addCleanup(client.close)
        return client, user_id

    def _seed_book_and_chapter(self, user_id: str) -> tuple[str, str]:
        create_file_record(
            self.db_url,
            file_id="file-1",
            user_id=user_id,
            original_filename="math.pdf",
            stored_filename="math.pdf",
            content_type="application/pdf",
            size_bytes=1024,
        )
        now = datetime.now(UTC)
        with session_scope(self.db_url) as session:
            session.add(
                Book(
                    id="book-1",
                    file_id="file-1",
                    uploaded_by=user_id,
                    title="Ganita Prakash",
                    subject="Mathematics",
                    page_count=30,
                    status="ready",
                    progress_percent=100,
                    status_message="Ready",
                    chapter_count=1,
                    concept_count=0,
                    chunk_count=0,
                    created_at=now,
                    updated_at=now,
                )
            )
            session.add(
                Chapter(
                    id="ch-1",
                    book_id="book-1",
                    chapter_number=1,
                    title="Large Numbers Around Us",
                    summary="Place values and lakhs.",
                    content="<!-- page: 22 -->\nOne lakh equals 1,00,000.",
                    raw_content="One lakh equals 1,00,000.",
                    parser_markdown="<!-- page: 22 -->\nOne lakh equals 1,00,000.",
                    formatted_markdown="<!-- page: 22 -->\nOne lakh equals 1,00,000.",
                    formatting_status="ready",
                    formatting_notes=[],
                    start_page=20,
                    end_page=25,
                )
            )
        return "book-1", "ch-1"

    def test_requires_authentication(self) -> None:
        self.assertEqual(
            self.client.post(
                "/api/books/b1/chapters/c1/assessment",
                json={"question_count": 5},
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.get("/api/assessments/completed").status_code,
            401,
        )

    def test_returns_404_for_missing_book(self) -> None:
        user, _ = self._register_user()
        res = user.post(
            "/api/books/missing/chapters/c1/assessment",
            json={"question_count": 5},
        )
        self.assertEqual(res.status_code, 404)

    def test_persists_assessment_and_completed_attempts(self) -> None:
        user, user_id = self._register_user("ada@example.edu")
        other_user, _ = self._register_user("grace@example.edu")
        book_id, chapter_id = self._seed_book_and_chapter(user_id)

        # Initially no saved assessment.
        initial = user.get(f"/api/books/{book_id}/chapters/{chapter_id}/assessment")
        self.assertEqual(initial.status_code, 200)
        self.assertIsNone(initial.json())

        fake_parsed = GeneratedChapterAssessment(
            questions=[
                GeneratedAssessmentQuestion(
                    question="How many zeros are in one lakh?",
                    options=["4", "5", "6", "7"],
                    correct_index=1,
                    explanation="One lakh is written as 1,00,000, which has 5 zeros.",
                    difficulty="intro",
                    page_ref=22,
                ),
                GeneratedAssessmentQuestion(
                    question="Which place value comes just after ten thousands?",
                    options=["Hundreds", "Ones", "One lakh", "Crore"],
                    correct_index=2,
                    explanation="In the Indian system, one lakh follows ten thousands.",
                    difficulty="intermediate",
                    page_ref=22,
                ),
                GeneratedAssessmentQuestion(
                    question="What is 100 thousands called?",
                    options=["Ten thousand", "One lakh", "Ten lakh", "One crore"],
                    correct_index=1,
                    explanation="100 × 1,000 = 1,00,000 (one lakh).",
                    difficulty="intro",
                    page_ref=22,
                ),
            ]
        )
        fake_openai = SimpleNamespace(
            responses=SimpleNamespace(
                parse=lambda **_kwargs: SimpleNamespace(output_parsed=fake_parsed)
            )
        )

        with patch("server.books.router.OpenAI", return_value=fake_openai):
            gen_res = user.post(
                f"/api/books/{book_id}/chapters/{chapter_id}/assessment",
                json={"question_count": 3},
            )

        self.assertEqual(gen_res.status_code, 200, gen_res.text)
        saved = gen_res.json()
        assessment_id = saved["id"]
        self.assertTrue(assessment_id)
        self.assertEqual(len(saved["questions"]), 3)
        self.assertIsNone(saved["latest_attempt"])

        # Submit 2 correct answers out of 3.
        q0, q1, q2 = saved["questions"]
        submit_res = user.post(
            f"/api/books/{book_id}/chapters/{chapter_id}/assessment/{assessment_id}/attempts",
            json={"answers": {q0["id"]: 1, q1["id"]: 0, q2["id"]: 1}},
        )
        self.assertEqual(submit_res.status_code, 201, submit_res.text)
        attempt = submit_res.json()
        self.assertEqual(attempt["score"], 2)
        self.assertEqual(attempt["total_questions"], 3)
        self.assertEqual(attempt["score_percent"], 67)

        # Latest saved chapter assessment includes the user's attempt.
        reloaded = user.get(f"/api/books/{book_id}/chapters/{chapter_id}/assessment")
        self.assertEqual(reloaded.status_code, 200)
        self.assertEqual(reloaded.json()["id"], assessment_id)
        self.assertEqual(reloaded.json()["latest_attempt"]["score"], 2)

        # Appears in the user's completed assessments list, not another user's.
        completed = user.get("/api/assessments/completed")
        self.assertEqual(completed.status_code, 200)
        items = completed.json()
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["book_title"], "Ganita Prakash")
        self.assertEqual(items[0]["chapter_title"], "Large Numbers Around Us")
        self.assertEqual(items[0]["score_percent"], 67)

        other_completed = other_user.get("/api/assessments/completed")
        self.assertEqual(other_completed.status_code, 200)
        self.assertEqual(other_completed.json(), [])

        # Detail endpoint returns full questions + latest attempt for review.
        detail = user.get(f"/api/assessments/{assessment_id}")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["latest_attempt"]["score"], 2)

    def test_returns_503_without_openai_key(self) -> None:
        self.settings = self.settings.model_copy(update={"openai_api_key": ""})
        self.app.dependency_overrides[get_settings] = lambda: self.settings
        user, user_id = self._register_user()
        book_id, chapter_id = self._seed_book_and_chapter(user_id)
        res = user.post(
            f"/api/books/{book_id}/chapters/{chapter_id}/assessment",
            json={"question_count": 5},
        )
        self.assertEqual(res.status_code, 503)
