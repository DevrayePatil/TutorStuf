import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { UploadBookModal } from '../components/books/UploadBookModal'
import { Badge, Button, ButtonLink, Card, Icon, ProgressBar, Skeleton } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { useLibrary } from '../context/useLibrary'
import { ApiError } from '../lib/api'
import { deleteBook, listBooks } from '../lib/booksApi'
import {
  BOOK_STATUS_LABELS,
  getBookStatusBadgeVariant,
  isTerminalBookStatus,
} from '../types/books'
import type { BookSummary } from '../types/books'
import { formatFileSize, formatUploadedDate } from '../types/files'

export function BooksPage() {
  const { user } = useAuth()
  const { isInMyLearning, addBook } = useLibrary()
  const isAdmin = user?.role === 'admin'

  const [books, setBooks] = useState<BookSummary[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [uploadModalOpen, setUploadModalOpen] = useState(false)

  const refreshBooks = useCallback(async (signal?: AbortSignal) => {
    try {
      const items = await listBooks(signal)
      setBooks(items)
      setError(null)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setError(err instanceof ApiError ? err.message : 'Unable to load library books.')
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void listBooks(controller.signal)
      .then((items) => {
        setBooks(items)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof ApiError ? err.message : 'Unable to load library books.')
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  // Poll while any book is still processing
  const hasProcessingBook = books.some((book) => !isTerminalBookStatus(book.status))
  useEffect(() => {
    if (!hasProcessingBook) return
    const controller = new AbortController()
    const timer = window.setInterval(() => {
      void refreshBooks(controller.signal)
    }, 1500)
    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [hasProcessingBook, refreshBooks])

  async function handleDeleteBook(book: BookSummary) {
    setDeletingId(book.id)
    setError(null)
    try {
      await deleteBook(book.id)
      setBooks((prev) => prev.filter((item) => item.id !== book.id))
      setConfirmDeleteId(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Could not delete "${book.title}".`)
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-gutter-xl">
      <header className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg md:flex-row md:items-end">
        <div className="flex max-w-prose flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-on-surface">Library</h1>
          <p className="text-pretty font-body text-body-lg text-on-surface-variant">
            {isAdmin
              ? 'Upload and manage books extracted into chapters, concepts, and searchable content.'
              : 'Browse uploaded books and read chapters and concepts directly on TutorStuf.'}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-gutter-sm">
          <Badge variant="success" icon="menu_book" iconSize="text-[16px]" className="py-gutter-sm">
            <span className="font-metric tabular-nums">
              {books.length} {books.length === 1 ? 'book' : 'books'}
            </span>
          </Badge>

          {isAdmin ? (
            <Button variant="primary" size="md" onClick={() => setUploadModalOpen(true)}>
              <Icon name="upload_file" className="text-[18px]" />
              <span>Upload PDF book</span>
            </Button>
          ) : null}
        </div>
      </header>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-md border border-error/25 bg-error-container px-gutter-md py-gutter-sm font-body text-body-md text-on-error-container"
        >
          <div className="flex items-center gap-gutter-sm">
            <Icon name="error" className="shrink-0 text-[18px]" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void refreshBooks()}>
            Retry
          </Button>
        </div>
      ) : null}

      {isLoading ? (
        <ul
          aria-busy="true"
          aria-label="Loading library books"
          className="grid grid-cols-1 gap-gutter-lg md:grid-cols-2"
        >
          {[0, 1, 2, 3].map((idx) => (
            <li key={idx}>
              <Card padding="lg" className="flex h-full flex-col justify-between gap-gutter-md">
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex min-w-0 flex-1 items-center gap-gutter-sm">
                      <Skeleton className="h-10 w-10 shrink-0 rounded-md" />
                      <div className="flex flex-1 flex-col gap-gutter-xs">
                        <Skeleton className="h-5 w-3/5" />
                        <Skeleton className="h-3.5 w-2/5" />
                      </div>
                    </div>
                    <Skeleton className="h-6 w-16 shrink-0 rounded-full" />
                  </div>
                  <div className="flex gap-gutter-md">
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-3.5 w-20" />
                    <Skeleton className="h-3.5 w-20" />
                  </div>
                </div>
                <div className="flex items-center gap-gutter-sm border-t border-surface-container pt-gutter-sm">
                  <Skeleton className="h-8 w-32 rounded-md" />
                  <Skeleton className="h-8 w-36 rounded-md" />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : books.length === 0 ? (
        <Card variant="tonal" padding="xl" as="div" className="flex flex-col items-center gap-gutter-sm text-center">
          <Icon name="menu_book" className="text-[32px] text-on-surface-variant" />
          <h2 className="font-headline text-title-lg text-on-surface">
            No books in the library yet
          </h2>
          <p className="max-w-md font-body text-body-md text-on-surface-variant">
            {isAdmin
              ? 'Upload your first book to extract chapters and concepts for learners.'
              : 'No books have been uploaded yet. Check back soon.'}
          </p>
          {isAdmin ? (
            <Button
              variant="primary"
              size="md"
              className="mt-gutter-xs"
              onClick={() => setUploadModalOpen(true)}
            >
              <Icon name="upload_file" className="text-[18px]" />
              <span>Upload first PDF book</span>
            </Button>
          ) : null}
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-gutter-lg md:grid-cols-2">
          {books.map((book) => {
            const isProcessing = !isTerminalBookStatus(book.status)
            const isConfirming = confirmDeleteId === book.id
            const isDeleting = deletingId === book.id

            return (
              <li key={book.id}>
                <Card padding="lg" className="flex h-full flex-col justify-between gap-gutter-md">
                  <div className="flex flex-col gap-gutter-sm">
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex min-w-0 items-center gap-gutter-sm">
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-variant text-primary">
                          <Icon name="picture_as_pdf" className="text-[22px]" />
                        </span>
                        <div className="flex min-w-0 flex-col">
                          <h2 className="truncate font-headline text-title-lg text-on-surface">
                            <Link
                              to={`/books/${book.id}`}
                              className="hover:text-primary hover:underline"
                            >
                              {book.title}
                            </Link>
                          </h2>
                          <span className="truncate font-body text-label-sm text-on-surface-variant">
                            {book.author ? `${book.author} · ` : ''}
                            {book.subject ? `${book.subject} · ` : ''}
                            {isAdmin ? `${formatFileSize(book.size_bytes)} · ` : ''}
                            {formatUploadedDate(book.created_at)}
                          </span>
                        </div>
                      </div>

                      {isAdmin ? (
                        <Badge
                          variant={getBookStatusBadgeVariant(book.status)}
                          className="shrink-0"
                        >
                          {BOOK_STATUS_LABELS[book.status]}
                        </Badge>
                      ) : isProcessing && book.chapter_count === 0 ? (
                        <Badge variant="neutral" className="shrink-0">
                          Preparing
                        </Badge>
                      ) : null}
                    </div>

                    {isProcessing && (isAdmin || book.chapter_count === 0) ? (
                      isAdmin ? (
                        <div className="flex flex-col gap-gutter-xs rounded-md bg-surface-container-low p-gutter-sm">
                          <div className="flex items-center justify-between gap-gutter-sm font-body text-label-sm">
                            <span className="truncate text-on-surface-variant">
                              {book.status_message}
                            </span>
                            <span className="font-metric tabular-nums text-primary">
                              {book.progress_percent}%
                            </span>
                          </div>
                          <ProgressBar
                            value={book.progress_percent}
                            label={`${book.title} ingestion progress`}
                            tone="accent"
                          />
                        </div>
                      ) : (
                        <p className="font-body text-body-md text-on-surface-variant">
                          Being prepared — check back shortly.
                        </p>
                      )
                    ) : (
                      <div className="flex flex-wrap gap-gutter-md font-metric text-label-sm tabular-nums text-on-surface-variant">
                        <span>{book.page_count} pages</span>
                        <span>{book.chapter_count} chapters</span>
                        {isAdmin || book.concept_count > 0 ? (
                          <span>{book.concept_count} concepts</span>
                        ) : null}
                        {isAdmin ? <span>{book.chunk_count} chunks</span> : null}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-surface-container pt-gutter-sm">
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <ButtonLink to={`/books/${book.id}`} variant="soft" size="sm">
                        <Icon name="menu_book" className="text-[16px]" />
                        <span>
                          {isProcessing && isAdmin ? 'View live progress' : 'Open chapters'}
                        </span>
                      </ButtonLink>

                      {!isAdmin ? (
                        isInMyLearning(book.id) ? (
                          <Badge variant="success" icon="bookmark_added" iconSize="text-[15px]">
                            In My learning
                          </Badge>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => void addBook(book.id)}
                          >
                            <Icon name="bookmark_add" className="text-[16px]" />
                            <span>Add to My learning</span>
                          </Button>
                        )
                      ) : null}
                    </div>

                    {isAdmin ? (
                      isConfirming ? (
                        <div className="flex items-center gap-gutter-xs">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteBook(book)}
                            className="inline-flex cursor-pointer items-center gap-gutter-xs rounded-md bg-error px-gutter-md py-gutter-xs font-body text-label-sm font-semibold text-on-error hover:opacity-90 disabled:opacity-60"
                          >
                            <Icon name="delete" className="text-[16px]" />
                            <span>{isDeleting ? 'Deleting...' : 'Confirm delete'}</span>
                          </button>
                        </div>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(book.id)}
                          className="text-on-surface-variant hover:text-error"
                        >
                          <Icon name="delete" className="text-[18px]" />
                          <span>Delete</span>
                        </Button>
                      )
                    ) : null}
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      {isAdmin ? (
        <UploadBookModal
          open={uploadModalOpen}
          onClose={() => setUploadModalOpen(false)}
          onUploaded={(created) => {
            setBooks((prev) => [created, ...prev.filter((b) => b.id !== created.id)])
          }}
        />
      ) : null}
    </div>
  )
}
