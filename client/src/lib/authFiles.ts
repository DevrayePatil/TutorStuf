import { useEffect, useState } from 'react'
import { ApiError, apiClient } from './api'

async function fetchAuthorizedBlob(url: string, signal?: AbortSignal): Promise<Blob> {
  const response = await apiClient.get<Blob>(url, {
    responseType: 'blob',
    signal,
    timeout: 60_000,
  })
  return response.data
}

export async function downloadAuthorizedFile(url: string, filename: string): Promise<void> {
  const blob = await fetchAuthorizedBlob(url)
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000)
}

export async function openAuthorizedFileInNewTab(url: string): Promise<void> {
  // Open immediately within the user gesture so popup blockers allow it.
  const tab = window.open('', '_blank', 'noopener,noreferrer')
  try {
    const blob = await fetchAuthorizedBlob(url)
    const objectUrl = URL.createObjectURL(blob)
    if (tab && !tab.closed) {
      tab.location.href = objectUrl
    } else {
      window.open(objectUrl, '_blank', 'noopener,noreferrer')
    }
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
  } catch (error) {
    if (tab && !tab.closed) {
      tab.close()
    }
    throw error
  }
}

interface BlobState {
  url: string | null
  blobUrl: string | null
  error: string | null
}

export function useAuthorizedBlobUrl(url: string | null): {
  blobUrl: string | null
  isLoading: boolean
  error: string | null
} {
  const [state, setState] = useState<BlobState>({
    url: null,
    blobUrl: null,
    error: null,
  })

  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    let createdObjectUrl: string | null = null

    void fetchAuthorizedBlob(url, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return
        createdObjectUrl = URL.createObjectURL(blob)
        setState({ url, blobUrl: createdObjectUrl, error: null })
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (controller.signal.aborted) return
        setState({
          url,
          blobUrl: null,
          error: err instanceof ApiError ? err.message : 'Unable to load file preview.',
        })
      })

    return () => {
      controller.abort()
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl)
      }
    }
  }, [url])

  if (!url) {
    return { blobUrl: null, isLoading: false, error: null }
  }
  if (state.url !== url) {
    return { blobUrl: null, isLoading: true, error: null }
  }
  return { blobUrl: state.blobUrl, isLoading: false, error: state.error }
}
