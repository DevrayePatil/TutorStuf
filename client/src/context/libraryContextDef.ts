import { createContext } from 'react'

export interface LibraryContextValue {
  selectedBookIds: Set<string>
  toggleBook: (bookId: string) => void
  isInMyLearning: (bookId: string) => boolean
  selectedCount: number
}

export const LibraryContext = createContext<LibraryContextValue | null>(null)
