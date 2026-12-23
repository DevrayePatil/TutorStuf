import { createContext } from 'react'

export interface LibraryContextValue {
  libraryIds: Set<string>
  toggleSubject: (subjectId: string) => void
  isInLibrary: (subjectId: string) => boolean
  libraryCount: number
}

export const LibraryContext = createContext<LibraryContextValue | null>(null)
