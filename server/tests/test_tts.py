import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient
from numpy.typing import NDArray
from server.config import Settings, get_settings
from server.db import dispose_engine, init_db
from server.main import create_app
from server.tts.service import (
    chunk_text_for_tts,
    clean_text_for_speech,
    describe_voice,
    reset_engine_cache,
)


class _FakeKokoro:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, float, str]] = []

    def get_voices(self) -> list[str]:
        return ["am_adam", "af_heart", "bf_emma", "jf_alpha"]

    def create(
        self,
        text: str,
        voice: str,
        speed: float = 1.0,
        lang: str = "en-us",
    ) -> tuple[NDArray[np.float32], int]:
        self.calls.append((text, voice, speed, lang))
        samples = np.full(2400, 0.05, dtype=np.float32)
        return samples, 24000


class TtsUnitTests(unittest.TestCase):
    def test_clean_text_strips_markdown_and_comments(self) -> None:
        raw = (
            "<!-- page: 12 -->\n"
            "# Aldol Addition\n\n"
            "See [Chapter 7](https://example.com) for **key** `NaOH` notes.\n\n"
            "```python\nprint('ignore me')\n```\n\n"
            "![Reaction diagram](fig1.png)\n"
            "| Step | Temp |\n"
            "| --- | --- |\n"
            "| 1 | 5 C |\n"
        )
        cleaned = clean_text_for_speech(raw)
        self.assertNotIn("page: 12", cleaned)
        self.assertNotIn("print('ignore me')", cleaned)
        self.assertNotIn("---", cleaned)
        self.assertNotIn("#", cleaned)
        self.assertNotIn("**", cleaned)
        self.assertIn("Aldol Addition", cleaned)
        self.assertIn("Chapter 7", cleaned)
        self.assertIn("key NaOH notes.", cleaned)
        self.assertIn("Reaction diagram.", cleaned)

    def test_chunk_text_respects_max_length(self) -> None:
        sentences = [
            f"Sentence number {i} explains organic chemistry." for i in range(40)
        ]
        text = " ".join(sentences)
        chunks = chunk_text_for_tts(text, max_chars=220)
        self.assertGreater(len(chunks), 1)
        for chunk in chunks:
            self.assertLessEqual(len(chunk), 220)

    def test_describe_voice_formats_english_labels(self) -> None:
        us = describe_voice("af_heart")
        uk = describe_voice("bm_george")
        self.assertEqual(us.label, "Heart (US Female)")
        self.assertEqual(us.language, "en-us")
        self.assertEqual(uk.label, "George (UK Male)")
        self.assertEqual(uk.language, "en-gb")


class TtsApiTests(unittest.TestCase):
    def setUp(self) -> None:
        reset_engine_cache()
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test.db"
        self.db_url = f"sqlite:///{self.db_path.as_posix()}"
        self.cache_dir = Path(self._tmpdir.name) / "tts_cache"
        self.model_path = Path(self._tmpdir.name) / "models" / "kokoro-v1.0.onnx"
        self.voices_path = Path(self._tmpdir.name) / "models" / "voices-v1.0.bin"
        self.settings = Settings(
            app_env="test",
            database_url=self.db_url,
            data_dir=self._tmpdir.name,
            upload_dir=str(Path(self._tmpdir.name) / "uploads"),
            tts_enabled=True,
            tts_model_path=str(self.model_path),
            tts_voices_path=str(self.voices_path),
            tts_cache_dir=str(self.cache_dir),
            tts_default_voice="af_heart",
            jwt_secret_key="test-secret-key-at-least-32-bytes-long",
            cookie_secure=False,
        )
        init_db(self.db_url)
        self.app = create_app()
        self.app.dependency_overrides[get_settings] = lambda: self.settings
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        reset_engine_cache()
        self.client.close()
        dispose_engine(self.db_url)
        self._tmpdir.cleanup()

    def _register_user(self) -> TestClient:
        client = TestClient(self.app)
        res = client.post(
            "/api/auth/register",
            json={
                "name": "Ada Lovelace",
                "email": "ada@example.edu",
                "study_track": "cs",
                "password": "supersecret123",
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        self.addCleanup(client.close)
        return client

    def test_endpoints_require_authentication(self) -> None:
        self.assertEqual(self.client.get("/api/tts/voices").status_code, 401)
        self.assertEqual(
            self.client.post("/api/tts/speech", json={"text": "Hello"}).status_code,
            401,
        )

    def test_voices_reports_not_ready_when_model_missing(self) -> None:
        user = self._register_user()
        res = user.get("/api/tts/voices")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["enabled"])
        self.assertFalse(body["ready"])
        self.assertEqual(body["voices"], [])
        self.assertIn("kokoro-v1.0.onnx", body["detail"])

    def test_speech_returns_503_when_model_missing(self) -> None:
        user = self._register_user()
        res = user.post("/api/tts/speech", json={"text": "Hello world"})
        self.assertEqual(res.status_code, 503)

    def test_speech_synthesizes_and_caches_wav(self) -> None:
        user = self._register_user()
        fake = _FakeKokoro()
        with patch("server.tts.service._get_engine", return_value=fake):
            voices_res = user.get("/api/tts/voices")
            self.assertEqual(voices_res.status_code, 200)
            voice_ids = [v["id"] for v in voices_res.json()["voices"]]
            self.assertEqual(voice_ids, ["af_heart", "am_adam", "bf_emma"])

            first = user.post(
                "/api/tts/speech",
                json={
                    "text": "<!-- page: 1 --> **Aldol** reactions form beta-hydroxy carbonyls.",
                    "voice": "bf_emma",
                    "speed": 1.1,
                },
            )
            self.assertEqual(first.status_code, 200, first.text)
            self.assertEqual(first.headers["content-type"], "audio/wav")
            self.assertEqual(first.headers["x-tts-cache"], "miss")
            self.assertEqual(first.headers["x-content-type-options"], "nosniff")
            self.assertTrue(first.content.startswith(b"RIFF"))
            self.assertEqual(len(fake.calls), 1)
            self.assertEqual(fake.calls[0][3], "en-gb")

            second = user.post(
                "/api/tts/speech",
                json={
                    "text": "Aldol reactions form beta-hydroxy carbonyls.",
                    "voice": "bf_emma",
                    "speed": 1.1,
                },
            )
            self.assertEqual(second.status_code, 200)
            self.assertEqual(second.headers["x-tts-cache"], "hit")
            self.assertEqual(len(fake.calls), 1)

    def test_speech_validation_errors(self) -> None:
        user = self._register_user()
        fake = _FakeKokoro()
        with patch("server.tts.service._get_engine", return_value=fake):
            empty_cleaned = user.post(
                "/api/tts/speech",
                json={"text": "<!-- page: 1 --> ```code```"},
            )
            self.assertEqual(empty_cleaned.status_code, 400)

            bad_voice = user.post(
                "/api/tts/speech",
                json={"text": "Hello", "voice": "nonexistent_voice"},
            )
            self.assertEqual(bad_voice.status_code, 400)

        bad_speed = user.post(
            "/api/tts/speech",
            json={"text": "Hello", "speed": 5.0},
        )
        self.assertEqual(bad_speed.status_code, 422)
