from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient

from server.config import Settings, get_settings
from server.db import init_db
from server.main import create_app


class AuthApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test.db"
        self.settings = Settings(
            app_env="test",
            database_path=str(self.db_path),
            jwt_secret_key="test-secret-key-at-least-32-bytes-long",
            cookie_secure=False,
        )
        init_db(self.db_path)
        self.app = create_app()
        self.app.dependency_overrides[get_settings] = lambda: self.settings
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.client.close()
        self._tmpdir.cleanup()

    def _register(
        self,
        *,
        name: str = "Ada Lovelace",
        email: str = "Ada@Example.EDU",
        study_track: str = "cs",
        password: str = "supersecret123",
    ):
        return self.client.post(
            "/api/auth/register",
            json={
                "name": name,
                "email": email,
                "study_track": study_track,
                "password": password,
            },
        )

    def test_register_me_update_refresh_logout_flow(self) -> None:
        # 1. Register creates user and sets HttpOnly cookies
        res = self._register()
        self.assertEqual(res.status_code, 201, res.text)
        body = res.json()
        self.assertEqual(body["user"]["name"], "Ada Lovelace")
        self.assertEqual(body["user"]["email"], "ada@example.edu")
        self.assertEqual(body["user"]["study_track"], "cs")
        self.assertIn("access_token", body)
        self.assertEqual(body["token_type"], "bearer")
        set_cookie_headers = res.headers.get_list("set-cookie")
        self.assertTrue(any("access_token=" in h and "HttpOnly" in h for h in set_cookie_headers))
        self.assertTrue(any("refresh_token=" in h and "HttpOnly" in h for h in set_cookie_headers))

        # 2. Duplicate registration (case-insensitive) returns 409
        dup = self._register(email="ada@example.edu")
        self.assertEqual(dup.status_code, 409)

        # 3. /me works via cookie
        me_cookie = self.client.get("/api/auth/me")
        self.assertEqual(me_cookie.status_code, 200)
        self.assertEqual(me_cookie.json()["email"], "ada@example.edu")

        # 4. /me works via Authorization Bearer header (separate clean client)
        with TestClient(self.app) as bearer_client:
            me_bearer = bearer_client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {body['access_token']}"},
            )
            self.assertEqual(me_bearer.status_code, 200)
            self.assertEqual(me_bearer.json()["id"], body["user"]["id"])

        # 5. PATCH /me updates profile
        patched = self.client.patch(
            "/api/auth/me",
            json={"name": "Augusta Ada", "study_track": "engineering"},
        )
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()["name"], "Augusta Ada")
        self.assertEqual(patched.json()["study_track"], "engineering")

        # 6. Refresh rotates refresh token; reusing old refresh token fails
        old_refresh = self.client.cookies.get("refresh_token")
        self.assertIsNotNone(old_refresh)
        refreshed = self.client.post("/api/auth/refresh")
        self.assertEqual(refreshed.status_code, 200, refreshed.text)
        self.assertNotEqual(refreshed.cookies.get("refresh_token"), old_refresh)

        with TestClient(self.app) as replay_client:
            replay = replay_client.post(
                "/api/auth/refresh",
                json={"refresh_token": old_refresh},
            )
            self.assertEqual(replay.status_code, 401)

        # 7. Logout revokes active refresh token and clears cookies
        logout = self.client.post("/api/auth/logout")
        self.assertEqual(logout.status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.client.post("/api/auth/refresh").status_code, 401)

    def test_login_and_invalid_credentials(self) -> None:
        self.assertEqual(self._register().status_code, 201)
        self.client.post("/api/auth/logout")

        # Unknown email
        bad_user = self.client.post(
            "/api/auth/login",
            json={"email": "nobody@example.edu", "password": "supersecret123"},
        )
        self.assertEqual(bad_user.status_code, 401)

        # Wrong password
        bad_pw = self.client.post(
            "/api/auth/login",
            json={"email": "ada@example.edu", "password": "wrongpassword"},
        )
        self.assertEqual(bad_pw.status_code, 401)

        # Valid login (mixed case email)
        ok = self.client.post(
            "/api/auth/login",
            json={"email": "  ADA@example.edu ", "password": "supersecret123"},
        )
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertEqual(ok.json()["user"]["email"], "ada@example.edu")
        self.assertEqual(self.client.get("/api/auth/me").status_code, 200)

    def test_me_requires_authentication_and_rejects_bad_token(self) -> None:
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        res = self.client.get(
            "/api/auth/me",
            headers={"Authorization": "Bearer not-a-valid-jwt"},
        )
        self.assertEqual(res.status_code, 401)

    def test_register_validation_errors(self) -> None:
        self.assertEqual(self._register(password="short").status_code, 422)
        self.assertEqual(self._register(name="   ").status_code, 422)
        self.assertEqual(self._register(email="not-an-email").status_code, 422)


if __name__ == "__main__":
    unittest.main()
