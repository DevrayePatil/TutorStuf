from typing import Literal

from pydantic import BaseModel, Field

TtsLanguage = Literal["en-us", "en-gb"]


class TtsVoicePublic(BaseModel):
    id: str
    label: str
    language: str
    gender: str


class TtsVoicesResponse(BaseModel):
    enabled: bool
    ready: bool
    default_voice: str
    voices: list[TtsVoicePublic] = Field(default_factory=list)
    detail: str | None = None


class TtsSpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=12000)
    voice: str | None = Field(default=None, min_length=1, max_length=64)
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    lang: TtsLanguage | None = None
