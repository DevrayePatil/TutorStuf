import { createContext } from 'react'

export interface LibraryContextValue {
  selectedBookIds: Set<string>
  isLoading: boolean
  addBook: (bookId: string) => Promise<void>
  removeBook: (bookId: string) => Promise<void>
  toggleBook: (bookId: string) => void
  isInMyLearning: (bookId: string) => boolean
  selectedCount: number
}

export const LibraryContext = createContext<LibraryContextValue | null>(null)
