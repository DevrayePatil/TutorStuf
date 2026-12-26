from __future__ import annotations

import hashlib
import json
import re
import threading
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import numpy as np
import soundfile as sf
from numpy.typing import NDArray

from server.config import Settings
from server.tts.schemas import TtsVoicePublic

_HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
_FENCED_CODE_RE = re.compile(r"```.*?```", re.DOTALL)
_IMAGE_RE = re.compile(r"!\[([^\]]*)\]\([^)]+\)")
_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_INLINE_CODE_RE = re.compile(r"`([^`]+)`")
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_HEADING_PREFIX_RE = re.compile(r"(?m)^\s{0,3}#{1,6}\s+")
_BLOCKQUOTE_PREFIX_RE = re.compile(r"(?m)^\s{0,3}>\s?")
_LIST_PREFIX_RE = re.compile(r"(?m)^\s*(?:[-*+]|\d+\.)\s+")
_HR_RE = re.compile(r"(?m)^\s*(?:[-*_]\s*){3,}$")
_TABLE_SEP_RE = re.compile(r"(?m)^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$")
_EMPHASIS_RE = re.compile(r"(\*\*|__|\*|_|~~)")
_MULTISPACE_RE = re.compile(r"[ \t]+")
_MULTINEWLINE_RE = re.compile(r"\n{2,}")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")

_CACHE_VERSION = 1
_CHUNK_MAX_CHARS = 700
_CHUNK_PAUSE_SECONDS = 0.25


class TtsUnavailableError(RuntimeError):
    """Raised when Kokoro TTS is disabled or model weights are not available."""


class TtsValidationError(ValueError):
    """Raised when the TTS request text or voice is invalid."""


class KokoroLike(Protocol):
    def get_voices(self) -> list[str]: ...

    def create(
        self,
        text: str,
        voice: str,
        speed: float = 1.0,
        lang: str = "en-us",
    ) -> tuple[NDArray[np.float32], int]: ...


@dataclass(frozen=True)
class SynthesisResult:
    wav_path: Path
    cache_hit: bool
    voice: str
    lang: str


_engine_lock = threading.Lock()
_synthesis_lock = threading.Lock()
_cached_engine_key: tuple[str, str] | None = None
_cached_engine: KokoroLike | None = None


def clean_text_for_speech(raw: str) -> str:
    """Convert Markdown chapter text into natural plain text for TTS."""
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    text = _HTML_COMMENT_RE.sub(" ", text)
    text = _FENCED_CODE_RE.sub("\n", text)
    text = _IMAGE_RE.sub(
        lambda m: f" {m.group(1).strip()}. " if m.group(1).strip() else " ", text
    )
    text = _LINK_RE.sub(r"\1", text)
    text = _INLINE_CODE_RE.sub(r"\1", text)
    text = _HTML_TAG_RE.sub(" ", text)
    text = _TABLE_SEP_RE.sub("", text)
    text = _HR_RE.sub("", text)
    text = _HEADING_PREFIX_RE.sub("", text)
    text = _BLOCKQUOTE_PREFIX_RE.sub("", text)
    text = _LIST_PREFIX_RE.sub("", text)
    text = text.replace("|", ", ")
    text = _EMPHASIS_RE.sub("", text)
    # Remove stray escaped markdown punctuation.
    text = re.sub(r"\\([*_`~\[\]()#+\-.!|>])", r"\1", text)

    cleaned_lines: list[str] = []
    for line in text.split("\n"):
        normalized = _MULTISPACE_RE.sub(" ", line).strip()
        if normalized:
            cleaned_lines.append(normalized)

    joined = "\n".join(cleaned_lines)
    joined = _MULTINEWLINE_RE.sub("\n", joined)
    return joined.strip()


