import type {
  AssessmentAttempt,
  BookArtifact,
  BookAsset,
  BookChunkSearchResult,
  BookDetail,
  BookSummary,
  ChapterAssessmentRequest,
  ChapterAssessmentResponse,
  ChapterDetail,
  CompletedAssessmentItem,
  TutorMessageRecord,
  TutorRequest,
  TutorResponse,
} from '../types/books'
import { ApiError, apiRequest, extractErrorMessage, tryRefreshSession } from './api'

export interface UploadBookInput {
  file: File
  title?: string
  author?: string
  subject?: string
  onProgress?: (percent: number) => void
  signal?: AbortSignal
}

function sendBookUpload(input: UploadBookInput): Promise<{ status: number; data: unknown }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const formData = new FormData()
    formData.append('file', input.file)
    if (input.title?.trim()) formData.append('title', input.title.trim())
    if (input.author?.trim()) formData.append('author', input.author.trim())
    if (input.subject?.trim()) formData.append('subject', input.subject.trim())

    const onAbort = () => {
      xhr.abort()
    }

    const cleanup = () => {
      if (input.signal) {
        input.signal.removeEventListener('abort', onAbort)
      }
    }

    if (input.signal) {
      if (input.signal.aborted) {
        reject(new DOMException('Upload canceled', 'AbortError'))
        return
      }
      input.signal.addEventListener('abort', onAbort, { once: true })
    }

    xhr.open('POST', '/api/books')
    xhr.withCredentials = true

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && input.onProgress) {
        const percent = Math.round((event.loaded / event.total) * 100)
        input.onProgress(Math.min(100, Math.max(0, percent)))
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

export async function uploadBookWithProgress(input: UploadBookInput): Promise<BookDetail> {
  let result = await sendBookUpload(input)

  if (result.status === 401) {
    const refreshed = await tryRefreshSession()
    if (refreshed) {
      result = await sendBookUpload(input)
    }
  }

  if (result.status < 200 || result.status >= 300) {
    throw new ApiError(
      result.status,
      extractErrorMessage(result.data, `Book upload failed (${result.status})`),
    )
  }

  return result.data as BookDetail
}

export async function listBooks(signal?: AbortSignal): Promise<BookSummary[]> {
  return apiRequest<BookSummary[]>('/api/books', {
    method: 'GET',
    signal,
  })
}

export async function getBookDetail(bookId: string, signal?: AbortSignal): Promise<BookDetail> {
  return apiRequest<BookDetail>(`/api/books/${encodeURIComponent(bookId)}`, {
    method: 'GET',
    signal,
  })
}

export async function getChapterDetail(
  bookId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<ChapterDetail> {
  return apiRequest<ChapterDetail>(
    `/api/books/${encodeURIComponent(bookId)}/chapters/${encodeURIComponent(chapterId)}`,
    { method: 'GET', signal },
  )
}

export async function reprocessBook(bookId: string): Promise<BookSummary> {
  return apiRequest<BookSummary>(`/api/books/${encodeURIComponent(bookId)}/reprocess`, {
    method: 'POST',
  })
}

export async function deleteBook(bookId: string): Promise<void> {
  return apiRequest<void>(`/api/books/${encodeURIComponent(bookId)}`, {
    method: 'DELETE',
  })
}

export async function listBookArtifacts(
  bookId: string,
  signal?: AbortSignal,
): Promise<BookArtifact[]> {
  return apiRequest<BookArtifact[]>(`/api/books/${encodeURIComponent(bookId)}/artifacts`, {
    method: 'GET',
    signal,
  })
}

export function getBookArtifactUrl(bookId: string, artifactType: string): string {
  return `/api/books/${encodeURIComponent(bookId)}/artifacts/${encodeURIComponent(artifactType)}`
}

export async function listBookAssets(
  bookId: string,
  signal?: AbortSignal,
): Promise<BookAsset[]> {
  return apiRequest<BookAsset[]>(`/api/books/${encodeURIComponent(bookId)}/assets`, {
    method: 'GET',
    signal,
  })
}

export async function triggerBookFormatting(
  bookId: string,
  mode: 'auto' | 'always' = 'auto',
): Promise<{ status: string; book_id: string; mode: string }> {
  return apiRequest<{ status: string; book_id: string; mode: string }>(
    `/api/books/${encodeURIComponent(bookId)}/format?mode=${encodeURIComponent(mode)}`,
    { method: 'POST' },
  )
}

export async function searchBookChunks(
  bookId: string,
  query: string,
  options: { chapterId?: string; limit?: number; signal?: AbortSignal } = {},
): Promise<BookChunkSearchResult[]> {
  const params = new URLSearchParams({ q: query })
  if (options.chapterId) params.set('chapter_id', options.chapterId)
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  return apiRequest<BookChunkSearchResult[]>(
    `/api/books/${encodeURIComponent(bookId)}/search?${params.toString()}`,
    { method: 'GET', signal: options.signal },
  )
}

export async function listTutorMessages(
  bookId: string,
  chapterId?: string | null,
  signal?: AbortSignal,
): Promise<TutorMessageRecord[]> {
  const params = new URLSearchParams()
  if (chapterId) params.set('chapter_id', chapterId)
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return apiRequest<TutorMessageRecord[]>(
    `/api/books/${encodeURIComponent(bookId)}/tutor/messages${suffix}`,
    { method: 'GET', signal },
  )
}

export async function clearTutorMessages(
  bookId: string,
  chapterId?: string | null,
): Promise<void> {
  const params = new URLSearchParams()
  if (chapterId) params.set('chapter_id', chapterId)
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return apiRequest<void>(
    `/api/books/${encodeURIComponent(bookId)}/tutor/messages${suffix}`,
    { method: 'DELETE' },
  )
}

export async function askBookTutor(
  bookId: string,
  payload: TutorRequest,
  signal?: AbortSignal,
): Promise<TutorResponse> {
  return apiRequest<TutorResponse>(
    `/api/books/${encodeURIComponent(bookId)}/tutor`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    },
    { timeoutMs: 60_000 },
  )
}

export async function getSavedChapterAssessment(
  bookId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<ChapterAssessmentResponse | null> {
  return apiRequest<ChapterAssessmentResponse | null>(
    `/api/books/${encodeURIComponent(bookId)}/chapters/${encodeURIComponent(chapterId)}/assessment`,
    { method: 'GET', signal },
  )
}

export async function generateChapterAssessment(
  bookId: string,
  chapterId: string,
  payload: ChapterAssessmentRequest = { question_count: 6 },
  signal?: AbortSignal,
): Promise<ChapterAssessmentResponse> {
  return apiRequest<ChapterAssessmentResponse>(
    `/api/books/${encodeURIComponent(bookId)}/chapters/${encodeURIComponent(chapterId)}/assessment`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    },
    { timeoutMs: 60_000 },
  )
}

export async function submitChapterAssessmentAttempt(
  bookId: string,
  chapterId: string,
  assessmentId: string,
  answers: Record<string, number>,
): Promise<AssessmentAttempt> {
  return apiRequest<AssessmentAttempt>(
    `/api/books/${encodeURIComponent(bookId)}/chapters/${encodeURIComponent(chapterId)}/assessment/${encodeURIComponent(assessmentId)}/attempts`,
    {
      method: 'POST',
      body: JSON.stringify({ answers }),
    },
  )
}

export async function listCompletedAssessments(
  signal?: AbortSignal,
): Promise<CompletedAssessmentItem[]> {
  return apiRequest<CompletedAssessmentItem[]>('/api/assessments/completed', {
    method: 'GET',
    signal,
  })
}

export async function getAssessmentById(
  assessmentId: string,
  signal?: AbortSignal,
): Promise<ChapterAssessmentResponse> {
  return apiRequest<ChapterAssessmentResponse>(
    `/api/assessments/${encodeURIComponent(assessmentId)}`,
    { method: 'GET', signal },
  )
}
