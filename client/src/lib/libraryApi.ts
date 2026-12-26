import { apiRequest } from './api'

export interface UserLibraryResponse {
  book_ids: string[]
}

export async function getMyLibrary(signal?: AbortSignal): Promise<string[]> {
  const data = await apiRequest<UserLibraryResponse>('/api/library', {
    method: 'GET',
    signal,
  })
  return data.book_ids
}

export async function addBookToLibrary(bookId: string): Promise<string[]> {
  const data = await apiRequest<UserLibraryResponse>(
    `/api/library/${encodeURIComponent(bookId)}`,
    { method: 'POST' },
  )
  return data.book_ids
}

export async function removeBookFromLibrary(bookId: string): Promise<string[]> {
  const data = await apiRequest<UserLibraryResponse>(
    `/api/library/${encodeURIComponent(bookId)}`,
    { method: 'DELETE' },
  )
  return data.book_ids
}