def chunk_text_for_tts(text: str, max_chars: int = _CHUNK_MAX_CHARS) -> list[str]:
    """Split long text into sentence-aware chunks within Kokoro's comfort window."""
    if not text.strip():
        return []

    paragraphs = [p.strip() for p in text.split("\n") if p.strip()]
    chunks: list[str] = []
    current = ""

    def flush() -> None:
        nonlocal current
        if current.strip():
            chunks.append(current.strip())
            current = ""

    for paragraph in paragraphs:
        if len(paragraph) <= max_chars:
            candidate = f"{current} {paragraph}".strip() if current else paragraph
            if len(candidate) <= max_chars:
                current = candidate
            else:
                flush()
                current = paragraph
            continue

        sentences = [
            s.strip() for s in _SENTENCE_SPLIT_RE.split(paragraph) if s.strip()
        ]
        for sentence in sentences:
            if len(sentence) <= max_chars:
                candidate = f"{current} {sentence}".strip() if current else sentence
                if len(candidate) <= max_chars:
                    current = candidate
                else:
                    flush()
                    current = sentence
                continue

            # Hard-split extraordinarily long single sentences on whitespace.
            flush()
            words = sentence.split(" ")
            part = ""
            for word in words:
                if not word:
                    continue
                if len(word) > max_chars:
                    if part:
                        chunks.append(part)
                        part = ""
                    for idx in range(0, len(word), max_chars):
                        chunks.append(word[idx : idx + max_chars])
                    continue
                candidate = f"{part} {word}".strip() if part else word
                if len(candidate) <= max_chars:
                    part = candidate
                else:
                    chunks.append(part)
                    part = word
            if part:
                chunks.append(part)

    flush()
    return chunks


def infer_lang_for_voice(voice_id: str) -> str:
    prefix = voice_id.lower()[:2]
    if prefix in {"bf", "bm"}:
        return "en-gb"
    return "en-us"


def describe_voice(voice_id: str) -> TtsVoicePublic:
    parts = voice_id.split("_", 1)
    prefix = parts[0].lower() if len(parts) == 2 else ""
    raw_name = parts[1] if len(parts) == 2 else voice_id
    name = raw_name.replace("_", " ").replace("-", " ").title()

    region_map = {
        "af": ("en-us", "US", "Female"),
        "am": ("en-us", "US", "Male"),
        "bf": ("en-gb", "UK", "Female"),
        "bm": ("en-gb", "UK", "Male"),
    }
    language, region, gender = region_map.get(prefix, ("en-us", "Other", "Neutral"))
    label = f"{name} ({region} {gender})" if region != "Other" else name
    return TtsVoicePublic(
        id=voice_id,
        label=label,
        language=language,
        gender=gender.lower(),
    )


def _select_english_voices(all_voices: list[str]) -> list[TtsVoicePublic]:
    preferred_prefixes = ("af_", "am_", "bf_", "bm_")
    english = [v for v in all_voices if v.lower().startswith(preferred_prefixes)]
    selected = english if english else all_voices
    # Keep af_heart at the front if present for a friendly default order.
    ordered = sorted(selected, key=lambda v: (0 if v == "af_heart" else 1, v))
    return [describe_voice(v) for v in ordered]


def _get_engine(settings: Settings) -> KokoroLike:
    if not settings.tts_enabled:
        raise TtsUnavailableError("Text-to-speech is disabled on this server.")

    model_path = settings.resolved_tts_model_path
    voices_path = settings.resolved_tts_voices_path
    if not model_path.is_file() or not voices_path.is_file():
        raise TtsUnavailableError(
            "Kokoro-82M model files are missing. Download kokoro-v1.0.onnx and "
            f"voices-v1.0.bin into {model_path.parent.as_posix()}."
        )

    key = (str(model_path.resolve()), str(voices_path.resolve()))
    global _cached_engine_key, _cached_engine
    with _engine_lock:
        if _cached_engine is not None and _cached_engine_key == key:
            return _cached_engine

        from kokoro_onnx import Kokoro

        engine = Kokoro(str(model_path), str(voices_path))
        _cached_engine = engine
        _cached_engine_key = key
        return engine


def reset_engine_cache() -> None:
    """Clear the cached Kokoro engine instance (used by tests)."""
    global _cached_engine_key, _cached_engine
    with _engine_lock:
        _cached_engine = None
        _cached_engine_key = None


