import secrets
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    environment: str = ""
    database_url: str = ""
    database_host: str = "127.0.0.1"
    database_port: int = 5432
    database_user: str = "teachstuf"
    database_password: str = "teachstuf_dev_password"
    database_name: str = "teachstuf"
    data_dir: str = "data"
    upload_dir: str = "data/uploads"
    tts_enabled: bool = True
    tts_model_path: str = "data/models/kokoro/kokoro-v1.0.int8.onnx"
    tts_voices_path: str = "data/models/kokoro/voices-v1.0.bin"
    tts_cache_dir: str = "data/tts"
    tts_default_voice: str = "af_heart"
    tts_max_chars: int = 12000
    max_upload_size_bytes: int = 50 * 1024 * 1024
    pdf_parser: str = "pymupdf4llm"
    books_data_dir: str = "data/books"
    pymupdf4llm_use_layout: bool = False
    pymupdf4llm_use_ocr: bool = False
    pymupdf4llm_write_images: bool = False
    pymupdf4llm_page_batch_size: int = 20
    docling_do_ocr: bool = False
    docling_formula_enrichment: bool = True
    docling_export_images: bool = True
    docling_image_scale: float = 2.0
    docling_num_threads: int = 4
    docling_page_batch_size: int = 5
    enable_concept_extraction: bool = False
    enable_embeddings: bool = True
    openai_api_key: str = ""
    openai_chat_model: str = "gpt-4o-mini"
    openai_formatting_mode: str = "auto"
    openai_format_max_section_chars: int = 8000
    openai_format_send_page_images: bool = False
    openai_input_cost_per_1m_tokens: float = 0.15
    openai_output_cost_per_1m_tokens: float = 0.60
    openai_embedding_model: str = "text-embedding-3-small"
    openai_embedding_dimensions: int = 1536
    chunk_size_chars: int = 1800
    chunk_overlap_chars: int = 250
    admin_name: str = "Admin"
    admin_email: str = "admin@teachstuf.com"
    admin_password: str = ""
    admin_study_track: str = "cs"
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7
    cookie_secure: bool = False
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def is_production(self) -> bool:
        return (
            self.app_env.strip().lower() == "production"
            or self.environment.strip().lower() == "production"
        )

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip() for origin in self.cors_origins.split(",") if origin.strip()
        ]

    @property
    def resolved_database_url(self) -> str:
        url = self.database_url.strip()
        if url:
            if url.startswith("postgres://"):
                return f"postgresql+psycopg://{url.removeprefix('postgres://')}"
            if url.startswith("postgresql://"):
                return f"postgresql+psycopg://{url.removeprefix('postgresql://')}"
            return url

        return URL.create(
            drivername="postgresql+psycopg",
            username=self.database_user.strip(),
            password=self.database_password,
            host=self.database_host.strip(),
            port=self.database_port,
            database=self.database_name.strip(),
        ).render_as_string(hide_password=False)

    @property
    def resolved_data_dir(self) -> Path:
        return Path(self.data_dir)

    @property
    def resolved_upload_dir(self) -> Path:
        return Path(self.upload_dir)

    @property
    def resolved_books_data_dir(self) -> Path:
        return Path(self.books_data_dir)

    @property
    def resolved_tts_model_path(self) -> Path:
        return Path(self.tts_model_path)

    @property
    def resolved_tts_voices_path(self) -> Path:
        return Path(self.tts_voices_path)

    @property
    def resolved_tts_cache_dir(self) -> Path:
        return Path(self.tts_cache_dir)

    def resolve_jwt_secret(self) -> str:
        if self.jwt_secret_key:
            return self.jwt_secret_key
        if self.app_env.lower() == "production":
            raise RuntimeError("JWT_SECRET_KEY must be set when APP_ENV=production")

        secret_file = self.resolved_data_dir / ".jwt_secret"
        if secret_file.exists():
            stored = secret_file.read_text(encoding="utf-8").strip()
            if stored:
                return stored

        secret_file.parent.mkdir(parents=True, exist_ok=True)
        generated = secrets.token_urlsafe(48)
        secret_file.write_text(generated, encoding="utf-8")
        try:
            secret_file.chmod(0o600)
        except OSError:
            pass
        return generated

    def resolve_admin_credentials(self) -> tuple[str, str] | None:
        email = self.admin_email.strip().lower()
        if not email:
            return None

        if self.admin_password:
            return email, self.admin_password

        if self.app_env.lower() == "production":
            return None

        creds_file = self.resolved_data_dir / ".admin_credentials"
        if creds_file.exists():
            stored_email = ""
            stored_password = ""
            for line in creds_file.read_text(encoding="utf-8").splitlines():
                if line.startswith("ADMIN_EMAIL="):
                    stored_email = line.removeprefix("ADMIN_EMAIL=").strip().lower()
                elif line.startswith("ADMIN_PASSWORD="):
                    stored_password = line.removeprefix("ADMIN_PASSWORD=").strip()
            if stored_email == email and stored_password:
                return stored_email, stored_password

        creds_file.parent.mkdir(parents=True, exist_ok=True)
        generated_password = secrets.token_urlsafe(16)
        creds_file.write_text(
            f"ADMIN_EMAIL={email}\nADMIN_PASSWORD={generated_password}\n",
            encoding="utf-8",
        )
        try:
            creds_file.chmod(0o600)
        except OSError:
            pass
        return email, generated_password


@lru_cache
def get_settings() -> Settings:
    return Settings()
