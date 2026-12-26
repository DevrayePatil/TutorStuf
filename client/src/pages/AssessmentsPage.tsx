import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ChapterAssessmentModal } from '../components/books/ChapterAssessmentModal'
import { Badge, Button, ButtonLink, Card, Icon, Skeleton } from '../components/ui'
import { ApiError } from '../lib/api'
import {
  generateChapterAssessment,
  getAssessmentById,
  listCompletedAssessments,
  submitChapterAssessmentAttempt,
} from '../lib/booksApi'
import type {
  AssessmentAttempt,
  ChapterAssessmentResponse,
  CompletedAssessmentItem,
} from '../types/books'

function formatCompletedDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function AssessmentsPage() {
  const [items, setItems] = useState<CompletedAssessmentItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [activeAssessment, setActiveAssessment] = useState<ChapterAssessmentResponse | null>(null)
  const [isLoadingAssessment, setIsLoadingAssessment] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const loadCompleted = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await listCompletedAssessments(signal)
      setItems(data)
      setError(null)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setError(err instanceof ApiError ? err.message : 'Unable to load completed assessments.')
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void listCompletedAssessments(controller.signal)
      .then((data) => {
        setItems(data)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof ApiError ? err.message : 'Unable to load completed assessments.')
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  const stats = useMemo(() => {
    if (items.length === 0) return { count: 0, average: 0, best: 0 }
    const total = items.reduce((sum, item) => sum + item.score_percent, 0)
    const best = items.reduce((max, item) => Math.max(max, item.score_percent), 0)
    return {
      count: items.length,
      average: Math.round(total / items.length),
      best,
    }
  }, [items])

  async function handleReview(assessmentId: string) {
    setModalOpen(true)
    setModalError(null)
    setIsLoadingAssessment(true)
    try {
      const detail = await getAssessmentById(assessmentId)
      setActiveAssessment(detail)
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Could not load this assessment.')
    } finally {
      setIsLoadingAssessment(false)
    }
  }

  async function handleRegenerate(questionCount: number) {
    if (!activeAssessment) return
    setModalError(null)
    setIsLoadingAssessment(true)
    try {
      const fresh = await generateChapterAssessment(
        activeAssessment.book_id,
        activeAssessment.chapter_id,
        { question_count: questionCount },
      )
      setActiveAssessment(fresh)
    } catch (err) {
      setModalError(
        err instanceof ApiError ? err.message : 'Could not regenerate this assessment.',
      )
    } finally {
      setIsLoadingAssessment(false)
    }
  }

  async function handleSubmitAttempt(
    assessment: ChapterAssessmentResponse,
    answers: Record<string, number>,
  ): Promise<AssessmentAttempt> {
    const attempt = await submitChapterAssessmentAttempt(
      assessment.book_id,
      assessment.chapter_id,
      assessment.id,
      answers,
    )
    setActiveAssessment((prev) =>
      prev && prev.id === assessment.id ? { ...prev, latest_attempt: attempt } : prev,
    )
    await loadCompleted()
    return attempt
  }

  return (
    <div className="flex flex-col gap-gutter-xl">
      <header className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg sm:flex-row sm:items-end">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-on-surface">
            Completed assessments
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Review your saved chapter assessments, scores, and explanations.
          </p>
        </div>

        <ButtonLink to="/books" variant="secondary">
          <Icon name="menu_book" className="text-[18px]" />
          <span>Browse books</span>
        </ButtonLink>
      </header>

      {items.length > 0 ? (
        <section aria-label="Assessment summary" className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
          <Card padding="md" className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-sm text-on-surface-variant">
              Assessments completed
            </span>
            <span className="font-metric text-metric-lg tabular-nums text-on-surface">
              {stats.count}
            </span>
          </Card>

          <Card padding="md" className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-sm text-on-surface-variant">
              Average score
            </span>
            <span className="font-metric text-metric-lg tabular-nums text-primary">
              {stats.average}%
            </span>
          </Card>

          <Card padding="md" className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-sm text-on-surface-variant">
              Best score
            </span>
            <span className="font-metric text-metric-lg tabular-nums text-on-surface">
              {stats.best}%
            </span>
          </Card>
        </section>
      ) : null}

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading completed assessments"
          className="flex flex-col gap-gutter-md"
        >
          <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <Card key={idx} padding="md" className="flex flex-col gap-gutter-xs">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-8 w-16" />
              </Card>
            ))}
          </div>
          {[0, 1, 2].map((idx) => (
            <Card
              key={idx}
              padding="lg"
              className="flex flex-col justify-between gap-gutter-md sm:flex-row sm:items-center"
            >
              <div className="flex flex-1 flex-col gap-gutter-xs">
                <div className="flex items-center gap-gutter-xs">
                  <Skeleton className="h-6 w-8 rounded-full" />
                  <Skeleton className="h-4 w-40" />
                </div>
                <Skeleton className="h-6 w-64" />
                <Skeleton className="h-3.5 w-48" />
              </div>
              <div className="flex items-center gap-gutter-sm">
                <Skeleton className="h-7 w-16 rounded-full" />
                <Skeleton className="h-8 w-24 rounded-md" />
                <Skeleton className="h-8 w-24 rounded-md" />
              </div>
            </Card>
          ))}
        </div>
      ) : error ? (
        <Card
          variant="tonal"
          padding="xl"
          as="div"
          className="flex flex-col items-center gap-gutter-sm text-center"
        >
          <Icon name="error" className="text-[28px] text-error" />
          <p role="alert" className="font-body text-body-md text-error">
            {error}
          </p>
        </Card>
      ) : items.length === 0 ? (
        <Card
          variant="tonal"
          padding="xl"
          as="div"
          className="flex flex-col items-center gap-gutter-md text-center"
        >
          <Icon name="fact_check" className="text-[36px] text-primary" />
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-title-lg text-on-surface">
              No completed assessments yet
            </h2>
            <p className="max-w-md font-body text-body-md text-on-surface-variant">
              Open any book chapter, click <strong>Generate assessment</strong> in the right
              sidebar, and submit your answers to track your results here.
            </p>
          </div>
          <ButtonLink to="/subjects" variant="primary">
            Open My learning
          </ButtonLink>
        </Card>
      ) : (
        <section aria-label="Completed assessments list" className="flex flex-col gap-gutter-md">
          {items.map((item) => (
            <Card
              key={item.attempt_id}
              padding="lg"
              className="flex flex-col justify-between gap-gutter-md sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <Badge variant="numeric">{item.chapter_number}</Badge>
                  <span className="truncate font-body text-label-lg text-on-surface-variant">
                    {item.book_title}
                  </span>
                  {item.book_subject ? <Badge variant="neutral">{item.book_subject}</Badge> : null}
                </div>
                <h2 className="font-headline text-title-lg text-on-surface">
                  {item.chapter_title}
                </h2>
                <p className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                  Completed {formatCompletedDate(item.completed_at)} · {item.score}/
                  {item.total_questions} correct
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-gutter-sm">
                <Badge
                  variant={item.score_percent >= 70 ? 'success' : 'warning'}
                  icon={item.score_percent >= 70 ? 'verified' : 'schedule'}
                >
                  <span className="font-metric tabular-nums">{item.score_percent}%</span>
                </Badge>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleReview(item.assessment_id)}
                >
                  <Icon name="visibility" className="text-[16px]" />
                  <span>Review</span>
                </Button>

                <Link
                  to={`/books/${encodeURIComponent(item.book_id)}`}
                  className="inline-flex items-center gap-1 rounded-md border border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-xs font-body text-label-sm font-semibold text-on-surface transition-colors duration-[120ms] hover:bg-surface-container-low"
                >
                  <span>Open book</span>
                </Link>
              </div>
            </Card>
          ))}
        </section>
      )}

      <ChapterAssessmentModal
        key={activeAssessment?.id ?? 'review-modal'}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        assessment={activeAssessment}
        isGenerating={isLoadingAssessment}
        error={modalError}
        onRegenerate={(count) => void handleRegenerate(count)}
        onSubmitAttempt={handleSubmitAttempt}
      />
    </div>
  )
}
