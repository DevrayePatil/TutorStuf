import tempfile
import unittest
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from server.books.schemas import TutorResponse, TutorSource
from server.config import Settings, get_settings
from server.db import create_file_record, dispose_engine, init_db, session_scope
from server.main import create_app
from server.models import Book, Chapter


class TutorPersistenceApiTests(unittest.TestCase):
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

    def _register_user(self, email: str) -> tuple[TestClient, str]:
        client = TestClient(self.app)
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
        user_id = str(res.json()["user"]["id"])
        self.addCleanup(client.close)
        return client, user_id

    def _seed_book(self, user_id: str) -> tuple[str, str]:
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
                    page_count=10,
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
                    title="Large Numbers",
                    summary="",
                    content="One lakh is 1,00,000.",
                    raw_content="One lakh is 1,00,000.",
                    parser_markdown="One lakh is 1,00,000.",
                    formatted_markdown="One lakh is 1,00,000.",
                    formatting_status="ready",
                    formatting_notes=[],
                    start_page=1,
                    end_page=10,
                )
            )
        return "book-1", "ch-1"

    def test_requires_authentication(self) -> None:
        self.assertEqual(
            self.client.get("/api/books/book-1/tutor/messages").status_code, 401
        )
        self.assertEqual(
            self.client.delete("/api/books/book-1/tutor/messages").status_code, 401
        )

    def test_saves_loads_isolates_and_clears_tutor_messages(self) -> None:
        ada, ada_id = self._register_user("ada@example.edu")
        grace, _ = self._register_user("grace@example.edu")
        book_id, chapter_id = self._seed_book(ada_id)

        fake_reply = TutorResponse(
            answer="One lakh equals 100,000.",
            sources=[
                TutorSource(
                    chapter_id=chapter_id,
                    chapter_number=1,
                    chapter_title="Large Numbers",
                    page_number=2,
                    excerpt="One lakh is 1,00,000.",
                    similarity=None,
                )
            ],
            retrieval_mode="chapter_text",
        )
        with patch("server.books.router.answer_book_question", return_value=fake_reply):
            post_res = ada.post(
                f"/api/books/{book_id}/tutor",
                json={"question": "What is one lakh?", "chapter_id": chapter_id},
            )
        self.assertEqual(post_res.status_code, 200, post_res.text)

        # Persisted under chapter scope
        ch_msgs = ada.get(
            f"/api/books/{book_id}/tutor/messages?chapter_id={chapter_id}"
        )
        self.assertEqual(ch_msgs.status_code, 200)
        body = ch_msgs.json()
        self.assertEqual(len(body), 2)
        self.assertEqual(body[0]["role"], "user")
        self.assertEqual(body[0]["content"], "What is one lakh?")
        self.assertEqual(body[1]["role"], "assistant")
        self.assertEqual(body[1]["content"], "One lakh equals 100,000.")
        self.assertEqual(body[1]["sources"][0]["page_number"], 2)

        # Separate from whole-book scope and other users
        whole_msgs = ada.get(f"/api/books/{book_id}/tutor/messages")
        self.assertEqual(whole_msgs.json(), [])
        other_msgs = grace.get(
            f"/api/books/{book_id}/tutor/messages?chapter_id={chapter_id}"
        )
        self.assertEqual(other_msgs.json(), [])

        # Clear removes only the requested scope
        del_res = ada.delete(
            f"/api/books/{book_id}/tutor/messages?chapter_id={chapter_id}"
        )
        self.assertEqual(del_res.status_code, 204)
        self.assertEqual(
            ada.get(
                f"/api/books/{book_id}/tutor/messages?chapter_id={chapter_id}"
            ).json(),
            [],
        )
