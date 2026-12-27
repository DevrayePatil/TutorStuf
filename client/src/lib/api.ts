import axios, { AxiosHeaders } from 'axios'
import type { AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

interface ValidationErrorItem {
  msg?: string
  loc?: (string | number)[]
}

export function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object' || !('detail' in payload)) {
    return fallback
  }
  const detail = (payload as { detail: unknown }).detail
  if (typeof detail === 'string' && detail.trim()) {
    return detail
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as ValidationErrorItem
    if (first && typeof first.msg === 'string') {
      return first.msg.replace(/^Value error,\s*/i, '')
    }
  }
  return fallback
}

// Empty by default so Vite proxies `/api` to http://127.0.0.1:8000 in dev.
// Set VITE_API_BASE_URL in `.env` when talking to a remote/cross-origin server directly.
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ?? ''

// Enabled by default to help test client-server connectivity; set VITE_API_LOGGING=false to disable.
const API_LOGGING_ENABLED = import.meta.env.VITE_API_LOGGING?.trim().toLowerCase() !== 'false'

const SENSITIVE_KEYS = new Set([
  'password',
  'current_password',
  'new_password',
  'confirm_password',
  'token',
  'access_token',
  'refresh_token',
  'secret',
  'authorization',
  'cookie',
])

let nextRequestId = 1

function sanitizeForLog(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) {
    return value
  }
  if (typeof value === 'string') {
    if (value.startsWith('{') || value.startsWith('[')) {
      try {
        return sanitizeForLog(JSON.parse(value), depth + 1)
      } catch {
        return value
      }
    }
    return value
  }
  if (typeof FormData !== 'undefined' && value instanceof FormData) {
    const summary: Record<string, unknown> = {}
    value.forEach((entry, key) => {
      if (typeof File !== 'undefined' && entry instanceof File) {
        summary[key] = `[File name=${entry.name} size=${entry.size} type=${entry.type || 'unknown'}]`
      } else {
        summary[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? '[REDACTED]' : entry
      }
    })
    return summary
  }
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return `[Blob size=${value.size} type=${value.type || 'unknown'}]`
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForLog(item, depth + 1))
  }
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      output[key] = SENSITIVE_KEYS.has(key.toLowerCase())
        ? '[REDACTED]'
        : sanitizeForLog(entry, depth + 1)
    }
    return output
  }
  return value
}

function formatDuration(startTime: number | undefined): string {
  if (startTime === undefined) return ''
  return ` (${Math.round(performance.now() - startTime)}ms)`
}

function formatTarget(config: { baseURL?: string; url?: string; method?: string }): string {
  const method = (config.method ?? 'GET').toUpperCase()
  const url = config.url ?? ''
  const fullUrl = config.baseURL && !/^https?:\/\//i.test(url)
    ? `${config.baseURL.replace(/\/+$/, '')}${url.startsWith('/') ? url : `/${url}`}`
    : url
  return `${method} ${fullUrl}`
}

export function resolveApiUrl(path: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(path)) {
    return path
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE_URL}${normalizedPath}`
}

const ACCESS_TOKEN_STORAGE_KEY = 'tutorstuf_access_token'
const REFRESH_TOKEN_STORAGE_KEY = 'tutorstuf_refresh_token'

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value) {
      window.localStorage.setItem(key, value)
    } else {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage errors (e.g. privacy mode restrictions).
  }
}

let inMemoryAccessToken: string | null = null
let inMemoryRefreshToken: string | null = null

export function getAccessToken(): string | null {
  if (inMemoryAccessToken === null) {
    inMemoryAccessToken = readStorage(ACCESS_TOKEN_STORAGE_KEY)
  }
  return inMemoryAccessToken
}

export function getRefreshToken(): string | null {
  if (inMemoryRefreshToken === null) {
    inMemoryRefreshToken = readStorage(REFRESH_TOKEN_STORAGE_KEY)
  }
  return inMemoryRefreshToken
}

export function setAuthTokens(tokens: {
  accessToken: string | null
  refreshToken?: string | null
}): void {
  inMemoryAccessToken = tokens.accessToken
  writeStorage(ACCESS_TOKEN_STORAGE_KEY, tokens.accessToken)
  if (tokens.refreshToken !== undefined) {
    inMemoryRefreshToken = tokens.refreshToken
    writeStorage(REFRESH_TOKEN_STORAGE_KEY, tokens.refreshToken)
  }
}

export function clearAuthTokens(): void {
  inMemoryAccessToken = null
  inMemoryRefreshToken = null
  writeStorage(ACCESS_TOKEN_STORAGE_KEY, null)
  writeStorage(REFRESH_TOKEN_STORAGE_KEY, null)
}

const NO_REFRESH_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/logout',
])

const NO_AUTH_HEADER_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
])

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
  _skipAuthRefresh?: boolean
  _requestId?: number
  _startTime?: number
}

function getRequestPathname(url: string | undefined): string {
  if (!url) return ''
  try {
    return new URL(url, window.location.origin).pathname
  } catch {
    return url.split('?')[0] ?? url
  }
}

async function resolveErrorPayload(data: unknown): Promise<unknown> {
  if (data instanceof Blob && data.type.includes('application/json')) {
    try {
      return JSON.parse(await data.text())
    } catch {
      return null
    }
  }
  return data
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: DEFAULT_REQUEST_TIMEOUT_MS,
})

interface RefreshPayload {
  access_token: string
  refresh_token?: string | null
}

let inFlightRefresh: Promise<boolean> | null = null

export async function tryRefreshSession(): Promise<boolean> {
  if (!inFlightRefresh) {
    const refreshToken = getRefreshToken()
    const refreshConfig: AxiosRequestConfig & { _skipAuthRefresh: boolean } = {
      _skipAuthRefresh: true,
    }
    inFlightRefresh = apiClient
      .post<RefreshPayload>(
        '/api/auth/refresh',
        refreshToken ? { refresh_token: refreshToken } : undefined,
        refreshConfig,
      )
      .then((response) => {
        if (response.data?.access_token) {
          setAuthTokens({
            accessToken: response.data.access_token,
            refreshToken: response.data.refresh_token,
          })
        }
        return true
      })
      .catch(() => {
        clearAuthTokens()
        return false
      })
      .finally(() => {
        inFlightRefresh = null
      })
  }
  return inFlightRefresh
}

apiClient.interceptors.request.use((config) => {
  const trackedConfig = config as RetryableRequestConfig
  trackedConfig._requestId = nextRequestId++
  trackedConfig._startTime = performance.now()

  const pathname = getRequestPathname(trackedConfig.url)
  const accessToken = getAccessToken()
  if (accessToken && !NO_AUTH_HEADER_PATHS.has(pathname)) {
    const headers = AxiosHeaders.from(trackedConfig.headers)
    if (trackedConfig._retry || !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${accessToken}`)
    }
    trackedConfig.headers = headers
  }

  if (API_LOGGING_ENABLED) {
    const prefix = `[API #${trackedConfig._requestId}] --> ${formatTarget(trackedConfig)}`
    const details: Record<string, unknown> = {}
    if (trackedConfig.params !== undefined) {
      details.params = sanitizeForLog(trackedConfig.params)
    }
    if (trackedConfig.data !== undefined) {
      details.body = sanitizeForLog(trackedConfig.data)
    }
    if (trackedConfig._retry) {
      details.retry = true
    }
    if (Object.keys(details).length > 0) {
      console.info(prefix, details)
    } else {
      console.info(prefix)
    }
  }

  return config
})

