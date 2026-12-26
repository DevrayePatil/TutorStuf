import type { UploadedFile } from '../types/files'
import { apiClient, apiRequest, resolveApiUrl } from './api'

export interface UploadProgressOptions {
  onProgress?: (percent: number) => void
  signal?: AbortSignal
}

export function getFileContentUrl(fileId: string, inline = false): string {
  const base = `/api/files/${encodeURIComponent(fileId)}/content`
  return resolveApiUrl(inline ? `${base}?inline=true` : base)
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

export async function uploadFileWithProgress(
  file: File,
  { onProgress, signal }: UploadProgressOptions = {},
): Promise<UploadedFile> {
  const formData = new FormData()
  formData.append('file', file)

  const response = await apiClient.post<UploadedFile>('/api/files', formData, {
    signal,
    timeout: 0,
    onUploadProgress: (event) => {
      if (event.total && onProgress) {
        const percent = Math.round((event.loaded / event.total) * 100)
        onProgress(Math.min(100, Math.max(0, percent)))
      }
    },
  })

  return response.data
}
