import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  addBookToLibrary,
  getMyLibrary,
  removeBookFromLibrary,
} from '../lib/libraryApi'
import { LibraryContext } from './libraryContextDef'
import { useAuth } from './useAuth'

function ScopedLibraryProvider({
  enabled,
  children,
}: {
  enabled: boolean
  children: ReactNode
}) {
  const [selectedBookIds, setSelectedBookIds] = useState<Set<string>>(() => new Set())
  const [isLoading, setIsLoading] = useState<boolean>(enabled)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    void getMyLibrary(controller.signal)
      .then((bookIds) => {
        setSelectedBookIds(new Set(bookIds))
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setSelectedBookIds(new Set())
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      })
    return () => controller.abort()
  }, [enabled])

  const addBook = useCallback(async (bookId: string) => {
    if (!enabled) return
    setSelectedBookIds((prev) => {
      const next = new Set(prev)
      next.add(bookId)
      return next
    })
    try {
      const updated = await addBookToLibrary(bookId)
      setSelectedBookIds(new Set(updated))
    } catch {
      const latest = await getMyLibrary().catch(() => null)
      if (latest) setSelectedBookIds(new Set(latest))
    }
  }, [enabled])

  const removeBook = useCallback(async (bookId: string) => {
    if (!enabled) return
    setSelectedBookIds((prev) => {
      const next = new Set(prev)
      next.delete(bookId)
      return next
    })
    try {
      const updated = await removeBookFromLibrary(bookId)
      setSelectedBookIds(new Set(updated))
    } catch {
      const latest = await getMyLibrary().catch(() => null)
      if (latest) setSelectedBookIds(new Set(latest))
    }
  }, [enabled])

  const toggleBook = useCallback(
    (bookId: string) => {
      if (selectedBookIds.has(bookId)) {
        void removeBook(bookId)
      } else {
        void addBook(bookId)
      }
    },
    [selectedBookIds, addBook, removeBook],
  )

  const isInMyLearning = useCallback(
    (bookId: string) => selectedBookIds.has(bookId),
    [selectedBookIds],
  )

  const value = useMemo(
    () => ({
      selectedBookIds,
      isLoading,
      addBook,
      removeBook,
      toggleBook,
      isInMyLearning,
      selectedCount: selectedBookIds.size,
    }),
    [selectedBookIds, isLoading, addBook, removeBook, toggleBook, isInMyLearning],
  )

  return <LibraryContext value={value}>{children}</LibraryContext>
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return (
    <ScopedLibraryProvider key={user?.id ?? 'guest'} enabled={Boolean(user)}>
      {children}
    </ScopedLibraryProvider>
  )
}
