from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse

from server.auth.dependencies import get_current_user
from server.config import Settings, get_settings
from server.db import UserRecord
from server.tts.schemas import TtsSpeechRequest, TtsVoicesResponse
from server.tts.service import (
    TtsUnavailableError,
    TtsValidationError,
    get_voices_status,
    synthesize_speech,
)

router = APIRouter(prefix="/api/tts", tags=["tts"])


@router.get("/voices", response_model=TtsVoicesResponse)
def list_tts_voices(
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> TtsVoicesResponse:
    ready, voices, detail = get_voices_status(settings)
    return TtsVoicesResponse(
        enabled=settings.tts_enabled,
        ready=ready,
        default_voice=settings.tts_default_voice,
        voices=voices,
        detail=detail,
    )


@router.post("/speech")
def create_tts_speech(
    payload: TtsSpeechRequest,
    _current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> FileResponse:
    try:
        result = synthesize_speech(
            payload.text,
            settings=settings,
            voice=payload.voice,
            speed=payload.speed,
            lang=payload.lang,
        )
    except TtsUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except TtsValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return FileResponse(
        path=result.wav_path,
        media_type="audio/wav",
        filename=f"tts-{result.voice}.wav",
        content_disposition_type="inline",
        headers={
            "X-Content-Type-Options": "nosniff",
            "X-TTS-Cache": "hit" if result.cache_hit else "miss",
        },
    )
