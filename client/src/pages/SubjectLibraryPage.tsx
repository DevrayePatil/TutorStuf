import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Badge, Button, ButtonLink, Card, Icon, Input, Skeleton } from '../components/ui'
import { useLibrary } from '../context/useLibrary'
import { ApiError } from '../lib/api'
import { listBooks } from '../lib/booksApi'
import type { BookSummary } from '../types/books'
import { formatUploadedDate } from '../types/files'

export function SubjectLibraryPage() {
  const { selectedBookIds, toggleBook } = useLibrary()
  const [books, setBooks] = useState<BookSummary[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void listBooks(controller.signal)
      .then((items) => {
        setBooks(items)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof ApiError ? err.message : 'Unable to load your books.')
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  const myBooks = useMemo(
    () => books.filter((book) => selectedBookIds.has(book.id)),
    [books, selectedBookIds],
  )

  const filteredBooks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return myBooks
    return myBooks.filter(
      (book) =>
        book.title.toLowerCase().includes(query) ||
        (book.author?.toLowerCase().includes(query) ?? false) ||
        (book.subject?.toLowerCase().includes(query) ?? false),
    )
  }, [myBooks, searchQuery])

  return (
    <div className="flex flex-col gap-gutter-xl">
      <header className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg md:flex-row md:items-end">
        <div className="flex max-w-prose flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-on-surface">My learning</h1>
          <p className="text-pretty font-body text-body-lg text-on-surface-variant">
            Books you selected from the Library for quick access to chapters and concepts.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-gutter-sm">
          <Badge variant="success" icon="bookmark_added" iconSize="text-[16px]" className="py-gutter-sm">
            <span className="font-metric tabular-nums">
              {myBooks.length} {myBooks.length === 1 ? 'book' : 'books'}
            </span>
          </Badge>
          <ButtonLink to="/" variant="secondary" size="md">
            <Icon name="menu_book" className="text-[18px]" />
            <span>Browse Library</span>
          </ButtonLink>
        </div>
      </header>

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-gutter-sm rounded-md border border-error/25 bg-error-container px-gutter-md py-gutter-sm font-body text-body-md text-on-error-container"
        >
          <Icon name="error" className="shrink-0 text-[18px]" />
          <span>{error}</span>
        </div>
      ) : null}

      {myBooks.length > 0 ? (
        <div className="relative w-full sm:w-80">
          <label htmlFor="my-learning-search" className="sr-only">
            Search your books
          </label>
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-on-surface-variant">
            <Icon name="search" className="text-[18px]" />
          </span>
          <Input
            id="my-learning-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search your books..."
            className="pl-10"
          />
        </div>
      ) : null}

      {isLoading ? (
        <ul
          aria-busy="true"
          aria-label="Loading your books"
          className="grid grid-cols-1 gap-gutter-lg md:grid-cols-2"
        >
          {[0, 1].map((idx) => (
            <li key={idx}>
              <Card padding="lg" className="flex h-full flex-col justify-between gap-gutter-md">
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm">
                    <Skeleton className="h-10 w-10 shrink-0 rounded-md" />
                    <div className="flex flex-1 flex-col gap-gutter-xs">
                      <Skeleton className="h-5 w-3/5" />
                      <Skeleton className="h-3.5 w-2/5" />
                    </div>
                  </div>
                  <div className="flex gap-gutter-md">
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-3.5 w-20" />
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-surface-container pt-gutter-sm">
                  <Skeleton className="h-8 w-32 rounded-md" />
                  <Skeleton className="h-8 w-20 rounded-md" />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : myBooks.length === 0 ? (
        <Card variant="tonal" padding="xl" as="div" className="flex flex-col items-center gap-gutter-sm text-center">
          <Icon name="bookmark_add" className="text-[32px] text-on-surface-variant" />
          <h2 className="font-headline text-title-lg text-on-surface">No books selected yet</h2>
          <p className="max-w-md font-body text-body-md text-on-surface-variant">
            Go to the Library and click &ldquo;Add to My learning&rdquo; on any book to see it here.
          </p>
          <ButtonLink to="/" variant="primary" size="md" className="mt-gutter-xs">
            <Icon name="menu_book" className="text-[18px]" />
            <span>Browse Library</span>
          </ButtonLink>
        </Card>
      ) : filteredBooks.length === 0 ? (
        <Card variant="tonal" padding="xl" as="div" className="flex flex-col items-center gap-gutter-sm text-center">
          <Icon name="search_off" className="text-[32px] text-on-surface-variant" />
          <h2 className="font-headline text-title-lg text-on-surface">No matching books</h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Try clearing your search term to see all your selected books.
          </p>
          <Button
            variant="secondary"
            size="md"
            className="mt-gutter-xs"
            onClick={() => setSearchQuery('')}
          >
            Clear search
          </Button>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-gutter-lg md:grid-cols-2">
          {filteredBooks.map((book) => (
            <li key={book.id}>
              <Card padding="lg" className="flex h-full flex-col justify-between gap-gutter-md">
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex min-w-0 items-center gap-gutter-sm">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-variant text-primary">
                      <Icon name="menu_book" className="text-[22px]" />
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
                        {formatUploadedDate(book.created_at)}
                      </span>
                    </div>
                  </div>

                  {book.chapter_count > 0 ? (
                    <div className="flex flex-wrap gap-gutter-md font-metric text-label-sm tabular-nums text-on-surface-variant">
                      <span>{book.page_count} pages</span>
                      <span>{book.chapter_count} chapters</span>
                      {book.concept_count > 0 ? <span>{book.concept_count} concepts</span> : null}
                    </div>
                  ) : (
                    <p className="font-body text-body-md text-on-surface-variant">
                      Being prepared — check back shortly.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-surface-container pt-gutter-sm">
                  <ButtonLink to={`/books/${book.id}`} variant="soft" size="sm">
                    <Icon name="menu_book" className="text-[16px]" />
                    <span>Open chapters</span>
                  </ButtonLink>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleBook(book.id)}
                    className="text-on-surface-variant hover:text-error"
                  >
                    <Icon name="bookmark_remove" className="text-[18px]" />
                    <span>Remove</span>
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
