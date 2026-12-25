from pydantic import BaseModel, ConfigDict


class FilePublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    original_filename: str
    content_type: str
    size_bytes: int
    created_at: str
