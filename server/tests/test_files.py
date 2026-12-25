import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from server.config import Settings, get_settings
from server.db import dispose_engine, ensure_admin_user, init_db
from server.main import create_app
from server.security import hash_password


class FilesApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test.db"
        self.db_url = f"sqlite:///{self.db_path.as_posix()}"
        self.upload_dir = Path(self._tmpdir.name) / "uploads"
        self.settings = Settings(
            app_env="test",
            database_url=self.db_url,
            data_dir=self._tmpdir.name,
            upload_dir=str(self.upload_dir),
            max_upload_size_bytes=1024,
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

    def _register_client(
        self,
        email: str,
        name: str = "Ada Lovelace",
        *,
        is_admin: bool = False,
    ) -> TestClient:
        client = TestClient(self.app)
        if is_admin:
            ensure_admin_user(
                self.db_url,
                name=name,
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
                "name": name,
                "email": email,
                "study_track": "cs",
                "password": "supersecret123",
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        return client

    def test_all_endpoints_require_authentication(self) -> None:
        pdf_bytes = b"%PDF-1.4\nhello"
        self.assertEqual(
            self.client.post(
                "/api/files",
                files={"file": ("notes.pdf", pdf_bytes, "application/pdf")},
            ).status_code,
            401,
        )
        self.assertEqual(self.client.get("/api/files").status_code, 401)
        self.assertEqual(self.client.get("/api/files/missing").status_code, 401)
        self.assertEqual(self.client.get("/api/files/missing/content").status_code, 401)
        self.assertEqual(self.client.delete("/api/files/missing").status_code, 401)

    def test_upload_list_get_download_and_delete_flow(self) -> None:
        user = self._register_client("ada@example.edu", is_admin=True)
        self.addCleanup(user.close)

        pdf_bytes = b"%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF"
        upload_pdf = user.post(
            "/api/files",
            files={"file": ("lecture-1.pdf", pdf_bytes, "application/pdf")},
        )
        self.assertEqual(upload_pdf.status_code, 201, upload_pdf.text)
        pdf_meta = upload_pdf.json()
        self.assertEqual(pdf_meta["original_filename"], "lecture-1.pdf")
        self.assertEqual(pdf_meta["content_type"], "application/pdf")
        self.assertEqual(pdf_meta["size_bytes"], len(pdf_bytes))
        self.assertNotIn("stored_filename", pdf_meta)

        md_bytes = b"# Notes\nKey formulas.\n"
        upload_md = user.post(
            "/api/files",
            files={"file": ("summary.md", md_bytes, "text/plain")},
        )
        self.assertEqual(upload_md.status_code, 201, upload_md.text)
        md_meta = upload_md.json()
        self.assertEqual(md_meta["content_type"], "text/markdown")

        # List returns newest first
        listed = user.get("/api/files")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(
            [item["id"] for item in listed.json()], [md_meta["id"], pdf_meta["id"]]
        )

        # Metadata endpoint
        meta = user.get(f"/api/files/{pdf_meta['id']}")
        self.assertEqual(meta.status_code, 200)
        self.assertEqual(meta.json(), pdf_meta)

        # Download defaults to attachment with nosniff
        downloaded = user.get(f"/api/files/{pdf_meta['id']}/content")
        self.assertEqual(downloaded.status_code, 200)
        self.assertEqual(downloaded.content, pdf_bytes)
        self.assertEqual(downloaded.headers["content-type"], "application/pdf")
        self.assertIn("attachment", downloaded.headers["content-disposition"])
        self.assertIn("lecture-1.pdf", downloaded.headers["content-disposition"])
        self.assertEqual(downloaded.headers["x-content-type-options"], "nosniff")

        # Inline query param sets inline disposition
        inline_res = user.get(f"/api/files/{pdf_meta['id']}/content?inline=true")
        self.assertEqual(inline_res.status_code, 200)
        self.assertIn("inline", inline_res.headers["content-disposition"])

        # Delete removes DB row and file on disk
        deleted = user.delete(f"/api/files/{pdf_meta['id']}")
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(user.get(f"/api/files/{pdf_meta['id']}").status_code, 404)
        self.assertEqual(
            user.get(f"/api/files/{pdf_meta['id']}/content").status_code, 404
        )
        remaining_files = [p for p in self.upload_dir.rglob("*") if p.is_file()]
        self.assertEqual(len(remaining_files), 1)
        self.assertTrue(remaining_files[0].name.endswith(".md"))

    def test_allowed_study_document_and_image_types(self) -> None:
        user = self._register_client("types@example.edu", is_admin=True)
        self.addCleanup(user.close)

        samples = [
            ("doc.pdf", b"%PDF-1.7\ncontent", "application/pdf", "application/pdf"),
            ("notes.txt", b"plain text notes", "text/plain", "text/plain"),
            ("guide.md", b"# Heading", "text/markdown", "text/markdown"),
            (
                "paper.docx",
                b"PK\x03\x04\x14\x00\x00\x00\x08\x00dummy-docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ),
            (
                "diagram.png",
                b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR",
                "image/png",
                "image/png",
            ),
            ("photo.jpg", b"\xff\xd8\xff\xe0\x00\x10JFIF", "image/jpeg", "image/jpeg"),
            ("scan.jpeg", b"\xff\xd8\xff\xe1\x00\x10Exif", "image/jpeg", "image/jpeg"),
            ("chart.webp", b"RIFF\x24\x00\x00\x00WEBPVP8 ", "image/webp", "image/webp"),
        ]
        for filename, data, upload_mime, expected_mime in samples:
            with self.subTest(filename=filename):
                res = user.post(
                    "/api/files",
                    files={"file": (filename, data, upload_mime)},
                )
                self.assertEqual(res.status_code, 201, res.text)
                self.assertEqual(res.json()["content_type"], expected_mime)

    def test_only_admin_can_upload_and_delete_books(self) -> None:
        admin = self._register_client("admin@example.edu", "Admin", is_admin=True)
        learner = self._register_client("learner@example.edu", "Learner")
        self.addCleanup(admin.close)
        self.addCleanup(learner.close)

        # Learner cannot upload books
        blocked_upload = learner.post(
            "/api/files",
            files={"file": ("notes.pdf", b"%PDF-1.4\nblocked", "application/pdf")},
        )
        self.assertEqual(blocked_upload.status_code, 403)

        # Admin uploads a book
        uploaded = admin.post(
            "/api/files",
            files={"file": ("textbook.pdf", b"%PDF-1.4\nchapter 1", "application/pdf")},
        )
        self.assertEqual(uploaded.status_code, 201, uploaded.text)
        file_id = uploaded.json()["id"]

        # Learner can list, view metadata, and download the book
        self.assertEqual(
            [item["id"] for item in learner.get("/api/files").json()], [file_id]
        )
        self.assertEqual(learner.get(f"/api/files/{file_id}").status_code, 200)
        dl = learner.get(f"/api/files/{file_id}/content")
        self.assertEqual(dl.status_code, 200)
        self.assertEqual(dl.content, b"%PDF-1.4\nchapter 1")

        # Learner cannot delete the book
        self.assertEqual(learner.delete(f"/api/files/{file_id}").status_code, 403)

        # Admin can delete the book
        self.assertEqual(admin.delete(f"/api/files/{file_id}").status_code, 204)
        self.assertEqual(learner.get("/api/files").json(), [])

    def test_validation_and_size_limit_cleanup(self) -> None:
        user = self._register_client("validate@example.edu", is_admin=True)
        self.addCleanup(user.close)

        # Disallowed extension
        bad_ext = user.post(
            "/api/files",
            files={"file": ("malware.exe", b"MZ\x90\x00", "application/octet-stream")},
        )
        self.assertEqual(bad_ext.status_code, 415)

        # Mismatched MIME type
        bad_mime = user.post(
            "/api/files",
            files={"file": ("notes.pdf", b"%PDF-1.4\nhello", "image/png")},
        )
        self.assertEqual(bad_mime.status_code, 415)

        # Spoofed signature
        spoofed = user.post(
            "/api/files",
            files={
                "file": ("fake.pdf", b"not really a pdf document", "application/pdf")
            },
        )
        self.assertEqual(spoofed.status_code, 415)

        # Empty file
        empty = user.post(
            "/api/files",
            files={"file": ("empty.txt", b"", "text/plain")},
        )
        self.assertEqual(empty.status_code, 400)

        # Exceeds max_upload_size_bytes (1024 in test settings)
        oversized = user.post(
            "/api/files",
            files={"file": ("big.txt", b"a" * 1025, "text/plain")},
        )
        self.assertEqual(oversized.status_code, 413)

        # No leftover files written to disk
        leftover = (
            [p for p in self.upload_dir.rglob("*") if p.is_file()]
            if self.upload_dir.exists()
            else []
        )
        self.assertEqual(leftover, [])
        self.assertEqual(user.get("/api/files").json(), [])

    def test_filename_path_traversal_is_sanitized(self) -> None:
        user = self._register_client("safe@example.edu", is_admin=True)
        self.addCleanup(user.close)

        res = user.post(
            "/api/files",
            files={"file": ("../../etc/passwd.txt", b"harmless", "text/plain")},
        )
        self.assertEqual(res.status_code, 201, res.text)
        self.assertEqual(res.json()["original_filename"], "passwd.txt")

        stored_files = [p for p in self.upload_dir.rglob("*") if p.is_file()]
        self.assertEqual(len(stored_files), 1)
        self.assertTrue(
            stored_files[0].resolve().is_relative_to(self.upload_dir.resolve())
        )

        # Windows path separator sanitization
        win_res = user.post(
            "/api/files",
            files={
                "file": ("C:\\Users\\Ada\\notes.txt", b"windows path", "text/plain")
            },
        )
        self.assertEqual(win_res.status_code, 201, win_res.text)
        self.assertEqual(win_res.json()["original_filename"], "notes.txt")

    def test_missing_file_on_disk_returns_404(self) -> None:
        user = self._register_client("missing@example.edu", is_admin=True)
        self.addCleanup(user.close)

        res = user.post(
            "/api/files",
            files={"file": ("gone.txt", b"temporary", "text/plain")},
        )
        self.assertEqual(res.status_code, 201)
        file_id = res.json()["id"]

        for path in self.upload_dir.rglob("*.txt"):
            path.unlink()

        self.assertEqual(user.get(f"/api/files/{file_id}").status_code, 200)
        self.assertEqual(user.get(f"/api/files/{file_id}/content").status_code, 404)


if __name__ == "__main__":
    unittest.main()