apiClient.interceptors.response.use(
  (response) => {
    if (API_LOGGING_ENABLED) {
      const trackedConfig = response.config as RetryableRequestConfig
      const id = trackedConfig._requestId ?? '?'
      console.info(
        `[API #${id}] <-- ${response.status} ${formatTarget(trackedConfig)}${formatDuration(trackedConfig._startTime)}`,
        sanitizeForLog(response.data),
      )
    }
    return response
  },
  async (error: unknown) => {
    if (axios.isCancel(error)) {
      if (API_LOGGING_ENABLED) {
        const config = axios.isAxiosError(error)
          ? (error.config as RetryableRequestConfig | undefined)
          : undefined
        if (config) {
          console.info(
            `[API #${config._requestId ?? '?'}] <-- CANCELED ${formatTarget(config)}${formatDuration(config._startTime)}`,
          )
        }
      }
      return Promise.reject(new DOMException('Request canceled', 'AbortError'))
    }

    if (!axios.isAxiosError(error)) {
      return Promise.reject(error)
    }

    const originalConfig = error.config as RetryableRequestConfig | undefined
    const pathname = getRequestPathname(originalConfig?.url)
    const id = originalConfig?._requestId ?? '?'
    const target = originalConfig ? formatTarget(originalConfig) : pathname
    const duration = formatDuration(originalConfig?._startTime)

    if (
      error.response?.status === 401 &&
      originalConfig &&
      !originalConfig._retry &&
      !originalConfig._skipAuthRefresh &&
      !NO_REFRESH_PATHS.has(pathname)
    ) {
      if (API_LOGGING_ENABLED) {
        console.warn(`[API #${id}] <-- 401 ${target}${duration} (attempting session refresh)`)
      }
      originalConfig._retry = true
      const refreshed = await tryRefreshSession()
      if (refreshed) {
        return apiClient.request(originalConfig)
      }
    }

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      if (API_LOGGING_ENABLED) {
        console.error(`[API #${id}] <-- TIMEOUT ${target}${duration}`, {
          code: error.code,
          message: error.message,
        })
      }
      return Promise.reject(
        new ApiError(0, 'The server took too long to respond. Please check that the API is running.'),
      )
    }

    if (!error.response) {
      if (API_LOGGING_ENABLED) {
        console.error(`[API #${id}] <-- NETWORK ERROR ${target}${duration}`, {
          code: error.code,
          message: error.message,
        })
      }
      return Promise.reject(
        new ApiError(0, 'Unable to reach the server. Please check that the API is running.'),
      )
    }

    const payload = await resolveErrorPayload(error.response.data)
    if (API_LOGGING_ENABLED) {
      console.error(`[API #${id}] <-- ${error.response.status} ${target}${duration}`, {
        data: sanitizeForLog(payload),
      })
    }
    return Promise.reject(
      new ApiError(
        error.response.status,
        extractErrorMessage(payload, `Request failed (${error.response.status})`),
      ),
    )
  },
)

function toAxiosHeaders(initHeaders: HeadersInit | undefined, body: BodyInit | null | undefined): AxiosHeaders {
  const headers = new AxiosHeaders()
  if (initHeaders) {
    new Headers(initHeaders).forEach((value, key) => {
      headers.set(key, value)
    })
  }
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && body !== null && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  return headers
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { retryOnUnauthorized?: boolean; timeoutMs?: number } = {},
): Promise<T> {
  const { retryOnUnauthorized = true, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS } = options
  const config: AxiosRequestConfig & { _skipAuthRefresh?: boolean } = {
    url: path,
    method: (init.method ?? 'GET') as AxiosRequestConfig['method'],
    headers: toAxiosHeaders(init.headers, init.body),
    data: init.body,
    signal: init.signal ?? undefined,
    timeout: timeoutMs,
    _skipAuthRefresh: !retryOnUnauthorized,
  }

  const response = await apiClient.request<T>(config)
  if (response.status === 204) {
    return undefined as T
  }
  return response.data
}
