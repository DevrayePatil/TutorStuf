import tempfile
import unittest
from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient
from server.config import Settings, get_settings
from server.db import create_file_record, dispose_engine, init_db, session_scope
from server.main import create_app
from server.models import Book


class UserLibraryApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test.db"
        self.db_url = f"sqlite:///{self.db_path.as_posix()}"
        self.settings = Settings(
            app_env="test",
            database_url=self.db_url,
            data_dir=self._tmpdir.name,
            upload_dir=str(Path(self._tmpdir.name) / "uploads"),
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

    def _seed_book(self, user_id: str, book_id: str = "book-1") -> str:
        file_id = f"file-{book_id}"
        create_file_record(
            self.db_url,
            file_id=file_id,
            user_id=user_id,
            original_filename=f"{book_id}.pdf",
            stored_filename=f"{book_id}.pdf",
            content_type="application/pdf",
            size_bytes=1024,
        )
        now = datetime.now(UTC)
        with session_scope(self.db_url) as session:
            session.add(
                Book(
                    id=book_id,
                    file_id=file_id,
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
        return book_id

    def test_requires_authentication(self) -> None:
        self.assertEqual(self.client.get("/api/library").status_code, 401)
        self.assertEqual(self.client.post("/api/library/book-1").status_code, 401)
        self.assertEqual(self.client.delete("/api/library/book-1").status_code, 401)

    def test_add_list_remove_and_user_isolation(self) -> None:
        ada, ada_id = self._register_user("ada@example.edu")
        grace, _ = self._register_user("grace@example.edu")
        book_id = self._seed_book(ada_id)

        self.assertEqual(ada.get("/api/library").json()["book_ids"], [])
        self.assertEqual(ada.post("/api/library/missing").status_code, 404)

        added = ada.post(f"/api/library/{book_id}")
        self.assertEqual(added.status_code, 200, added.text)
        self.assertEqual(added.json()["book_ids"], [book_id])

        # Idempotent add
        added_again = ada.post(f"/api/library/{book_id}")
        self.assertEqual(added_again.status_code, 200)
        self.assertEqual(added_again.json()["book_ids"], [book_id])

        # Isolated per user
        self.assertEqual(grace.get("/api/library").json()["book_ids"], [])

        # Remove works cleanly
        removed = ada.delete(f"/api/library/{book_id}")
        self.assertEqual(removed.status_code, 200)
        self.assertEqual(removed.json()["book_ids"], [])
