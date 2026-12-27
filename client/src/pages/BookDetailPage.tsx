import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { BookTutorModal } from '../components/books/BookTutorModal'
import { ChapterAssessmentModal } from '../components/books/ChapterAssessmentModal'
import { ChapterPageReader } from '../components/books/ChapterPageReader'
import { IngestionProgressCard } from '../components/books/IngestionProgressCard'
import { MarkdownView } from '../components/books/MarkdownView'
import { Badge, Button, Card, Icon, Input, Skeleton, Tabs } from '../components/ui'
import type { TabOption } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { ApiError, resolveApiUrl } from '../lib/api'
import {
  downloadAuthorizedFile,
  openAuthorizedFileInNewTab,
  useAuthorizedBlobUrl,
} from '../lib/authFiles'
import {
  deleteBook,
  generateChapterAssessment,
  getBookArtifactUrl,
  getBookDetail,
  getChapterDetail,
  getSavedChapterAssessment,
  listBookArtifacts,
  listBookAssets,
  reprocessBook,
  searchBookChunks,
  submitChapterAssessmentAttempt,
  triggerBookFormatting,
} from '../lib/booksApi'
import { extractChapterSections } from '../lib/chapterSections'
import { getFileContentUrl } from '../lib/filesApi'
import { isTerminalBookStatus } from '../types/books'
import type {
  AssessmentAttempt,
  BookArtifact,
  BookAsset,
  BookChunkSearchResult,
  BookDetail,
  ChapterAssessmentResponse,
  ChapterDetail,
} from '../types/books'
import { formatFileSize } from '../types/files'

function AuthorizedAssetItem({ asset }: { asset: BookAsset }) {
  const assetUrl = resolveApiUrl(asset.url)
  const { blobUrl, isLoading } = useAuthorizedBlobUrl(assetUrl)

  return (
    <li className="overflow-hidden rounded-lg border border-outline-variant bg-surface-container-low">
      <button
        type="button"
        onClick={() => void openAuthorizedFileInNewTab(assetUrl)}
        className="block w-full cursor-pointer bg-surface-container-lowest p-gutter-xs"
      >
        {blobUrl ? (
          <img
            src={blobUrl}
            alt={asset.caption ?? `Figure on page ${asset.page_number}`}
            loading="lazy"
            className="h-28 w-full object-contain"
          />
        ) : (
          <div className="flex h-28 w-full items-center justify-center font-body text-label-sm text-on-surface-variant">
            {isLoading ? 'Loading figure...' : 'Preview unavailable'}
          </div>
        )}
      </button>
      <div className="p-gutter-xs font-body text-label-sm text-on-surface-variant">
        <span className="font-metric tabular-nums">p. {asset.page_number}</span>
        {asset.caption ? ` · ${asset.caption}` : ''}
      </div>
    </li>
  )
}

