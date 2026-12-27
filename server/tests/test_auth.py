import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from server.config import Settings, get_settings
from server.db import dispose_engine, ensure_admin_user, init_db
from server.main import create_app
from server.security import hash_password


class AuthApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test.db"
        self.db_url = f"sqlite:///{self.db_path.as_posix()}"
        self.settings = Settings(
            _env_file=None,
            app_env="test",
            database_url=self.db_url,
            data_dir=self._tmpdir.name,
            admin_password="",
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
        self.assertEqual(body["user"]["role"], "user")
        self.assertIn("access_token", body)
        self.assertIn("refresh_token", body)
        self.assertTrue(body["refresh_token"])
        self.assertEqual(body["token_type"], "bearer")
        set_cookie_headers = res.headers.get_list("set-cookie")
        self.assertTrue(
            any("access_token=" in h and "HttpOnly" in h for h in set_cookie_headers)
        )
        self.assertTrue(
            any("refresh_token=" in h and "HttpOnly" in h for h in set_cookie_headers)
        )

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

    def test_admin_cannot_be_self_assigned_on_register(self) -> None:
        res = self.client.post(
            "/api/auth/register",
            json={
                "name": "Sneaky User",
                "email": "sneaky@example.edu",
                "study_track": "cs",
                "role": "admin",
                "password": "supersecret123",
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        self.assertEqual(res.json()["user"]["role"], "user")

    def test_admin_credentials_resolution_and_seeding(self) -> None:
        creds = self.settings.resolve_admin_credentials()
        self.assertIsNotNone(creds)
        assert creds is not None
        email, password = creds
        self.assertEqual(email, "admin@teachstuf.com")
        self.assertTrue(len(password) >= 16)

        # Repeated calls return the exact same generated development credentials
        self.assertEqual(self.settings.resolve_admin_credentials(), creds)

        # Production without explicit ADMIN_PASSWORD does not auto-generate
        prod_settings = Settings(
            app_env="production",
            database_url="postgresql+psycopg://user:pass@localhost:5432/prod",
            data_dir=self._tmpdir.name,
            admin_password="",
            jwt_secret_key="prod-secret-key-at-least-32-bytes-long",
        )
        self.assertIsNone(prod_settings.resolve_admin_credentials())

        # postgres:// and postgresql:// URLs normalize to postgresql+psycopg://
        self.assertEqual(
            Settings(
                _env_file=None, database_url="postgres://u:p@host/db"
            ).resolved_database_url,
            "postgresql+psycopg://u:p@host/db",
        )
        self.assertEqual(
            Settings(
                _env_file=None, database_url="postgresql://u:p@host/db"
            ).resolved_database_url,
            "postgresql+psycopg://u:p@host/db",
        )
        # Individual DATABASE_* fields build and URL-encode postgresql+psycopg:// URL
        built = Settings(
            _env_file=None,
            database_url="",
            database_host="localhost",
            database_port=5432,
            database_user="postgres",
            database_password="p@ss:word/1#2",
            database_name="tutor_stuf",
        ).resolved_database_url
        self.assertEqual(
            built,
            "postgresql+psycopg://postgres:p%40ss%3Aword%2F1%232@localhost:5432/tutor_stuf",
        )

        # Seeding creates an admin user and is idempotent
        admin = ensure_admin_user(
            self.db_url,
            name="Admin",
            email=email,
            study_track="cs",
            password_hash=hash_password(password),
        )
        self.assertEqual(admin.role, "admin")

        login_res = self.client.post(
            "/api/auth/login",
            json={"email": email, "password": password},
        )
        self.assertEqual(login_res.status_code, 200, login_res.text)
        self.assertEqual(login_res.json()["user"]["role"], "admin")

        # Calling ensure_admin_user again leaves the existing admin intact
        second = ensure_admin_user(
            self.db_url,
            name="Admin",
            email=email,
            study_track="cs",
            password_hash=hash_password("different-password-ignored"),
        )
        self.assertEqual(second.id, admin.id)
        self.assertEqual(second.role, "admin")

    def test_cookie_flags_for_development_and_production(self) -> None:
        # Development / test defaults: SameSite=lax, not Secure, Path=/
        dev_res = self._register(email="devcookie@example.edu")
        self.assertEqual(dev_res.status_code, 201, dev_res.text)
        dev_cookies = dev_res.headers.get_list("set-cookie")
        for cookie_name in ("access_token=", "refresh_token="):
            header = next(h for h in dev_cookies if h.startswith(cookie_name))
            lower = header.lower()
            self.assertIn("httponly", lower)
            self.assertIn("samesite=lax", lower)
            self.assertIn("path=/", lower)
            self.assertNotIn("; secure", lower)

        # Production via ENVIRONMENT=production or APP_ENV=production: SameSite=none, Secure, Path=/
        for app_env, environment in (
            ("production", ""),
            ("development", "production"),
        ):
            prod_settings = Settings(
                _env_file=None,
                app_env=app_env,
                environment=environment,
                database_url=self.db_url,
                data_dir=self._tmpdir.name,
                admin_password="",
                jwt_secret_key="prod-secret-key-at-least-32-bytes-long",
                cookie_secure=False,
            )
            self.app.dependency_overrides[get_settings] = lambda s=prod_settings: s
            try:
                prod_res = self.client.post(
                    "/api/auth/login",
                    json={
                        "email": "devcookie@example.edu",
                        "password": "supersecret123",
                    },
                )
                self.assertEqual(prod_res.status_code, 200, prod_res.text)
                prod_cookies = prod_res.headers.get_list("set-cookie")
                for cookie_name in ("access_token=", "refresh_token="):
                    header = next(h for h in prod_cookies if h.startswith(cookie_name))
                    lower = header.lower()
                    self.assertIn("httponly", lower)
                    self.assertIn("samesite=none", lower)
                    self.assertIn("secure", lower)
                    self.assertIn("path=/", lower)
            finally:
                self.app.dependency_overrides[get_settings] = lambda: self.settings

    def test_bearer_only_auth_refresh_and_logout_without_cookies(self) -> None:
        with TestClient(self.app) as client:
            reg = client.post(
                "/api/auth/register",
                json={
                    "name": "Grace Hopper",
                    "email": "grace@example.edu",
                    "study_track": "cs",
                    "password": "supersecret123",
                },
            )
            self.assertEqual(reg.status_code, 201, reg.text)
            body = reg.json()
            access = body["access_token"]
            refresh = body["refresh_token"]
            self.assertTrue(access)
            self.assertTrue(refresh)

            # Simulate browser blocking third-party cookies.
            client.cookies.clear()

            me = client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {access}"},
            )
            self.assertEqual(me.status_code, 200, me.text)

            refreshed = client.post(
                "/api/auth/refresh",
                json={"refresh_token": refresh},
            )
            self.assertEqual(refreshed.status_code, 200, refreshed.text)
            new_refresh = refreshed.json()["refresh_token"]
            self.assertTrue(new_refresh)
            self.assertNotEqual(new_refresh, refresh)

            client.cookies.clear()
            logout = client.post(
                "/api/auth/logout",
                json={"refresh_token": new_refresh},
            )
            self.assertEqual(logout.status_code, 204)

            replay = client.post(
                "/api/auth/refresh",
                json={"refresh_token": new_refresh},
            )
            self.assertEqual(replay.status_code, 401)


if __name__ == "__main__":
    unittest.main()
