import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Icon,
  ProgressBar,
  Skeleton,
  Tabs,
} from '../components/ui'
import type { TabOption } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { useLibrary } from '../context/useLibrary'
import { ApiError } from '../lib/api'
import { listBooks, listCompletedAssessments } from '../lib/booksApi'
import { STUDY_TRACK_LABELS, getUserInitials } from '../types/auth'
import type { BookSummary, CompletedAssessmentItem } from '../types/books'

type ProfileFilter = 'all' | 'active' | 'completed'

interface BookProgressRow {
  book: BookSummary
  completedCount: number
  bestAverage: number | null
  attempts: CompletedAssessmentItem[]
  progressPercent: number
  isCompleted: boolean
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function LearnerProfilePage() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { selectedBookIds } = useLibrary()

  const [books, setBooks] = useState<BookSummary[]>([])
  const [completed, setCompleted] = useState<CompletedAssessmentItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<ProfileFilter>('all')
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      listBooks(controller.signal),
      listCompletedAssessments(controller.signal),
    ])
      .then(([bookItems, completedItems]) => {
        setBooks(bookItems)
        setCompleted(completedItems)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof ApiError ? err.message : 'Unable to load profile data.')
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  const bookRows = useMemo<BookProgressRow[]>(() => {
    const attemptsByBook = new Map<string, CompletedAssessmentItem[]>()
    for (const item of completed) {
      const existing = attemptsByBook.get(item.book_id) ?? []
      existing.push(item)
      attemptsByBook.set(item.book_id, existing)
    }

    const relevantBooks = books.filter(
      (book) => selectedBookIds.has(book.id) || attemptsByBook.has(book.id),
    )

    return relevantBooks.map((book) => {
      const attempts = attemptsByBook.get(book.id) ?? []
      // Keep best score per chapter for clean progress & average calculation.
      const bestByChapter = new Map<string, number>()
      for (const att of attempts) {
        const prev = bestByChapter.get(att.chapter_id) ?? -1
        if (att.score_percent > prev) {
          bestByChapter.set(att.chapter_id, att.score_percent)
        }
      }
      const completedCount = bestByChapter.size
      const bestScores = [...bestByChapter.values()]
      const bestAverage =
        bestScores.length > 0
          ? Math.round(bestScores.reduce((sum, score) => sum + score, 0) / bestScores.length)
          : null
      const progressPercent =
        book.chapter_count > 0
          ? Math.min(100, Math.round((completedCount / book.chapter_count) * 100))
          : 0
      const isCompleted = book.chapter_count > 0 && completedCount >= book.chapter_count

      return {
        book,
        completedCount,
        bestAverage,
        attempts,
        progressPercent,
        isCompleted,
      }
    })
  }, [books, completed, selectedBookIds])

  const activeRows = useMemo(() => bookRows.filter((row) => !row.isCompleted), [bookRows])
  const completedRows = useMemo(() => bookRows.filter((row) => row.isCompleted), [bookRows])

  const overallStats = useMemo(() => {
    const avg =
      completed.length > 0
        ? Math.round(
            completed.reduce((sum, item) => sum + item.score_percent, 0) / completed.length,
          )
        : null
    const bestByChapter = new Map<string, CompletedAssessmentItem>()
    for (const item of completed) {
      const prev = bestByChapter.get(item.chapter_id)
      if (!prev || item.score_percent > prev.score_percent) {
        bestByChapter.set(item.chapter_id, item)
      }
    }
    const strongPoints = [...bestByChapter.values()]
      .sort((a, b) => b.score_percent - a.score_percent)
      .slice(0, 4)

    return {
      overallAvg: avg,
      assessmentsCount: completed.length,
      chaptersAssessed: bestByChapter.size,
      strongPoints,
    }
  }, [completed])

  const filterOptions: TabOption<ProfileFilter>[] = [
    { id: 'all', label: `All books (${bookRows.length})` },
    { id: 'active', label: `In progress (${activeRows.length})` },
    { id: 'completed', label: `Completed (${completedRows.length})` },
  ]

  const visibleRows =
    filter === 'active' ? activeRows : filter === 'completed' ? completedRows : bookRows

  const displayName = user?.name ?? 'Learner'
  const trackLabel = user ? STUDY_TRACK_LABELS[user.study_track] : ''
  const initials = getUserInitials(displayName)

  async function handleSignOut() {
    await logout()
    navigate('/login', { replace: true })
  }

  function toggleBreakdown(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  return (
    <div className="flex flex-col gap-section">
      {/* Section 1: Learner Summary & Verified Strong Points */}
      <section
        aria-labelledby="profile-heading"
        className="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-12"
      >
        <Card padding="xl" className="flex h-full flex-col justify-between gap-gutter-xl lg:col-span-7">
          <div className="flex flex-col gap-gutter-lg sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-gutter-lg sm:flex-row sm:items-center">
              <div
                aria-hidden="true"
                className="inline-flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-outline-variant bg-surface-variant font-display text-headline-lg text-primary"
              >
                {initials}
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h1
                    id="profile-heading"
                    className="font-display text-display-lg-mobile text-on-surface md:text-display-lg"
                  >
                    {displayName}
                  </h1>
                  {trackLabel ? (
                    <Badge variant="success" icon="verified">
                      {trackLabel}
                    </Badge>
                  ) : null}
                  {user?.role === 'admin' ? (
                    <Badge variant="warning" icon="admin_panel_settings">
                      Admin
                    </Badge>
                  ) : null}
                </div>
                {user?.email ? (
                  <p className="max-w-prose font-body text-body-lg text-on-surface-variant">
                    {user.email}
                  </p>
                ) : null}
              </div>
            </div>

            {user ? (
              <Button
                variant="secondary"
                onClick={() => void handleSignOut()}
                className="shrink-0 self-start whitespace-nowrap sm:self-center"
              >
                <Icon name="logout" className="text-[18px]" />
                <span>Sign out</span>
              </Button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-gutter-md border-t border-surface-container pt-gutter-lg sm:grid-cols-3">
            <div className="flex flex-col gap-gutter-xs rounded-lg bg-surface-container-low p-gutter-md">
              <span className="font-body text-label-sm text-on-surface-variant">
                Overall assessment avg
              </span>
              <span className="font-metric text-metric-lg tabular-nums text-primary">
                {overallStats.overallAvg !== null ? `${overallStats.overallAvg}%` : '—'}
              </span>
              <span className="font-body text-label-sm text-on-surface-variant">
                {overallStats.assessmentsCount}{' '}
                {overallStats.assessmentsCount === 1 ? 'attempt' : 'attempts'} graded
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs rounded-lg bg-surface-container-low p-gutter-md">
              <span className="font-body text-label-sm text-on-surface-variant">
                Chapters assessed
              </span>
              <span className="font-metric text-metric-lg tabular-nums text-on-surface">
                {overallStats.chaptersAssessed}
              </span>
              <span className="font-body text-label-sm text-on-surface-variant">
                {completedRows.length} {completedRows.length === 1 ? 'book' : 'books'} completed
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs rounded-lg bg-surface-container-low p-gutter-md">
              <span className="font-body text-label-sm text-on-surface-variant">
                Books in My learning
              </span>
              <span className="font-metric text-metric-lg tabular-nums text-secondary">
                {selectedBookIds.size}
              </span>
              <span className="font-body text-label-sm text-on-surface-variant">
                {activeRows.length} in progress
              </span>
            </div>
          </div>
        </Card>

        <Card padding="xl" className="flex h-full flex-col justify-between gap-gutter-lg lg:col-span-5">
          <header className="flex items-start justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-headline text-headline-md text-on-surface">Strong points</h2>
              <p className="font-body text-body-md text-on-surface-variant">
                {overallStats.assessmentsCount > 0
                  ? `Top-scoring chapters across ${overallStats.assessmentsCount} completed ${
                      overallStats.assessmentsCount === 1 ? 'assessment' : 'assessments'
                    }`
                  : 'Complete a chapter assessment to see your top-scoring topics here.'}
              </p>
            </div>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-variant text-primary">
              <Icon name="workspace_premium" className="text-[20px]" />
            </span>
          </header>

          {isLoading ? (
            <ul aria-busy="true" aria-label="Loading scores" className="flex flex-col gap-gutter-md">
              {[0, 1, 2].map((idx) => (
                <li key={idx} className="flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between gap-gutter-md">
                    <Skeleton className="h-4 w-3/5" />
                    <Skeleton className="h-4 w-10" />
                  </div>
                  <Skeleton className="h-2.5 w-full rounded-full" />
                </li>
              ))}
            </ul>
          ) : overallStats.strongPoints.length === 0 ? (
            <div className="flex flex-col items-start gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md">
              <p className="font-body text-body-md text-on-surface-variant">
                No graded assessments yet. Open a chapter from My learning and generate an assessment.
              </p>
              <ButtonLink to="/subjects" variant="soft" size="sm">
                Open My learning
              </ButtonLink>
            </div>
          ) : (
            <ul className="flex flex-col gap-gutter-md">
              {overallStats.strongPoints.map((point) => (
                <li key={point.chapter_id} className="flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between gap-gutter-md">
                    <span className="truncate font-body text-title-md text-on-surface">
                      Ch. {point.chapter_number}: {point.chapter_title}
                    </span>
                    <span
                      className={`shrink-0 font-metric text-metric-md tabular-nums ${
                        point.score_percent < 70 ? 'text-secondary' : 'text-primary'
                      }`}
                    >
                      {point.score_percent}%
                    </span>
                  </div>
                  <ProgressBar
                    value={point.score_percent}
                    label={`${point.chapter_title} score`}
                    tone={point.score_percent < 70 ? 'accent' : 'primary'}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-gutter-sm rounded-md border border-error/25 bg-error-container px-gutter-md py-gutter-sm font-body text-body-md text-on-error-container"
        >
          <Icon name="error" className="shrink-0 text-[18px]" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Filter Tabs Bar */}
      <div className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg sm:flex-row sm:items-center">
        <div>
          <h2 className="font-headline text-headline-lg text-on-surface">
            Book progress &amp; mastery
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Progress tracked from your database-saved library and completed chapter assessments.
          </p>
        </div>

        <Tabs
          ariaLabel="Filter books"
          options={filterOptions}
          value={filter}
          onChange={setFilter}
        />
      </div>

      {/* Book Progress Cards */}
      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading your learning progress"
          className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-2"
        >
          {[0, 1].map((idx) => (
            <Card key={idx} padding="xl" className="flex flex-col gap-gutter-md">
              <div className="flex items-start justify-between gap-gutter-md">
                <div className="flex flex-1 flex-col gap-gutter-xs">
                  <Skeleton className="h-6 w-2/3" />
                  <Skeleton className="h-4 w-1/3" />
                </div>
                <Skeleton className="h-8 w-14" />
              </div>
              <Skeleton className="h-3 w-full rounded-full" />
              <div className="flex items-center justify-between border-t border-surface-container pt-gutter-md">
                <Skeleton className="h-9 w-32 rounded-md" />
                <Skeleton className="h-9 w-28 rounded-md" />
              </div>
            </Card>
          ))}
        </div>
      ) : visibleRows.length === 0 ? (
        <Card
          variant="tonal"
          padding="xl"
          as="div"
          className="flex flex-col items-center gap-gutter-md text-center"
        >
          <Icon name="menu_book" className="text-[36px] text-on-surface-variant" />
          <div className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-title-lg text-on-surface">
              {filter === 'completed'
                ? 'No completed books yet'
                : 'No books in your learning list yet'}
            </h3>
            <p className="max-w-md font-body text-body-md text-on-surface-variant">
              Add books from the Library or complete a chapter assessment to track your mastery here.
            </p>
          </div>
          <ButtonLink to="/books" variant="primary">
            Browse Library
          </ButtonLink>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-2">
          {visibleRows.map((row) => {
            const expanded = expandedIds.has(row.book.id)
            const breakdownId = `breakdown-${row.book.id}`
            return (
              <Card
                key={row.book.id}
                padding="xl"
                className="flex h-full flex-col justify-between gap-gutter-lg"
              >
                <div className="flex flex-col gap-gutter-md">
                  <header className="flex items-start justify-between gap-gutter-md">
                    <div className="flex min-w-0 flex-col gap-gutter-xs">
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <h3 className="font-headline text-title-lg text-on-surface">
                          <Link
                            to={`/books/${encodeURIComponent(row.book.id)}`}
                            className="hover:text-primary hover:underline"
                          >
                            {row.book.title}
                          </Link>
                        </h3>
                        <Badge
                          variant={row.isCompleted ? 'success' : 'warning'}
                          icon={row.isCompleted ? 'verified' : 'schedule'}
                        >
                          {row.isCompleted ? 'Completed' : 'In progress'}
                        </Badge>
                      </div>
                      <p className="font-body text-body-md tabular-nums text-on-surface-variant">
                        {row.completedCount} of {row.book.chapter_count}{' '}
                        {row.book.chapter_count === 1 ? 'chapter' : 'chapters'} assessed
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end">
                      <span
                        className={`font-metric text-metric-lg tabular-nums ${
                          row.bestAverage === null
                            ? 'text-on-surface-variant'
                            : row.bestAverage >= 70
                              ? 'text-primary'
                              : 'text-secondary'
                        }`}
                      >
                        {row.bestAverage !== null ? `${row.bestAverage}%` : '—'}
                      </span>
                      <span className="font-body text-label-sm text-on-surface-variant">
                        {row.bestAverage !== null ? 'Avg best score' : 'No attempts'}
                      </span>
                    </div>
                  </header>

                  <div className="flex flex-col gap-gutter-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-body text-label-sm text-on-surface-variant">
                        Chapter assessment coverage
                      </span>
                      <span className="font-metric text-label-sm tabular-nums text-on-surface">
                        {row.progressPercent}%
                      </span>
                    </div>
                    <ProgressBar
                      value={row.progressPercent}
                      label={`${row.book.title} progress`}
                      tone={row.isCompleted ? 'primary' : 'accent'}
                      height="md"
                    />
                  </div>

                  {expanded && row.attempts.length > 0 ? (
                    <div
                      id={breakdownId}
                      className="flex flex-col gap-gutter-xs rounded-lg border border-surface-container-highest bg-surface-container-low p-gutter-md"
                    >
                      <span className="font-body text-label-sm text-on-surface-variant">
                        Recent assessment attempts
                      </span>
                      {row.attempts.slice(0, 6).map((att, idx) => (
                        <div
                          key={att.attempt_id}
                          className={`flex items-center justify-between gap-gutter-sm py-gutter-xs ${
                            idx < Math.min(row.attempts.length, 6) - 1
                              ? 'border-b border-surface-container'
                              : ''
                          }`}
                        >
                          <div className="flex min-w-0 flex-col">
                            <span className="truncate font-body text-body-md text-on-surface">
                              Ch. {att.chapter_number}: {att.chapter_title}
                            </span>
                            <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                              {formatDate(att.completed_at)} · {att.score}/{att.total_questions}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 font-metric text-metric-md tabular-nums ${
                              att.score_percent < 70 ? 'text-secondary' : 'text-primary'
                            }`}
                          >
                            {att.score_percent}%
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                <footer className="flex flex-wrap items-center justify-between gap-gutter-md border-t border-surface-container pt-gutter-md">
                  <ButtonLink
                    to={`/books/${encodeURIComponent(row.book.id)}`}
                    variant="primary"
                    size="md"
                  >
                    Open chapters
                  </ButtonLink>

                  {row.attempts.length > 0 ? (
                    <Button
                      variant="secondary"
                      aria-expanded={expanded}
                      aria-controls={breakdownId}
                      onClick={() => toggleBreakdown(row.book.id)}
                    >
                      <span>Attempts ({row.attempts.length})</span>
                      <Icon
                        name={expanded ? 'expand_less' : 'expand_more'}
                        className="text-[18px]"
                      />
                    </Button>
                  ) : null}
                </footer>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
