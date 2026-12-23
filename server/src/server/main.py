from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from server.auth import router as auth_router
from server.config import get_settings
from server.db import init_db


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    settings.resolve_jwt_secret()
    init_db(settings.resolved_database_path)
    yield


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

    @application.get("/")
    def read_root() -> dict[str, str]:
        return {"message": "TeachStuf API is running"}

    @application.get("/api/health")
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
