import type { UploadedFile } from '../types/files'
import { ApiError, apiRequest, extractErrorMessage, tryRefreshSession } from './api'

export interface UploadProgressOptions {
  onProgress?: (percent: number) => void
  signal?: AbortSignal
}

export function getFileContentUrl(fileId: string, inline = false): string {
  const base = `/api/files/${encodeURIComponent(fileId)}/content`
  return inline ? `${base}?inline=true` : base
}

export async function listUploadedFiles(signal?: AbortSignal): Promise<UploadedFile[]> {
  return apiRequest<UploadedFile[]>('/api/files', {
    method: 'GET',
    signal,
  })
}

export async function deleteUploadedFile(fileId: string): Promise<void> {
  return apiRequest<void>(`/api/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  })
}

function sendMultipartUpload(
  file: File,
  { onProgress, signal }: UploadProgressOptions,
): Promise<{ status: number; data: unknown }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const formData = new FormData()
    formData.append('file', file)

    const onAbort = () => {
      xhr.abort()
    }

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', onAbort)
      }
    }

    if (signal) {
      if (signal.aborted) {
        reject(new DOMException('Upload canceled', 'AbortError'))
        return
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }

    xhr.open('POST', '/api/files')
    xhr.withCredentials = true

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.round((event.loaded / event.total) * 100)
        onProgress(Math.min(100, Math.max(0, percent)))
      }
    })

    xhr.addEventListener('load', () => {
      cleanup()
      let data: unknown = null
      const contentType = xhr.getResponseHeader('content-type') ?? ''
      if (contentType.includes('application/json') && xhr.responseText) {
        try {
          data = JSON.parse(xhr.responseText)
        } catch {
          data = null
        }
      }
      resolve({ status: xhr.status, data })
    })

    xhr.addEventListener('error', () => {
      cleanup()
      reject(new ApiError(0, 'Unable to reach the server. Please check that the API is running.'))
    })

    xhr.addEventListener('abort', () => {
      cleanup()
      reject(new DOMException('Upload canceled', 'AbortError'))
    })

    xhr.send(formData)
  })
}

export async function uploadFileWithProgress(
  file: File,
  options: UploadProgressOptions = {},
): Promise<UploadedFile> {
  let result = await sendMultipartUpload(file, options)

  if (result.status === 401) {
    const refreshed = await tryRefreshSession()
    if (refreshed) {
      result = await sendMultipartUpload(file, options)
    }
  }

  if (result.status < 200 || result.status >= 300) {
    throw new ApiError(
      result.status,
      extractErrorMessage(result.data, `Upload failed (${result.status})`),
    )
  }

  return result.data as UploadedFile
}
