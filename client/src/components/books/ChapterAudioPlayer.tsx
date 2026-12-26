import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { ApiError } from '../../lib/api'
import {
  alignChunkToDomWords,
  applySpeechHighlights,
  clearSpeechHighlights,
  collectSpeakableWords,
  findActiveWordIndex,
} from '../../lib/speechHighlighter'
import type { ChunkAlignment } from '../../lib/speechHighlighter'
import { listTtsVoices, synthesizeSpeech } from '../../lib/ttsApi'
import type { TtsVoice } from '../../lib/ttsApi'
import { splitTextIntoSpeechChunks } from '../../lib/ttsChunker'
import { Button, Icon } from '../ui'

const DEFAULT_FALLBACK_VOICES: TtsVoice[] = [
  { id: 'af_heart', label: 'Heart (US Female)', language: 'en-us', gender: 'female' },
]

const SPEED_OPTIONS = [0.8, 1.0, 1.25, 1.5] as const
const MAX_SPEECH_CHARS = 12_000
const VOICE_STORAGE_KEY = 'teachstuf.tts.voice'
const SPEED_STORAGE_KEY = 'teachstuf.tts.speed'

function readStoredVoice(): string | null {
  try {
    return window.localStorage.getItem(VOICE_STORAGE_KEY)
  } catch {
    return null
  }
}

function readStoredSpeed(): number {
  try {
    const raw = window.localStorage.getItem(SPEED_STORAGE_KEY)
    const parsed = raw ? Number(raw) : NaN
    return SPEED_OPTIONS.includes(parsed as (typeof SPEED_OPTIONS)[number]) ? parsed : 1.0
  } catch {
    return 1.0
  }
}

function savePreference(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Ignore storage errors in private or restricted browsing contexts.
  }
}

export interface ChapterAudioPlayerProps {
  text: string
  compact?: boolean
  highlightContainerRef?: RefObject<HTMLElement | null>
  scrollContainerRef?: RefObject<HTMLElement | null>
}

type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused'

