import uvicorn

from server.main import app


def main() -> None:
    uvicorn.run("server.main:app", host="127.0.0.1", port=8000, reload=True)


__all__ = ["app", "main"]
