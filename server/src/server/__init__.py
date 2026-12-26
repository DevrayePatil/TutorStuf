import os

import uvicorn

from server.main import app


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    is_local = "PORT" not in os.environ
    uvicorn.run("server.main:app", host="0.0.0.0", port=port, reload=is_local)


__all__ = ["app", "main"]
