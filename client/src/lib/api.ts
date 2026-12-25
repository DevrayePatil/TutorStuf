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

let inFlightRefresh: Promise<boolean> | null = null

export async function tryRefreshSession(): Promise<boolean> {
  if (!inFlightRefresh) {
    inFlightRefresh = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        inFlightRefresh = null
      })
  }
  return inFlightRefresh
}

const NO_REFRESH_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/logout',
])

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { retryOnUnauthorized?: boolean; timeoutMs?: number } = {},
): Promise<T> {
  const { retryOnUnauthorized = true, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS } = options
  const headers = new Headers(init.headers)
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData
  if (init.body !== undefined && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const timeoutController = new AbortController()
  const timeoutId = window.setTimeout(() => timeoutController.abort(), timeoutMs)
  const signal =
    init.signal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([init.signal, timeoutController.signal])
      : init.signal ?? timeoutController.signal

  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers,
      signal,
      credentials: 'include',
    })
  } catch (error) {
    if (timeoutController.signal.aborted) {
      throw new ApiError(0, 'The server took too long to respond. Please check that the API is running.')
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new ApiError(0, 'Unable to reach the server. Please check that the API is running.')
  } finally {
    window.clearTimeout(timeoutId)
  }

  if (response.status === 401 && retryOnUnauthorized && !NO_REFRESH_PATHS.has(path)) {
    const refreshed = await tryRefreshSession()
    if (refreshed) {
      return apiRequest<T>(path, init, { retryOnUnauthorized: false })
    }
  }

  if (response.status === 204) {
    return undefined as T
  }

  let data: unknown = null
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null)
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      extractErrorMessage(data, `Request failed (${response.status})`),
    )
  }

  return data as T
}
