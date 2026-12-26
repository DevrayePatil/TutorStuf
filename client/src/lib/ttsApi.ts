import { apiClient, apiRequest } from './api'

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

export async function synthesizeSpeech(input: TtsSpeechInput): Promise<Blob> {
  const response = await apiClient.post<Blob>(
    '/api/tts/speech',
    {
      text: input.text,
      voice: input.voice,
      speed: input.speed ?? 1.0,
      lang: input.lang,
    },
    {
      responseType: 'blob',
      signal: input.signal,
      timeout: 60_000,
    },
  )

  return response.data
}
