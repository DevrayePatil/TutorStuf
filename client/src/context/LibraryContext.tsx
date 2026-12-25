import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { LibraryContext } from './libraryContextDef'
import { useAuth } from './useAuth'

function getStorageKey(userId: string | undefined): string {
  return `tutorstuf_my_learning_${userId ?? 'guest'}`
}

function readStoredIds(storageKey: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return new Set()
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((item): item is string => typeof item === 'string'))
  } catch {
    return new Set()
  }
}

function writeStoredIds(storageKey: string, ids: Set<string>): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify([...ids]))
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

function ScopedLibraryProvider({
  storageKey,
  children,
}: {
  storageKey: string
  children: ReactNode
}) {
  const [selectedBookIds, setSelectedBookIds] = useState<Set<string>>(() =>
    readStoredIds(storageKey),
  )

  const toggleBook = useCallback(
    (bookId: string) => {
      setSelectedBookIds((prev) => {
        const next = new Set(prev)
        if (next.has(bookId)) {
          next.delete(bookId)
        } else {
          next.add(bookId)
        }
        writeStoredIds(storageKey, next)
        return next
      })
    },
    [storageKey],
  )

  const isInMyLearning = useCallback(
    (bookId: string) => selectedBookIds.has(bookId),
    [selectedBookIds],
  )

  const value = useMemo(
    () => ({
      selectedBookIds,
      toggleBook,
      isInMyLearning,
      selectedCount: selectedBookIds.size,
    }),
    [selectedBookIds, toggleBook, isInMyLearning],
  )

  return <LibraryContext value={value}>{children}</LibraryContext>
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const storageKey = getStorageKey(user?.id)
  return (
    <ScopedLibraryProvider key={storageKey} storageKey={storageKey}>
      {children}
    </ScopedLibraryProvider>
  )
}