export function BookDetailPage() {
  const { bookId } = useParams<{ bookId: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'

  const [book, setBook] = useState<BookDetail | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showPdf, setShowPdf] = useState(false)
  const [pdfPage, setPdfPage] = useState<number>(1)
  const [isReprocessing, setIsReprocessing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [tutorOpen, setTutorOpen] = useState(false)
  const [assessmentOpen, setAssessmentOpen] = useState(false)
  const [assessmentsByChapter, setAssessmentsByChapter] = useState<
    Record<string, ChapterAssessmentResponse | null>
  >({})
  const [isGeneratingAssessment, setIsGeneratingAssessment] = useState(false)
  const [assessmentError, setAssessmentError] = useState<string | null>(null)
  const [readerPageByKey, setReaderPageByKey] = useState<Record<string, number>>({})

  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null)
  const [chapterFilter, setChapterFilter] = useState('')
  const [mobileChaptersOpen, setMobileChaptersOpen] = useState(false)
  const [chapterTab, setChapterTab] = useState<
    Record<string, 'ai' | 'parser' | 'raw' | 'concepts'>
  >({})
  const [chapterDetails, setChapterDetails] = useState<Record<string, ChapterDetail>>({})
  const [chapterErrors, setChapterErrors] = useState<Record<string, string>>({})

  const [artifacts, setArtifacts] = useState<BookArtifact[]>([])
  const [assets, setAssets] = useState<BookAsset[]>([])
  const [isFormatting, setIsFormatting] = useState(false)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<BookChunkSearchResult[] | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)

  const pdfPreviewUrl = isAdmin && showPdf && book ? getFileContentUrl(book.file_id, true) : null
  const pdfPreview = useAuthorizedBlobUrl(pdfPreviewUrl)

  const loadBook = useCallback(async (id: string, signal?: AbortSignal) => {
    try {
      const data = await getBookDetail(id, signal)
      setBook(data)
      setError(null)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setError(err instanceof ApiError ? err.message : 'Unable to load book details.')
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false)
      }
    }
  }, [])

  // Initial fetch
  useEffect(() => {
    if (!bookId) return
    const controller = new AbortController()
    void getBookDetail(bookId, controller.signal)
      .then((data) => {
        setBook(data)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof ApiError ? err.message : 'Unable to load book details.')
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      })
    return () => controller.abort()
  }, [bookId])

  // Poll live status while book is still processing
  const status = book?.status
  useEffect(() => {
    if (!bookId || !status || isTerminalBookStatus(status)) return
    const controller = new AbortController()
    const timer = window.setInterval(() => {
      void loadBook(bookId, controller.signal)
    }, 1200)
    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [bookId, status, loadBook])

  // Load separate immutable artifacts and figure assets once ready (admin only).
  useEffect(() => {
    if (!isAdmin || !bookId || status !== 'ready') return
    const controller = new AbortController()
    void Promise.all([
      listBookArtifacts(bookId, controller.signal),
      listBookAssets(bookId, controller.signal),
    ])
      .then(([arts, asts]) => {
        setArtifacts(arts)
        setAssets(asts)
      })
      .catch(() => {
        // Non-fatal metadata fetch.
      })
    return () => controller.abort()
  }, [isAdmin, bookId, status, book?.updated_at])

  async function handleRunFormatting() {
    if (!bookId || isFormatting) return
    setIsFormatting(true)
    setError(null)
    try {
      await triggerBookFormatting(bookId, 'auto')
      setChapterDetails({})
      await loadBook(bookId)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start formatting pass.')
    } finally {
      setIsFormatting(false)
    }
  }

  const activeChapterId =
    selectedChapterId && book?.chapters.some((ch) => ch.id === selectedChapterId)
      ? selectedChapterId
      : (book?.chapters[0]?.id ?? null)

  // Fetch the active chapter details automatically when selected or auto-selected.
  useEffect(() => {
    if (!bookId || !activeChapterId || chapterDetails[activeChapterId] || chapterErrors[activeChapterId]) {
      return
    }
    const controller = new AbortController()
    void getChapterDetail(bookId, activeChapterId, controller.signal)
      .then((detail) => {
        setChapterDetails((prev) => ({ ...prev, [activeChapterId]: detail }))
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        const message =
          err instanceof ApiError ? err.message : 'Could not load chapter concepts.'
        setChapterErrors((prev) => ({ ...prev, [activeChapterId]: message }))
      })
    return () => controller.abort()
  }, [bookId, activeChapterId, chapterDetails, chapterErrors])

  // Load any previously saved assessment for the active chapter.
  useEffect(() => {
    if (!bookId || !activeChapterId || activeChapterId in assessmentsByChapter) {
      return
    }
    const controller = new AbortController()
    void getSavedChapterAssessment(bookId, activeChapterId, controller.signal)
      .then((saved) => {
        setAssessmentsByChapter((prev) => ({ ...prev, [activeChapterId]: saved }))
      })
      .catch(() => {
        // Non-fatal lookup; learner can still generate a new assessment.
      })
    return () => controller.abort()
  }, [bookId, activeChapterId, assessmentsByChapter])

  function handleSelectChapter(chapterId: string) {
    setSelectedChapterId(chapterId)
    setMobileChaptersOpen(false)
  }

  async function handleReprocess() {
    if (!bookId || isReprocessing) return
    setIsReprocessing(true)
    setError(null)
    setChapterDetails({})
    setChapterErrors({})
    setSelectedChapterId(null)
    setSearchResults(null)
    try {
      await reprocessBook(bookId)
      await loadBook(bookId)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not restart processing.')
    } finally {
      setIsReprocessing(false)
    }
  }

  async function handleDelete() {
    if (!bookId || isDeleting) return
    setIsDeleting(true)
    try {
      await deleteBook(bookId)
      navigate('/books', { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete book.')
      setIsDeleting(false)
    }
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!bookId || !searchQuery.trim() || isSearching) return
    setIsSearching(true)
    setSearchError(null)
    try {
      const results = await searchBookChunks(bookId, searchQuery.trim())
      setSearchResults(results)
    } catch (err) {
      setSearchError(
        err instanceof ApiError ? err.message : 'Semantic search failed.',
      )
      setSearchResults(null)
    } finally {
      setIsSearching(false)
    }
  }

  async function handleGenerateAssessment(chapterId: string, questionCount = 6) {
    if (!bookId || isGeneratingAssessment) return
    setAssessmentOpen(true)
    setAssessmentError(null)
    setIsGeneratingAssessment(true)
    try {
      const result = await generateChapterAssessment(bookId, chapterId, {
        question_count: questionCount,
      })
      setAssessmentsByChapter((prev) => ({ ...prev, [chapterId]: result }))
    } catch (err) {
      setAssessmentError(
        err instanceof ApiError
          ? err.message
          : 'Could not generate an assessment for this chapter.',
      )
    } finally {
      setIsGeneratingAssessment(false)
    }
  }

  async function handleSubmitAssessmentAttempt(
    assessment: ChapterAssessmentResponse,
    answers: Record<string, number>,
  ): Promise<AssessmentAttempt> {
    const attempt = await submitChapterAssessmentAttempt(
      assessment.book_id,
      assessment.chapter_id,
      assessment.id,
      answers,
    )
    setAssessmentsByChapter((prev) => {
      const current = prev[assessment.chapter_id]
      if (!current || current.id !== assessment.id) return prev
      return {
        ...prev,
        [assessment.chapter_id]: { ...current, latest_attempt: attempt },
      }
    })
    return attempt
  }

  function openPdfAtPage(pageNumber: number) {
    setPdfPage(pageNumber)
    setShowPdf(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const ARTIFACT_META: Record<
    string,
    { label: string; description: string; icon: string }
  > = {
    raw_text: {
      label: 'Raw text',
      description: 'Unmodified text layer',
      icon: 'notes',
    },
    parser_json: {
      label: 'Structured JSON',
      description: 'Metadata, outline & page stats',
      icon: 'data_object',
    },
    parser_markdown: {
      label: 'Parsed Markdown',
      description: 'Fast Markdown conversion',
      icon: 'article',
    },
    ai_markdown: {
      label: 'AI-formatted Markdown',
      description: 'Enhanced layout & tables',
      icon: 'auto_fix_high',
    },
  }

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label="Loading book details" className="flex flex-col gap-gutter-xl">
        <div className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-gutter-xs">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-44" />
          </div>
          <Skeleton className="h-10 w-36 rounded-md" />
        </div>
        <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
          <Card padding="md" className="flex flex-col gap-gutter-sm lg:col-span-3">
            <Skeleton className="h-5 w-24" />
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <Skeleton key={idx} className="h-10 w-full rounded-md" />
            ))}
          </Card>
          <Card padding="lg" className="flex flex-col gap-gutter-md lg:col-span-6">
            <Skeleton className="h-7 w-3/4" />
            <Skeleton className="h-9 w-full rounded-md" />
            <div className="flex flex-col gap-gutter-sm pt-gutter-sm">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          </Card>
          <div className="flex flex-col gap-gutter-md lg:col-span-3">
            <Card padding="md" className="flex flex-col gap-gutter-sm">
              <Skeleton className="h-5 w-32" />
              {[0, 1, 2, 3].map((idx) => (
                <Skeleton key={idx} className="h-8 w-full rounded-md" />
              ))}
            </Card>
            <Card variant="tonal" padding="md" className="flex flex-col gap-gutter-md">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-10 w-full rounded-md" />
            </Card>
          </div>
        </div>
      </div>
    )
  }

  if (!book) {
    return (
      <Card variant="tonal" padding="xl" as="div" className="flex flex-col items-center gap-gutter-sm text-center">
        <Icon name="error" className="text-[32px] text-error" />
        <h1 className="font-headline text-title-lg text-on-surface">
          {error ?? 'Book not found'}
        </h1>
        <Link to="/books" className="font-body text-label-lg text-primary hover:underline">
          Back to books
        </Link>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Header */}
      <header className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg lg:flex-row lg:items-end">
        <div className="flex max-w-prose flex-col gap-gutter-xs">
          <Link
            to="/"
            className="inline-flex w-fit items-center gap-gutter-xs font-body text-label-lg text-on-surface-variant transition-colors duration-[120ms] hover:text-primary"
          >
            <Icon name="arrow_back" className="text-[18px]" />
            <span>Back to library</span>
          </Link>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h1 className="font-headline text-headline-lg text-on-surface">{book.title}</h1>
            {book.subject ? <Badge variant="neutral">{book.subject}</Badge> : null}
          </div>
          <p className="font-body text-body-md tabular-nums text-on-surface-variant">
            {book.author ? `${book.author} · ` : ''}
            {isAdmin
              ? `${book.original_filename} · ${formatFileSize(book.size_bytes)}`
              : `${book.page_count} ${book.page_count === 1 ? 'page' : 'pages'} · ${book.chapter_count} ${book.chapter_count === 1 ? 'chapter' : 'chapters'}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {book.chapters.length > 0 ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => setTutorOpen(true)}
            >
              <Icon name="auto_awesome" className="text-[18px]" />
              <span>Ask AI Tutor</span>
            </Button>
          ) : null}

          {isAdmin ? (
            <>
              <Button
                variant={showPdf ? 'soft' : 'secondary'}
                size="md"
                onClick={() => setShowPdf((prev) => !prev)}
              >
                <Icon name="picture_as_pdf" className="text-[18px]" />
                <span>{showPdf ? 'Hide PDF' : 'Preview PDF'}</span>
              </Button>
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  void downloadAuthorizedFile(
                    getFileContentUrl(book.file_id, false),
                    book.original_filename,
                  ).catch((err: unknown) => {
                    setError(
                      err instanceof ApiError
                        ? err.message
                        : 'Could not download the PDF file.',
                    )
                  })
                }}
              >
                <Icon name="download" className="text-[18px]" />
                <span>Download</span>
              </Button>
              {confirmDelete ? (
                <div className="flex items-center gap-gutter-xs">
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </Button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => void handleDelete()}
                    className="inline-flex cursor-pointer items-center gap-gutter-xs rounded-md bg-error px-gutter-md py-gutter-sm font-body text-label-lg font-semibold text-on-error hover:opacity-90 disabled:opacity-60"
                  >
                    <Icon name="delete" className="text-[18px]" />
                    <span>{isDeleting ? 'Deleting...' : 'Confirm delete'}</span>
                  </button>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  size="md"
                  onClick={() => setConfirmDelete(true)}
                  className="text-on-surface-variant hover:text-error"
                >
                  <Icon name="delete" className="text-[18px]" />
                  <span>Delete</span>
                </Button>
              )}
            </>
          ) : null}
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

      {/* Inline PDF Viewer (Admin only) */}
      {isAdmin && showPdf ? (
        <Card padding="none" variant="highlight" className="overflow-hidden">
          {pdfPreview.isLoading ? (
            <div className="flex h-[34rem] w-full items-center justify-center bg-surface-container-lowest font-body text-body-md text-on-surface-variant">
              Loading PDF preview...
            </div>
          ) : pdfPreview.error || !pdfPreview.blobUrl ? (
            <div className="flex h-[34rem] w-full items-center justify-center bg-surface-container-lowest p-gutter-lg font-body text-body-md text-error">
              {pdfPreview.error ?? 'Unable to load PDF preview.'}
            </div>
          ) : (
            <iframe
              key={pdfPage}
              title={`Preview of ${book.original_filename}`}
              src={`${pdfPreview.blobUrl}#page=${pdfPage}`}
              className="h-[34rem] w-full bg-surface-container-lowest"
            />
          )}
        </Card>
      ) : null}

      {/* Live Ingestion Status & Event Timeline (Admin only) */}
      {isAdmin ? (
        <IngestionProgressCard
          book={book}
          canManage
          isReprocessing={isReprocessing}
          onReprocess={() => void handleReprocess()}
        />
      ) : !isTerminalBookStatus(book.status) && book.chapters.length === 0 ? (
        <Card variant="tonal" padding="lg" as="section" className="flex items-center gap-gutter-sm">
          <Icon name="schedule" className="text-[20px] text-on-surface-variant" />
          <p className="font-body text-body-md text-on-surface-variant">
            This book is currently being prepared. Please check back shortly.
          </p>
        </Card>
      ) : null}

      {/* Saved Separate Representations (Admin only) */}
      {isAdmin && artifacts.length > 0 ? (
        <Card as="section" padding="lg" aria-labelledby="artifacts-heading" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 id="artifacts-heading" className="font-headline text-title-lg text-on-surface">
                Saved representations
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Parser: <span className="font-metric text-on-surface">{book.parser_name}</span>
                {book.formatting_tokens > 0
                  ? ` · AI formatting: ${book.formatting_tokens.toLocaleString()} tokens ($${(book.formatting_cost_usd ?? 0).toFixed(5)})`
                  : ''}
              </p>
            </div>
            {isAdmin && book.status === 'ready' ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={isFormatting}
                onClick={() => void handleRunFormatting()}
              >
                <Icon name="auto_fix_high" className="text-[16px]" />
                <span>{isFormatting ? 'Queueing...' : 'Run OpenAI formatting pass'}</span>
              </Button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2 lg:grid-cols-4">
            {artifacts.map((art) => {
              const meta = ARTIFACT_META[art.artifact_type] ?? {
                label: art.artifact_type.replace(/_/g, ' '),
                description: art.parser_name,
                icon: 'description',
              }
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => {
                    void openAuthorizedFileInNewTab(
                      getBookArtifactUrl(book.id, art.artifact_type),
                    ).catch((err: unknown) => {
                      setError(
                        err instanceof ApiError
                          ? err.message
                          : 'Could not open this artifact.',
                      )
                    })
                  }}
                  className="group flex cursor-pointer items-start gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md text-left transition-colors duration-[120ms] hover:border-primary hover:bg-surface-variant/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-container-lowest text-primary">
                    <Icon name={meta.icon} className="text-[18px]" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-gutter-xs">
                      <span className="truncate font-body text-label-lg text-on-surface group-hover:text-primary">
                        {meta.label}
                      </span>
                      <Icon
                        name="open_in_new"
                        className="shrink-0 text-[14px] text-on-surface-variant group-hover:text-primary"
                      />
                    </div>
                    <span className="truncate font-body text-label-sm text-on-surface-variant">
                      {meta.description}
                    </span>
                    <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                      {formatFileSize(art.size_bytes)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          {assets.length > 0 ? (
            <div className="border-t border-surface-container pt-gutter-md">
              <h3 className="mb-gutter-sm font-headline text-title-md text-on-surface">
                Extracted figures ({assets.length})
              </h3>
              <ul className="grid grid-cols-2 gap-gutter-md sm:grid-cols-4">
                {assets.map((asset) => (
                  <AuthorizedAssetItem key={asset.id} asset={asset} />
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* Semantic Chunk Search (pgvector + OpenAI) */}
      {book.status === 'ready' && book.chunk_count > 0 ? (
        <Card as="section" padding="xl" aria-labelledby="search-chunks-heading" className="flex flex-col gap-gutter-md">
          <div>
            <h2 id="search-chunks-heading" className="font-headline text-headline-md text-on-surface">
              Test AI tutor retrieval
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Search indexed book chunks stored in PostgreSQL pgvector using OpenAI embeddings.
            </p>
          </div>
          <form onSubmit={handleSearch} className="flex flex-col gap-gutter-sm sm:flex-row">
            <Input
              aria-label="Search book chunks"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ask a topic question (e.g., How do SN2 reactions work?)..."
            />
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={!searchQuery.trim() || isSearching}
              className="shrink-0"
            >
              <Icon name="search" className="text-[18px]" />
              <span>{isSearching ? 'Searching...' : 'Search'}</span>
            </Button>
          </form>

          {searchError ? (
            <p role="alert" className="font-body text-body-md text-error">
              {searchError}
            </p>
          ) : null}

          {searchResults ? (
            searchResults.length === 0 ? (
              <p className="font-body text-body-md text-on-surface-variant">
                No embedded chunks matched yet. Ensure{' '}
                <span className="font-metric text-on-surface">OPENAI_API_KEY</span> is configured and reprocess the book.
              </p>
            ) : (
              <ul className="flex flex-col gap-gutter-sm">
                {searchResults.map((hit) => (
                  <li
                    key={hit.chunk_id}
                    className="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <span className="font-body text-label-lg text-primary">
                          Chapter {hit.chapter_number}: {hit.chapter_title}
                        </span>
                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => openPdfAtPage(hit.page_number)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-outline-variant bg-surface-container-lowest px-gutter-sm py-0.5 font-metric text-label-sm tabular-nums text-on-surface-variant hover:border-primary hover:text-primary"
                          >
                            <Icon name="menu_book" className="text-[13px]" />
                            <span>p. {hit.page_number}</span>
                          </button>
                        ) : (
                          <Badge variant="neutral">
                            <span className="font-metric tabular-nums">p. {hit.page_number}</span>
                          </Badge>
                        )}
                      </div>
                      <Badge variant="success">
                        <span className="font-metric tabular-nums">
                          {Math.round(hit.similarity * 100)}% match
                        </span>
                      </Badge>
                    </div>
                    <MarkdownView
                      content={hit.content}
                      compact
                      onPageClick={isAdmin ? openPdfAtPage : undefined}
                    />
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </Card>
      ) : null}

      {/* Chapters Sidebar + Reading Pane */}
      <section aria-label="Book chapters and content" className="flex flex-col gap-gutter-md">
        {book.chapters.length > 0 ? (
          <div className="flex lg:hidden">
            <Button
              variant="secondary"
              size="sm"
              aria-expanded={mobileChaptersOpen}
              onClick={() => setMobileChaptersOpen((prev) => !prev)}
            >
              <Icon name={mobileChaptersOpen ? 'close' : 'menu_book'} className="text-[18px]" />
              <span>
                {mobileChaptersOpen ? 'Hide chapters' : `Chapters (${book.chapters.length})`}
              </span>
            </Button>
          </div>
        ) : null}

        {book.chapters.length === 0 ? (
          <Card variant="tonal" padding="xl" as="div" className="text-center">
            <p className="font-body text-body-md text-on-surface-variant">
              {isTerminalBookStatus(book.status)
                ? 'No chapters were extracted from this book.'
                : 'Chapters will appear here as soon as processing completes.'}
            </p>
          </Card>
        ) : (() => {
          const query = chapterFilter.trim().toLowerCase()
          const filteredChapters = query
            ? book.chapters.filter(
                (ch) =>
                  ch.title.toLowerCase().includes(query) ||
                  String(ch.chapter_number).includes(query),
              )
            : book.chapters

          const activeChapterIndex = book.chapters.findIndex((ch) => ch.id === activeChapterId)
          const activeChapter = activeChapterIndex >= 0 ? book.chapters[activeChapterIndex] : null
          const prevChapter = activeChapterIndex > 0 ? book.chapters[activeChapterIndex - 1] : null
          const nextChapter =
            activeChapterIndex >= 0 && activeChapterIndex < book.chapters.length - 1
              ? book.chapters[activeChapterIndex + 1]
              : null

          const detail = activeChapter ? chapterDetails[activeChapter.id] : undefined
          const chapterError = activeChapter ? chapterErrors[activeChapter.id] : undefined
          const isLoadingActive = Boolean(activeChapter && !detail && !chapterError)

          const defaultContentTab: 'ai' | 'parser' = detail?.formatted_markdown
            ? 'ai'
            : 'parser'
          const storedTab = activeChapter ? chapterTab[activeChapter.id] : undefined
          const activeTab: 'ai' | 'parser' | 'raw' | 'concepts' = isAdmin
            ? (storedTab ?? defaultContentTab)
            : storedTab === 'concepts' && detail && detail.concepts.length > 0
              ? 'concepts'
              : defaultContentTab
          const readerKey = activeChapter ? `${activeChapter.id}-${activeTab}` : ''
          const activeReaderPageIndex = readerPageByKey[readerKey] ?? 0
          const activeMarkdownText = detail
            ? (detail.formatted_markdown || detail.parser_markdown || detail.content || '')
            : ''
          const activeSectionText =
            activeTab === 'ai'
              ? (detail?.formatted_markdown ?? '')
              : activeTab === 'raw'
                ? (detail?.raw_content || detail?.content || '')
                : (detail?.parser_markdown || detail?.content || activeMarkdownText)
          const chapterSections =
            activeChapter && detail
              ? extractChapterSections(activeSectionText, activeChapter.start_page)
              : []
          const activeAssessment = activeChapter
            ? (assessmentsByChapter[activeChapter.id] ?? null)
            : null

          return (
            <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
              {/* Left Chapters Sidebar */}
              <Card
                as="aside"
                padding="none"
                aria-label="Chapters navigation"
                className={`overflow-hidden lg:sticky lg:top-20 lg:col-span-3 lg:block ${
                  mobileChaptersOpen ? 'block' : 'hidden'
                }`}
              >
                <div className="flex flex-col gap-gutter-sm border-b border-surface-container bg-surface-container-low/70 p-gutter-md">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <h3 className="font-headline text-title-md text-on-surface">Chapters</h3>
                    <Badge variant="neutral">
                      <span className="font-metric tabular-nums">{book.chapters.length}</span>
                    </Badge>
                  </div>

                  {book.chapters.length > 6 ? (
                    <Input
                      type="search"
                      aria-label="Filter chapters"
                      value={chapterFilter}
                      onChange={(e) => setChapterFilter(e.target.value)}
                      placeholder="Filter chapters..."
                      className="text-body-md"
                    />
                  ) : null}
                </div>

                <nav aria-label="Book chapters" className="max-h-[calc(100vh-14rem)] overflow-y-auto">
                  {filteredChapters.length === 0 ? (
                    <p className="p-gutter-md font-body text-body-md text-on-surface-variant">
                      No chapters match &ldquo;{chapterFilter}&rdquo;.
                    </p>
                  ) : (
                    <ul className="divide-y divide-surface-container">
                      {filteredChapters.map((chapter) => {
                        const isSelected = chapter.id === activeChapterId
                        return (
                          <li key={chapter.id}>
                            <button
                              type="button"
                              aria-current={isSelected ? 'true' : undefined}
                              onClick={() => handleSelectChapter(chapter.id)}
                              className={`flex w-full cursor-pointer items-start gap-gutter-sm border-l-4 px-gutter-md py-gutter-sm text-left transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
                                isSelected
                                  ? 'border-l-primary bg-surface-variant/60'
                                  : 'border-l-transparent hover:bg-surface-container-low'
                              }`}
                            >
                              <span
                                className={`mt-0.5 inline-flex h-6 min-w-[1.5rem] shrink-0 items-center justify-center rounded-full px-1.5 font-metric text-label-sm tabular-nums ${
                                  isSelected
                                    ? 'bg-primary text-on-primary'
                                    : 'bg-surface-container text-on-surface-variant'
                                }`}
                              >
                                {chapter.chapter_number}
                              </span>
                              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span
                                  className={`line-clamp-2 font-body text-label-lg leading-snug ${
                                    isSelected ? 'font-semibold text-primary' : 'text-on-surface'
                                  }`}
                                >
                                  {chapter.title}
                                </span>
                                <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                                  pp. {chapter.start_page}–{chapter.end_page}
                                  {chapter.concept_count > 0
                                    ? ` · ${chapter.concept_count} ${
                                        chapter.concept_count === 1 ? 'concept' : 'concepts'
                                      }`
                                    : ''}
                                </span>
                              </div>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </nav>
              </Card>

              {/* Middle Active Chapter Reading Pane */}
              <div className="min-w-0 lg:col-span-6">
                {activeChapter ? (
                  <div className="flex flex-col gap-gutter-md">
                    <header className="flex flex-col gap-gutter-sm">
                      <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
                        <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                          <div className="flex flex-wrap items-center gap-gutter-sm">
                            <Badge variant="numeric">{activeChapter.chapter_number}</Badge>
                            <h3 className="font-headline text-headline-md text-on-surface">
                              {activeChapter.title}
                            </h3>
                          </div>
                          {activeChapter.summary ? (
                            <p className="font-body text-body-md text-on-surface-variant">
                              {activeChapter.summary}
                            </p>
                          ) : null}
                        </div>

                        {isAdmin ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => openPdfAtPage(activeChapter.start_page)}
                            className="shrink-0"
                          >
                            <Icon name="picture_as_pdf" className="text-[16px]" />
                            <span>Open PDF at p. {activeChapter.start_page}</span>
                          </Button>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <Badge variant="neutral">
                          <span className="font-metric tabular-nums">
                            pp. {activeChapter.start_page}–{activeChapter.end_page}
                          </span>
                        </Badge>
                        {activeChapter.concept_count > 0 ? (
                          <Badge variant="success">
                            <span className="font-metric tabular-nums">
                              {activeChapter.concept_count}{' '}
                              {activeChapter.concept_count === 1 ? 'concept' : 'concepts'}
                            </span>
                          </Badge>
                        ) : null}
                      </div>
                    </header>

                    {isLoadingActive ? (
                      <div
                        aria-busy="true"
                        aria-label="Loading chapter"
                        className="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg"
                      >
                        <Skeleton className="h-8 w-full rounded-md" />
                        <Skeleton className="h-5 w-2/3" />
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-11/12" />
                        <Skeleton className="h-4 w-4/5" />
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-3/5" />
                      </div>
                    ) : !detail ? (
                      <p className="py-gutter-lg font-body text-body-md text-on-surface-variant">
                        {chapterError ?? 'Could not load this chapter.'}
                      </p>
                    ) : (
                      <div className="flex flex-col gap-gutter-md">
                        {(() => {
                          const tabOptions: TabOption<'ai' | 'parser' | 'raw' | 'concepts'>[] =
                            isAdmin
                              ? [
                                  ...(detail.formatted_markdown
                                    ? [{ id: 'ai' as const, label: 'AI formatted' }]
                                    : []),
                                  {
                                    id: 'parser' as const,
                                    label:
                                      book.parser_name === 'docling'
                                        ? 'Docling MD'
                                        : 'Parsed Markdown',
                                  },
                                  { id: 'raw' as const, label: 'Raw text' },
                                  ...(detail.concepts.length > 0
                                    ? [
                                        {
                                          id: 'concepts' as const,
                                          label: `Concepts (${detail.concepts.length})`,
                                        },
                                      ]
                                    : []),
                                ]
                              : detail.concepts.length > 0
                                ? [
                                    { id: defaultContentTab, label: 'Content' },
                                    {
                                      id: 'concepts' as const,
                                      label: `Concepts (${detail.concepts.length})`,
                                    },
                                  ]
                                : []

                          const contentView = (() => {
                            if (activeTab === 'concepts') {
                              return (
                                <ol className="flex flex-col gap-gutter-md">
                                  {detail.concepts.map((concept) => (
                                    <li
                                      key={concept.id}
                                      className="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                                        <h4 className="font-headline text-title-md text-on-surface">
                                          {concept.order_index}. {concept.title}
                                        </h4>
                                        <div className="flex items-center gap-gutter-xs">
                                          {concept.page_ref ? (
                                            <Badge variant="neutral">p. {concept.page_ref}</Badge>
                                          ) : null}
                                          <Badge variant="success">{concept.difficulty}</Badge>
                                        </div>
                                      </div>
                                      <p className="font-body text-body-md text-on-surface-variant">
                                        {concept.explanation}
                                      </p>
                                      {concept.key_points.length > 0 ? (
                                        <ul className="list-disc space-y-1 pl-gutter-lg font-body text-body-md text-on-surface">
                                          {concept.key_points.map((point) => (
                                            <li key={point}>{point}</li>
                                          ))}
                                        </ul>
                                      ) : null}
                                      {concept.examples.length > 0 ? (
                                        <div className="mt-gutter-xs rounded-md bg-surface-container-lowest p-gutter-sm font-body text-body-md text-on-surface-variant">
                                          <span className="font-semibold text-on-surface">
                                            Examples:{' '}
                                          </span>
                                          {concept.examples.join(' · ')}
                                        </div>
                                      ) : null}
                                    </li>
                                  ))}
                                </ol>
                              )
                            }

                            const isMarkdownTab = activeTab === 'ai' || activeTab === 'parser'
                            const textToShow =
                              activeTab === 'ai'
                                ? (detail.formatted_markdown ?? '')
                                : activeTab === 'raw'
                                  ? (detail.raw_content || detail.content)
                                  : (detail.parser_markdown || detail.content)

                            return (
                              <div className="flex flex-col gap-gutter-sm">
                                {isAdmin && activeTab === 'ai' && detail.formatting_notes.length > 0 ? (
                                  <div className="rounded-md border border-outline-variant bg-secondary-container/40 p-gutter-sm font-body text-label-sm text-on-secondary-container">
                                    Flagged formatting notes ({detail.formatting_notes.length}):{' '}
                                    {detail.formatting_notes
                                      .map((n) => n.description)
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                ) : null}

                                <ChapterPageReader
                                  key={`${activeChapter.id}-${activeTab}`}
                                  text={textToShow}
                                  fallbackStartPage={activeChapter.start_page}
                                  isMarkdown={isMarkdownTab}
                                  allowSourceToggle={isAdmin}
                                  onOpenPdfAtPage={isAdmin ? openPdfAtPage : undefined}
                                  activePageIndex={activeReaderPageIndex}
                                  onPageIndexChange={(nextIdx) =>
                                    setReaderPageByKey((prev) => ({
                                      ...prev,
                                      [readerKey]: nextIdx,
                                    }))
                                  }
                                />
                              </div>
                            )
                          })()

                          return (
                            <>
                              {tabOptions.length > 0 ? (
                                <Tabs<'ai' | 'parser' | 'raw' | 'concepts'>
                                  ariaLabel={`View mode for chapter ${activeChapter.chapter_number}`}
                                  variant="pills"
                                  options={tabOptions}
                                  value={activeTab}
                                  onChange={(nextTab) =>
                                    setChapterTab((prev) => ({
                                      ...prev,
                                      [activeChapter.id]: nextTab,
                                    }))
                                  }
                                />
                              ) : null}
                              {contentView}
                            </>
                          )
                        })()}
                      </div>
                    )}

                    {/* Previous / Next Chapter Footer */}
                    {prevChapter || nextChapter ? (
                      <footer className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-surface-container pt-gutter-md">
                        {prevChapter ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleSelectChapter(prevChapter.id)}
                            className="max-w-full"
                          >
                            <Icon name="arrow_back" className="text-[16px]" />
                            <span className="truncate">
                              Ch. {prevChapter.chapter_number}: {prevChapter.title}
                            </span>
                          </Button>
                        ) : (
                          <span />
                        )}

                        {nextChapter ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleSelectChapter(nextChapter.id)}
                            className="ml-auto max-w-full"
                          >
                            <span className="truncate">
                              Ch. {nextChapter.chapter_number}: {nextChapter.title}
                            </span>
                            <Icon name="arrow_forward" className="text-[16px]" />
                          </Button>
                        ) : null}
                      </footer>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Right Sidebar: Chapter Sections & Assessment */}
              {activeChapter ? (
                <aside
                  aria-label="Chapter sections and assessment"
                  className="flex flex-col gap-gutter-md lg:sticky lg:top-20 lg:col-span-3"
                >
                  <Card as="div" padding="md" className="flex flex-col gap-gutter-md">
                    <div className="flex items-center justify-between gap-gutter-sm px-gutter-xs">
                      <h3 className="font-headline text-title-md text-on-surface">
                        Chapter sections
                      </h3>
                      <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                        {chapterSections.length > 0
                          ? chapterSections.length
                          : detail?.concepts.length ?? 0}
                      </span>
                    </div>

                    {isLoadingActive ? (
                      <div aria-busy="true" aria-label="Loading sections" className="flex flex-col gap-gutter-xs px-gutter-xs">
                        {[0, 1, 2, 3].map((idx) => (
                          <Skeleton key={idx} className="h-8 w-full rounded-md" />
                        ))}
                      </div>
                    ) : chapterSections.length > 0 ? (
                      <nav
                        aria-label="Sections in this chapter"
                        className="flex max-h-[24rem] flex-col gap-gutter-xs overflow-y-auto"
                      >
                        {chapterSections.map((section) => {
                          const isCurrentSection =
                            activeTab !== 'concepts' && section.pageIndex === activeReaderPageIndex
                          return (
                            <button
                              key={section.id}
                              type="button"
                              aria-current={isCurrentSection ? 'true' : undefined}
                              onClick={() => {
                                if (activeTab === 'concepts') {
                                  setChapterTab((prev) => ({
                                    ...prev,
                                    [activeChapter.id]: defaultContentTab,
                                  }))
                                }
                                setReaderPageByKey((prev) => ({
                                  ...prev,
                                  [`${activeChapter.id}-${activeTab === 'concepts' ? defaultContentTab : activeTab}`]:
                                    section.pageIndex,
                                }))
                              }}
                              className={`flex w-full cursor-pointer items-start justify-between gap-gutter-xs rounded-lg px-gutter-sm py-gutter-sm text-left transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                isCurrentSection
                                  ? 'bg-surface-variant font-semibold text-primary'
                                  : 'text-on-surface hover:bg-surface-container-low'
                              }`}
                            >
                              <div className="flex min-w-0 items-start gap-gutter-xs">
                                <Icon
                                  name={isCurrentSection ? 'menu_book' : 'article'}
                                  className={`mt-0.5 text-[15px] ${
                                    isCurrentSection ? 'text-primary' : 'text-outline'
                                  }`}
                                />
                                <span
                                  className={`line-clamp-2 font-body text-body-md leading-snug ${
                                    section.level === 3 ? 'pl-gutter-xs' : ''
                                  }`}
                                >
                                  {section.title}
                                </span>
                              </div>
                              <span
                                className={`shrink-0 font-metric text-label-sm tabular-nums ${
                                  isCurrentSection ? 'text-primary' : 'text-on-surface-variant'
                                }`}
                              >
                                p. {section.pageNumber}
                              </span>
                            </button>
                          )
                        })}
                      </nav>
                    ) : detail && detail.concepts.length > 0 ? (
                      <div className="flex flex-col gap-gutter-xs">
                        {detail.concepts.slice(0, 12).map((concept) => (
                          <button
                            key={concept.id}
                            type="button"
                            onClick={() =>
                              setChapterTab((prev) => ({
                                ...prev,
                                [activeChapter.id]: 'concepts',
                              }))
                            }
                            className="flex w-full cursor-pointer items-center justify-between gap-gutter-xs rounded-lg px-gutter-sm py-gutter-sm text-left text-on-surface transition-colors duration-[120ms] hover:bg-surface-container-low"
                          >
                            <span className="truncate font-body text-body-md">
                              {concept.order_index}. {concept.title}
                            </span>
                            {concept.page_ref ? (
                              <span className="shrink-0 font-metric text-label-sm tabular-nums text-on-surface-variant">
                                p. {concept.page_ref}
                              </span>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="px-gutter-xs font-body text-body-md text-on-surface-variant">
                        No section headings were detected in this chapter.
                      </p>
                    )}
                  </Card>

                  <Card
                    variant="tonal"
                    padding="md"
                    as="div"
                    className="flex flex-col gap-gutter-md"
                  >
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-gutter-xs">
                        <h3 className="font-headline text-title-md text-on-surface">
                          Chapter assessment
                        </h3>
                        <p className="font-body text-body-md tabular-nums text-on-surface-variant">
                          {activeAssessment?.latest_attempt
                            ? `Completed · ${activeAssessment.latest_attempt.score_percent}% (${activeAssessment.latest_attempt.score}/${activeAssessment.latest_attempt.total_questions})`
                            : activeAssessment
                              ? `${activeAssessment.questions.length} questions saved`
                              : `pp. ${activeChapter.start_page}–${activeChapter.end_page} · AI-generated`}
                        </p>
                      </div>
                      <Icon name="fact_check" className="text-[20px] text-primary" />
                    </div>

                    {activeAssessment ? (
                      <div className="flex flex-col gap-gutter-xs">
                        <Button
                          variant="primary"
                          fullWidth
                          onClick={() => setAssessmentOpen(true)}
                        >
                          <span>Open assessment</span>
                          <Icon name="arrow_forward" className="text-[18px]" />
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          fullWidth
                          disabled={isGeneratingAssessment || !detail}
                          onClick={() => void handleGenerateAssessment(activeChapter.id)}
                        >
                          <Icon
                            name={isGeneratingAssessment ? 'progress_activity' : 'refresh'}
                            className={`text-[16px] ${
                              isGeneratingAssessment ? 'animate-spin' : ''
                            }`}
                          />
                          <span>
                            {isGeneratingAssessment ? 'Generating...' : 'Regenerate assessment'}
                          </span>
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="primary"
                        fullWidth
                        disabled={isGeneratingAssessment || !detail}
                        onClick={() => void handleGenerateAssessment(activeChapter.id)}
                      >
                        <Icon
                          name={isGeneratingAssessment ? 'progress_activity' : 'auto_awesome'}
                          className={`text-[18px] ${
                            isGeneratingAssessment ? 'animate-spin' : ''
                          }`}
                        />
                        <span>
                          {isGeneratingAssessment ? 'Generating...' : 'Generate assessment'}
                        </span>
                      </Button>
                    )}
                  </Card>
                </aside>
              ) : null}

              <BookTutorModal
                key={`${book.id}-${activeChapter?.id ?? 'all'}`}
                open={tutorOpen}
                onClose={() => setTutorOpen(false)}
                bookId={book.id}
                bookTitle={book.title}
                activeChapter={activeChapter}
                onOpenPdfAtPage={isAdmin ? openPdfAtPage : undefined}
              />

              <ChapterAssessmentModal
                key={`assessment-${activeAssessment?.id ?? activeChapter?.id ?? 'none'}`}
                open={assessmentOpen}
                onClose={() => setAssessmentOpen(false)}
                assessment={activeAssessment}
                isGenerating={isGeneratingAssessment}
                error={assessmentError}
                onRegenerate={(count) => {
                  if (activeChapter) {
                    void handleGenerateAssessment(activeChapter.id, count)
                  }
                }}
                onSubmitAttempt={handleSubmitAssessmentAttempt}
                onOpenPdfAtPage={isAdmin ? openPdfAtPage : undefined}
              />
            </div>
          )
        })()}
      </section>
    </div>
  )
}
