import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from server.books.artifacts import resolve_stored_book_path, save_raw_text_artifact
from server.config import Settings, get_settings
from server.db import dispose_engine, init_db
from server.main import create_app


class ArtifactPathHandlingTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test.db"
        self.db_url = f"sqlite:///{self.db_path.as_posix()}"
        self.books_dir = Path(self._tmpdir.name) / "books"
        self.settings = Settings(
            app_env="test",
            database_url=self.db_url,
            data_dir=self._tmpdir.name,
            upload_dir=str(Path(self._tmpdir.name) / "uploads"),
            books_data_dir=str(self.books_dir),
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

    def _register_user(self) -> TestClient:
        client = TestClient(self.app)
        res = client.post(
            "/api/auth/register",
            json={
                "name": "Ada",
                "email": "ada@example.edu",
                "study_track": "cs",
                "password": "supersecret123",
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        self.addCleanup(client.close)
        return client

    def test_save_raw_text_uses_relative_path(self) -> None:
        book_dir = self.books_dir / "book-1"
        saved = save_raw_text_artifact(book_dir, "hello world")
        self.assertFalse(saved.storage_path.is_absolute())
        self.assertEqual(saved.storage_path.as_posix(), "raw/extracted.txt")

    def test_resolves_legacy_cross_machine_absolute_path(self) -> None:
        book_id = "f3cba186-5275-47c7-b644-b67b835c8b3b"
        book_dir = self.books_dir / book_id
        legacy = (
            f"C:\\GiftAbled\\Projects\\TeachStuf\\server\\data\\books\\"
            f"{book_id}\\raw\\extracted.txt"
        )
        resolved = resolve_stored_book_path(book_dir, book_id, legacy)
        self.assertEqual(resolved, (book_dir / "raw" / "extracted.txt").resolve())

    def test_rejects_traversal_and_unrelated_paths(self) -> None:
        book_dir = self.books_dir / "book-1"
        with self.assertRaises(ValueError):
            resolve_stored_book_path(book_dir, "book-1", "../../etc/passwd")
        with self.assertRaises(ValueError):
            resolve_stored_book_path(book_dir, "book-1", "C:\\other\\place\\file.txt")

    def test_download_endpoint_returns_404_or_400_instead_of_500(self) -> None:
        user = self._register_user()
        book_id = "f3cba186-5275-47c7-b644-b67b835c8b3b"

        legacy_art = {
            "storage_path": (
                f"C:\\GiftAbled\\Projects\\TeachStuf\\server\\data\\books\\"
                f"{book_id}\\raw\\extracted.txt"
            ),
            "content_type": "text/plain; charset=utf-8",
        }
        with patch("server.books.router.get_book_artifact", return_value=legacy_art):
            res = user.get(f"/api/books/{book_id}/artifacts/raw_text")
        self.assertEqual(res.status_code, 404)

        bad_art = {
            "storage_path": "C:\\unrelated\\secret.txt",
            "content_type": "text/plain; charset=utf-8",
        }
        with patch("server.books.router.get_book_artifact", return_value=bad_art):
            res = user.get(f"/api/books/{book_id}/artifacts/raw_text")
        self.assertEqual(res.status_code, 400)