export function ChapterAudioPlayer({
  text,
  compact = false,
  highlightContainerRef,
  scrollContainerRef,
}: ChapterAudioPlayerProps) {
  const [voices, setVoices] = useState<TtsVoice[]>(DEFAULT_FALLBACK_VOICES)
  const [selectedVoice, setSelectedVoice] = useState<string>(
    () => readStoredVoice() ?? 'af_heart',
  )
  const [speed, setSpeed] = useState<number>(() => readStoredSpeed())
  const [isTtsReady, setIsTtsReady] = useState<boolean | null>(null)
  const [unavailableDetail, setUnavailableDetail] = useState<string | null>(null)
  const [status, setStatus] = useState<PlayerStatus>('idle')
  const [activeChunkIndex, setActiveChunkIndex] = useState<number>(0)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [controlsOpen, setControlsOpen] = useState<boolean>(false)

  const chunks = useMemo(
    () => splitTextIntoSpeechChunks(text, { maxTotalChars: MAX_SPEECH_CHARS }),
    [text],
  )
  const trimmedLength = text.trim().length

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const chunkUrlsRef = useRef<Map<number, string>>(new Map())
  const inflightRef = useRef<Map<number, Promise<string>>>(new Map())
  const sessionAbortRef = useRef<AbortController | null>(null)
  const sessionIdRef = useRef<number>(0)
  const settingsKeyRef = useRef<string>('')
  const shouldAutoPlayRef = useRef<boolean>(false)
  const alignmentsRef = useRef<ChunkAlignment[]>([])
  const lastWordIdxRef = useRef<number>(-1)

  const currentSettingsKey = `${selectedVoice}|${speed}|${chunks.length}`

  function prepareAlignments() {
    const container = highlightContainerRef?.current
    if (!container) {
      alignmentsRef.current = []
      return
    }
    const domWords = collectSpeakableWords(container)
    const alignments: ChunkAlignment[] = []
    let cursor = 0
    for (const chunk of chunks) {
      const aligned = alignChunkToDomWords(chunk, domWords, cursor)
      alignments.push(aligned)
      cursor = aligned.nextCursor
    }
    alignmentsRef.current = alignments
    lastWordIdxRef.current = -1
  }

  function clearAllChunks() {
    sessionIdRef.current += 1
    sessionAbortRef.current?.abort()
    sessionAbortRef.current = null
    inflightRef.current.clear()
    shouldAutoPlayRef.current = false
    alignmentsRef.current = []
    lastWordIdxRef.current = -1
    clearSpeechHighlights()
    const el = audioRef.current
    if (el) {
      el.pause()
      el.currentTime = 0
    }
    for (const url of chunkUrlsRef.current.values()) {
      URL.revokeObjectURL(url)
    }
    chunkUrlsRef.current.clear()
    setAudioUrl(null)
    setActiveChunkIndex(0)
    setStatus('idle')
  }

  // Load voice catalog once on mount.
  useEffect(() => {
    const controller = new AbortController()
    void listTtsVoices(controller.signal)
      .then((res) => {
        setIsTtsReady(res.ready)
        setUnavailableDetail(res.ready ? null : res.detail)
        if (res.voices.length > 0) {
          setVoices(res.voices)
          const stored = readStoredVoice()
          const preferred =
            stored && res.voices.some((v) => v.id === stored)
              ? stored
              : res.voices.some((v) => v.id === res.default_voice)
                ? res.default_voice
                : res.voices[0].id
          setSelectedVoice(preferred)
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setIsTtsReady(null)
      })
    return () => controller.abort()
  }, [])

  // Start playback once React attaches a chunk's object URL to <audio>.
  useEffect(() => {
    if (!audioUrl || !shouldAutoPlayRef.current) return
    shouldAutoPlayRef.current = false
    const el = audioRef.current
    if (!el) return
    el.currentTime = 0
    void el
      .play()
      .then(() => setStatus('playing'))
      .catch(() => {
        setError('Unable to play generated audio.')
        setStatus('idle')
      })
  }, [audioUrl])

  // Keep active word highlight synchronized with audio playback via rAF.
  useEffect(() => {
    if (status !== 'playing' || !highlightContainerRef) return

    let frameId = 0
    const tick = () => {
      const el = audioRef.current
      const alignment = alignmentsRef.current[activeChunkIndex]
      if (el && alignment && alignment.timings.length > 0 && el.duration > 0) {
        const progress = el.currentTime / el.duration
        const wordIdx = findActiveWordIndex(alignment.timings, progress)
        if (wordIdx !== lastWordIdxRef.current) {
          lastWordIdxRef.current = wordIdx
          const activeWord = alignment.mappedWords[wordIdx] ?? null
          applySpeechHighlights(
            activeWord,
            alignment.firstMatched,
            alignment.lastMatched,
            scrollContainerRef?.current ?? null,
          )
        }
      }
      frameId = window.requestAnimationFrame(tick)
    }

    frameId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(frameId)
    }
  }, [status, activeChunkIndex, highlightContainerRef, scrollContainerRef])

  // Clean up object URLs, highlights, and abort requests on unmount.
  useEffect(() => {
    const urls = chunkUrlsRef.current
    const inflight = inflightRef.current
    return () => {
      sessionIdRef.current += 1
      sessionAbortRef.current?.abort()
      sessionAbortRef.current = null
      inflight.clear()
      shouldAutoPlayRef.current = false
      clearSpeechHighlights()
      for (const url of urls.values()) {
        URL.revokeObjectURL(url)
      }
      urls.clear()
    }
  }, [])

  function getOrCreateSessionAbort(): AbortController {
    if (!sessionAbortRef.current || sessionAbortRef.current.signal.aborted) {
      sessionAbortRef.current = new AbortController()
    }
    return sessionAbortRef.current
  }

  function ensureChunkUrl(index: number, sessionId: number): Promise<string> {
    const cached = chunkUrlsRef.current.get(index)
    if (cached) return Promise.resolve(cached)

    const existing = inflightRef.current.get(index)
    if (existing) return existing

    const chunkText = chunks[index]
    if (!chunkText) {
      return Promise.reject(new Error('Chunk not found'))
    }

    const controller = getOrCreateSessionAbort()
    const promise = synthesizeSpeech({
      text: chunkText,
      voice: selectedVoice,
      speed,
      signal: controller.signal,
    })
      .then((blob) => {
        if (sessionIdRef.current !== sessionId || controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError')
        }
        const url = URL.createObjectURL(blob)
        chunkUrlsRef.current.set(index, url)
        return url
      })
      .finally(() => {
        inflightRef.current.delete(index)
      })

    inflightRef.current.set(index, promise)
    return promise
  }

  function prefetchNextChunk(nextIndex: number, sessionId: number) {
    if (nextIndex >= chunks.length) return
    if (chunkUrlsRef.current.has(nextIndex) || inflightRef.current.has(nextIndex)) return
    void ensureChunkUrl(nextIndex, sessionId).catch(() => {
      // Prefetch errors will be surfaced if/when playback advances to this chunk.
    })
  }

  async function playChunkAt(index: number, sessionId: number) {
    if (index >= chunks.length) {
      setStatus('idle')
      setActiveChunkIndex(0)
      return
    }

    setActiveChunkIndex(index)
    lastWordIdxRef.current = -1
    const aligned = alignmentsRef.current[index]
    if (aligned?.firstMatched && aligned.lastMatched) {
      applySpeechHighlights(
        null,
        aligned.firstMatched,
        aligned.lastMatched,
        scrollContainerRef?.current ?? null,
      )
    }
    const cachedUrl = chunkUrlsRef.current.get(index)
    if (cachedUrl) {
      shouldAutoPlayRef.current = true
      setAudioUrl(cachedUrl)
      setStatus('playing')
      prefetchNextChunk(index + 1, sessionId)
      return
    }

    setStatus('loading')
    try {
      const url = await ensureChunkUrl(index, sessionId)
      if (sessionIdRef.current !== sessionId) return
      setIsTtsReady(true)
      setUnavailableDetail(null)
      shouldAutoPlayRef.current = true
      setAudioUrl(url)
      prefetchNextChunk(index + 1, sessionId)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      if (sessionIdRef.current !== sessionId) return
      const message =
        err instanceof ApiError ? err.message : 'Unable to generate speech right now.'
      setError(message)
      if (err instanceof ApiError && err.status === 503) {
        setIsTtsReady(false)
        setUnavailableDetail(message)
      }
      setStatus('idle')
    }
  }

  function handleChunkEnded() {
    const nextIndex = activeChunkIndex + 1
    if (nextIndex < chunks.length) {
      void playChunkAt(nextIndex, sessionIdRef.current)
    } else {
      lastWordIdxRef.current = -1
      clearSpeechHighlights()
      setStatus('idle')
      setActiveChunkIndex(0)
    }
  }

  function handleStop() {
    setError(null)
    sessionIdRef.current += 1
    sessionAbortRef.current?.abort()
    sessionAbortRef.current = null
    inflightRef.current.clear()
    shouldAutoPlayRef.current = false
    lastWordIdxRef.current = -1
    clearSpeechHighlights()
    const el = audioRef.current
    if (el) {
      el.pause()
      el.currentTime = 0
    }
    setActiveChunkIndex(0)
    setStatus('idle')
  }

  async function handlePlayPause() {
    if (chunks.length === 0) return
    setError(null)

    if (status === 'loading') {
      handleStop()
      return
    }

    if (status === 'playing' && audioRef.current) {
      audioRef.current.pause()
      setStatus('paused')
      return
    }

    if (
      status === 'paused' &&
      audioRef.current &&
      audioUrl &&
      settingsKeyRef.current === currentSettingsKey
    ) {
      try {
        await audioRef.current.play()
        setStatus('playing')
        prefetchNextChunk(activeChunkIndex + 1, sessionIdRef.current)
      } catch {
        setError('Unable to resume audio playback.')
        setStatus('idle')
      }
      return
    }

    if (settingsKeyRef.current !== currentSettingsKey) {
      clearAllChunks()
      settingsKeyRef.current = currentSettingsKey
    }

    if (alignmentsRef.current.length !== chunks.length) {
      prepareAlignments()
    }

    const sessionId = sessionIdRef.current + 1
    sessionIdRef.current = sessionId
    getOrCreateSessionAbort()
    await playChunkAt(0, sessionId)
  }

  function handleVoiceChange(nextVoice: string) {
    setSelectedVoice(nextVoice)
    savePreference(VOICE_STORAGE_KEY, nextVoice)
    setError(null)
    clearAllChunks()
  }

  function handleSpeedChange(nextSpeed: number) {
    setSpeed(nextSpeed)
    savePreference(SPEED_STORAGE_KEY, String(nextSpeed))
    setError(null)
    clearAllChunks()
  }

  const showPartBadge =
    chunks.length > 1 && (status === 'loading' || status === 'playing' || status === 'paused')

  const buttonLabel =
    status === 'loading'
      ? showPartBadge
        ? `Loading ${activeChunkIndex + 1}/${chunks.length}...`
        : 'Loading...'
      : status === 'playing'
        ? showPartBadge
          ? `Pause (${activeChunkIndex + 1}/${chunks.length})`
          : 'Pause'
        : status === 'paused'
          ? 'Resume'
          : 'Listen'

  const buttonIcon =
    status === 'loading'
      ? 'progress_activity'
      : status === 'playing'
        ? 'pause'
        : 'volume_up'

  return (
    <div className="relative inline-flex flex-col items-end">
      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        preload="none"
        onEnded={handleChunkEnded}
        onError={() => {
          setError('Unable to play generated audio.')
          setStatus('idle')
        }}
      />
      <div className="flex items-center gap-gutter-xs">
        <Button
          variant={status === 'playing' ? 'soft' : compact ? 'ghost' : 'secondary'}
          size="sm"
          disabled={chunks.length === 0}
          title={
            isTtsReady === false && unavailableDetail
              ? unavailableDetail
              : 'Read aloud with Kokoro-82M'
          }
          onClick={() => void handlePlayPause()}
        >
          <Icon
            name={buttonIcon}
            className={`text-[16px] ${status === 'loading' ? 'animate-spin' : ''}`}
          />
          <span className="tabular-nums">{buttonLabel}</span>
        </Button>

        {status === 'playing' || status === 'paused' ? (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Stop audio"
            onClick={handleStop}
          >
            <Icon name="stop" className="text-[16px]" />
          </Button>
        ) : null}

        <Button
          variant="ghost"
          size="sm"
          aria-expanded={controlsOpen}
          aria-label="Voice and speed settings"
          onClick={() => setControlsOpen((prev) => !prev)}
        >
          <Icon name="tune" className="text-[16px]" />
        </Button>
      </div>

      {controlsOpen ? (
        <div
          role="region"
          aria-label="Text-to-speech settings"
          className="absolute right-0 top-full z-20 mt-gutter-xs flex min-w-[15rem] flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-sm shadow-sm"
        >
          <label className="flex flex-col gap-1 font-body text-label-sm text-on-surface-variant">
            <span>Voice</span>
            <select
              value={selectedVoice}
              onChange={(e) => handleVoiceChange(e.target.value)}
              disabled={voices.length <= 1 && isTtsReady === false}
              className="rounded-md border border-outline-variant bg-surface-container-low px-2 py-1.5 font-body text-label-sm text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
            >
              {voices.map((voice) => (
                <option key={voice.id} value={voice.id}>
                  {voice.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 font-body text-label-sm text-on-surface-variant">
            <span>Speed</span>
            <select
              value={speed}
              onChange={(e) => handleSpeedChange(Number(e.target.value))}
              className="rounded-md border border-outline-variant bg-surface-container-low px-2 py-1.5 font-metric text-label-sm tabular-nums text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {SPEED_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}×
                </option>
              ))}
            </select>
          </label>

          {trimmedLength > MAX_SPEECH_CHARS ? (
            <p className="font-body text-label-sm text-on-surface-variant">
              Reads first 12,000 characters.
            </p>
          ) : null}

          {isTtsReady === false && unavailableDetail ? (
            <p className="font-body text-label-sm text-secondary">{unavailableDetail}</p>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mt-1 max-w-xs text-right font-body text-label-sm text-error"
        >
          {error}
        </p>
      ) : null}
    </div>
  )
}
