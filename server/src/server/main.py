from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from server.auth import router as auth_router
from server.books import router as books_router
from server.books.repository import mark_interrupted_books_failed
from server.books.router import assessments_router, library_router
from server.config import Settings, get_settings
from server.db import dispose_engines, ensure_admin_user, init_db
from server.files import router as files_router
from server.security import hash_password
from server.tts import router as tts_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    settings_provider = app.dependency_overrides.get(get_settings, get_settings)
    settings: Settings = settings_provider()
    settings.resolve_jwt_secret()
    init_db(settings.resolved_database_url)
    mark_interrupted_books_failed(settings.resolved_database_url)
    settings.resolved_upload_dir.mkdir(parents=True, exist_ok=True)
    admin_creds = settings.resolve_admin_credentials()
    if admin_creds is not None:
        admin_email, admin_password = admin_creds
        ensure_admin_user(
            settings.resolved_database_url,
            name=settings.admin_name,
            email=admin_email,
            study_track=settings.admin_study_track,
            password_hash=hash_password(admin_password),
        )
    try:
        yield
    finally:
        dispose_engines()


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="TeachStuf API",
        version="0.1.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(auth_router)
    application.include_router(books_router)
    application.include_router(library_router)
    application.include_router(assessments_router)
    application.include_router(files_router)
    application.include_router(tts_router)

    @application.get("/")
    def read_root() -> dict[str, str]:
        return {"message": "TeachStuf API is running"}

    @application.get("/api/health")
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    @application.get("/api/config")
    def public_config() -> dict[str, int]:
        return {
            "max_upload_size_bytes": get_settings().max_upload_size_bytes,
        }

    return application


app = create_app()
