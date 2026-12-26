import { ApiError, apiRequest, extractErrorMessage, tryRefreshSession } from './api'

export interface TtsVoice {
  id: string
  label: string
  language: string
  gender: string
}

export interface TtsVoicesResponse {
  enabled: boolean
  ready: boolean
  default_voice: string
  voices: TtsVoice[]
  detail: string | null
}

export interface TtsSpeechInput {
  text: string
  voice?: string
  speed?: number
  lang?: 'en-us' | 'en-gb'
  signal?: AbortSignal
}

export async function listTtsVoices(signal?: AbortSignal): Promise<TtsVoicesResponse> {
  return apiRequest<TtsVoicesResponse>('/api/tts/voices', {
    method: 'GET',
    signal,
  })
}

async function fetchSpeechBlob(input: TtsSpeechInput): Promise<Response> {
  return fetch('/api/tts/speech', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    signal: input.signal,
    body: JSON.stringify({
      text: input.text,
      voice: input.voice,
      speed: input.speed ?? 1.0,
      lang: input.lang,
    }),
  })
}

export async function synthesizeSpeech(input: TtsSpeechInput): Promise<Blob> {
  let response: Response
  try {
    response = await fetchSpeechBlob(input)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new ApiError(0, 'Unable to reach the server. Please check that the API is running.')
  }

  if (response.status === 401) {
    const refreshed = await tryRefreshSession()
    if (refreshed) {
      response = await fetchSpeechBlob(input)
    }
  }

  if (!response.ok) {
    let payload: unknown = null
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      payload = await response.json().catch(() => null)
    }
    throw new ApiError(
      response.status,
      extractErrorMessage(payload, `Speech generation failed (${response.status})`),
    )
  }

  return response.blob()
}