def get_voices_status(
    settings: Settings,
    *,
    engine: KokoroLike | None = None,
) -> tuple[bool, list[TtsVoicePublic], str | None]:
    if not settings.tts_enabled:
        return False, [], "Text-to-speech is disabled on this server."

    try:
        active_engine = engine if engine is not None else _get_engine(settings)
    except TtsUnavailableError as exc:
        return False, [], str(exc)

    voices = _select_english_voices(active_engine.get_voices())
    return True, voices, None


def _compute_cache_key(text: str, voice: str, speed: float, lang: str) -> str:
    payload = json.dumps(
        {
            "v": _CACHE_VERSION,
            "text": text,
            "voice": voice,
            "speed": round(speed, 2),
            "lang": lang,
        },
        sort_keys=True,
        ensure_ascii=False,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _resolve_cache_path(cache_dir: Path, cache_key: str) -> Path:
    resolved_dir = cache_dir.resolve()
    target = (resolved_dir / f"{cache_key}.wav").resolve()
    if not target.is_relative_to(resolved_dir):
        raise TtsValidationError("Invalid cache path.")
    return target


def synthesize_speech(
    text: str,
    *,
    settings: Settings,
    voice: str | None = None,
    speed: float = 1.0,
    lang: str | None = None,
    engine: KokoroLike | None = None,
) -> SynthesisResult:
    if len(text) > settings.tts_max_chars:
        raise TtsValidationError(
            f"Text exceeds the maximum length of {settings.tts_max_chars:,} characters."
        )

    cleaned = clean_text_for_speech(text)
    if not cleaned:
        raise TtsValidationError(
            "No speakable text was found after cleaning formatting."
        )

    active_engine = engine if engine is not None else _get_engine(settings)
    available_voices = active_engine.get_voices()
    requested_voice = (voice or settings.tts_default_voice).strip()
    if requested_voice not in available_voices:
        raise TtsValidationError(f"Unknown voice '{requested_voice}'.")

    resolved_lang = lang or infer_lang_for_voice(requested_voice)
    cache_key = _compute_cache_key(cleaned, requested_voice, speed, resolved_lang)
    cache_dir = settings.resolved_tts_cache_dir
    wav_path = _resolve_cache_path(cache_dir, cache_key)
    if wav_path.is_file():
        return SynthesisResult(
            wav_path=wav_path,
            cache_hit=True,
            voice=requested_voice,
            lang=resolved_lang,
        )

    chunks = chunk_text_for_tts(cleaned)
    if not chunks:
        raise TtsValidationError("No speakable text chunks were produced.")

    audio_segments: list[NDArray[np.float32]] = []
    sample_rate = 24000
    # Serialize calls because espeak-ng/phonemizer is not guaranteed thread-safe.
    with _synthesis_lock:
        for idx, chunk in enumerate(chunks):
            samples, chunk_rate = active_engine.create(
                chunk,
                voice=requested_voice,
                speed=speed,
                lang=resolved_lang,
            )
            sample_rate = chunk_rate
            arr = np.asarray(samples, dtype=np.float32)
            if arr.size > 0:
                audio_segments.append(arr)
                if idx < len(chunks) - 1:
                    pause = np.zeros(
                        int(sample_rate * _CHUNK_PAUSE_SECONDS),
                        dtype=np.float32,
                    )
                    audio_segments.append(pause)

    if not audio_segments:
        raise TtsValidationError("No audio samples were generated.")

    combined = (
        audio_segments[0]
        if len(audio_segments) == 1
        else np.concatenate(audio_segments)
    )

    cache_dir.mkdir(parents=True, exist_ok=True)
    tmp_path = wav_path.with_name(f"{cache_key}.{uuid.uuid4().hex}.tmp")
    try:
        sf.write(str(tmp_path), combined, sample_rate, format="WAV")
        tmp_path.replace(wav_path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise

    return SynthesisResult(
        wav_path=wav_path,
        cache_hit=False,
        voice=requested_voice,
        lang=resolved_lang,
    )
