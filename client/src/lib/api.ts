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

export function resolveApiUrl(path: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(path)) {
    return path
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE_URL}${normalizedPath}`
}

const NO_REFRESH_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/logout',
])

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
  _skipAuthRefresh?: boolean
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

let inFlightRefresh: Promise<boolean> | null = null

export async function tryRefreshSession(): Promise<boolean> {
  if (!inFlightRefresh) {
    const refreshConfig: AxiosRequestConfig & { _skipAuthRefresh: boolean } = {
      _skipAuthRefresh: true,
    }
    inFlightRefresh = apiClient
      .post('/api/auth/refresh', undefined, refreshConfig)
      .then(() => true)
      .catch(() => false)
      .finally(() => {
        inFlightRefresh = null
      })
  }
  return inFlightRefresh
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isCancel(error)) {
      return Promise.reject(new DOMException('Request canceled', 'AbortError'))
    }

    if (!axios.isAxiosError(error)) {
      return Promise.reject(error)
    }

    const originalConfig = error.config as RetryableRequestConfig | undefined
    const pathname = getRequestPathname(originalConfig?.url)

    if (
      error.response?.status === 401 &&
      originalConfig &&
      !originalConfig._retry &&
      !originalConfig._skipAuthRefresh &&
      !NO_REFRESH_PATHS.has(pathname)
    ) {
      originalConfig._retry = true
      const refreshed = await tryRefreshSession()
      if (refreshed) {
        return apiClient.request(originalConfig)
      }
    }

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return Promise.reject(
        new ApiError(0, 'The server took too long to respond. Please check that the API is running.'),
      )
    }

    if (!error.response) {
      return Promise.reject(
        new ApiError(0, 'Unable to reach the server. Please check that the API is running.'),
      )
    }

    const payload = await resolveErrorPayload(error.response.data)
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
