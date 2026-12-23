import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { SUBJECTS } from '../data/learningData'
import { LibraryContext } from './libraryContextDef'

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [libraryIds, setLibraryIds] = useState<Set<string>>(
    () => new Set(SUBJECTS.filter((s) => s.defaultInLibrary).map((s) => s.id)),
  )

  const toggleSubject = useCallback((subjectId: string) => {
    setLibraryIds((prev) => {
      const next = new Set(prev)
      if (next.has(subjectId)) {
        next.delete(subjectId)
      } else {
        next.add(subjectId)
      }
      return next
    })
  }, [])

  const isInLibrary = useCallback(
    (subjectId: string) => libraryIds.has(subjectId),
    [libraryIds],
  )

  const value = useMemo(
    () => ({
      libraryIds,
      toggleSubject,
      isInLibrary,
      libraryCount: libraryIds.size,
    }),
    [libraryIds, toggleSubject, isInLibrary],
  )

  return <LibraryContext value={value}>{children}</LibraryContext>
}
