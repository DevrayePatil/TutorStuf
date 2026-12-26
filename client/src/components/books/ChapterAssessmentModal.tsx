import { useEffect, useState } from 'react'
import { ApiError } from '../../lib/api'
import type { AssessmentAttempt, ChapterAssessmentResponse } from '../../types/books'
import { Badge, Button, Icon, Skeleton } from '../ui'

export interface ChapterAssessmentModalProps {
  open: boolean
  onClose: () => void
  assessment: ChapterAssessmentResponse | null
  isGenerating: boolean
  error: string | null
  onRegenerate: (questionCount: number) => void
  onSubmitAttempt?: (
    assessment: ChapterAssessmentResponse,
    answers: Record<string, number>,
  ) => Promise<AssessmentAttempt>
  onOpenPdfAtPage?: (pageNumber: number) => void
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const

export function ChapterAssessmentModal({
  open,
  onClose,
  assessment,
  isGenerating,
  error,
  onRegenerate,
  onSubmitAttempt,
  onOpenPdfAtPage,
}: ChapterAssessmentModalProps) {
  const [draftAnswers, setDraftAnswers] = useState<Record<string, number>>({})
  const [retaking, setRetaking] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [questionCount, setQuestionCount] = useState(6)

  useEffect(() => {
    if (!open) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  const savedAttempt = !retaking ? (assessment?.latest_attempt ?? null) : null
  const submitted = savedAttempt !== null
  const selectedAnswers = savedAttempt ? savedAttempt.answers : draftAnswers

  const questions = assessment?.questions ?? []
  const answeredCount = questions.filter((q) => selectedAnswers[q.id] !== undefined).length
  const correctCount = savedAttempt
    ? savedAttempt.score
    : 0
  const scorePercent = savedAttempt
    ? savedAttempt.score_percent
    : 0

  function handleSelectOption(questionId: string, optionIdx: number) {
    if (submitted || isSubmitting) return
    setSubmitError(null)
    setDraftAnswers((prev) => ({ ...prev, [questionId]: optionIdx }))
  }

  function handleRetake() {
    setDraftAnswers({})
    setSubmitError(null)
    setRetaking(true)
  }

  function handleRegenerate() {
    setDraftAnswers({})
    setSubmitError(null)
    setRetaking(false)
    onRegenerate(questionCount)
  }

  async function handleSubmit() {
    if (!assessment || !onSubmitAttempt || isSubmitting || answeredCount === 0) return
    setIsSubmitting(true)
    setSubmitError(null)
    try {
      await onSubmitAttempt(assessment, draftAnswers)
      setRetaking(false)
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : 'Could not save your assessment attempt. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-gutter-sm backdrop-blur-[2px] sm:p-gutter-lg"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="assessment-modal-title"
        className="flex h-[85vh] max-h-[50rem] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-2xl"
      >
        <header className="flex flex-wrap items-start justify-between gap-gutter-sm border-b border-surface-container bg-surface-container-low px-gutter-lg py-gutter-md">
          <div className="flex min-w-0 flex-1 items-start gap-gutter-sm">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
              <Icon name="fact_check" className="text-[20px]" />
            </span>
            <div className="flex min-w-0 flex-col">
              <h2 id="assessment-modal-title" className="font-headline text-title-lg text-on-surface">
                {assessment
                  ? `Chapter ${assessment.chapter_number} assessment`
                  : 'Chapter assessment'}
              </h2>
              <p className="truncate font-body text-body-md text-on-surface-variant">
                {assessment?.chapter_title ?? 'AI-generated practice questions from this chapter'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-gutter-xs">
            <label className="flex items-center gap-1 font-body text-label-sm text-on-surface-variant">
              <span>Questions</span>
              <select
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                disabled={isGenerating}
                className="rounded-md border border-outline-variant bg-surface-container-lowest px-2 py-1 font-metric text-label-sm tabular-nums text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value={5}>5</option>
                <option value={6}>6</option>
                <option value={8}>8</option>
                <option value={10}>10</option>
              </select>
            </label>

            <Button
              variant="secondary"
              size="sm"
              disabled={isGenerating}
              onClick={handleRegenerate}
            >
              <Icon
                name={isGenerating ? 'progress_activity' : 'refresh'}
                className={`text-[16px] ${isGenerating ? 'animate-spin' : ''}`}
              />
              <span>{assessment ? 'Regenerate' : 'Generate'}</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              aria-label="Close assessment"
              onClick={onClose}
            >
              <Icon name="close" className="text-[18px]" />
            </Button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-gutter-lg py-gutter-lg">
          {isGenerating ? (
            <div aria-busy="true" aria-label="Generating chapter assessment" className="flex flex-col gap-gutter-lg">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="flex flex-col gap-gutter-sm rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-md"
                >
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <Skeleton className="h-5 w-4/5" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <Skeleton className="h-10 w-full rounded-lg" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center gap-gutter-md py-gutter-xl text-center">
              <Icon name="error" className="text-[32px] text-error" />
              <p role="alert" className="max-w-md font-body text-body-md text-error">
                {error}
              </p>
              <Button variant="primary" size="sm" onClick={handleRegenerate}>
                Try again
              </Button>
            </div>
          ) : !assessment || questions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-gutter-md py-gutter-xl text-center">
              <Icon name="quiz" className="text-[36px] text-primary" />
              <p className="font-body text-body-md text-on-surface-variant">
                Click Generate to create multiple-choice questions for this chapter.
              </p>
              <Button variant="primary" onClick={handleRegenerate}>
                Generate assessment
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-lg">
              {submitted ? (
                <div className="flex flex-wrap items-center justify-between gap-gutter-md rounded-xl border border-outline-variant bg-surface-container-low p-gutter-md">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-headline text-title-lg text-on-surface">
                      Score: {correctCount} / {questions.length} ({scorePercent}%)
                    </span>
                    <span className="font-body text-body-md text-on-surface-variant">
                      Review the explanations below to reinforce tricky concepts.
                    </span>
                  </div>
                  <Badge variant={scorePercent >= 70 ? 'success' : 'warning'}>
                    <span className="font-metric tabular-nums">
                      {scorePercent >= 70 ? 'Great mastery' : 'Keep practicing'}
                    </span>
                  </Badge>
                </div>
              ) : null}

              <ol className="flex flex-col gap-gutter-lg">
                {questions.map((q, qIdx) => {
                  const chosen = selectedAnswers[q.id]
                  const isCorrect = submitted && chosen === q.correct_index
                  return (
                    <li
                      key={q.id}
                      className="flex flex-col gap-gutter-sm rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-md"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
                        <p className="flex-1 font-body text-body-lg font-semibold text-on-surface">
                          <span className="mr-1.5 font-metric tabular-nums text-primary">
                            {qIdx + 1}.
                          </span>
                          {q.question}
                        </p>
                        <div className="flex shrink-0 items-center gap-gutter-xs">
                          <Badge variant="neutral">{q.difficulty}</Badge>
                          {q.page_ref ? (
                            onOpenPdfAtPage ? (
                              <button
                                type="button"
                                onClick={() => onOpenPdfAtPage(q.page_ref!)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-outline-variant bg-surface-container-low px-gutter-sm py-0.5 font-metric text-label-sm tabular-nums text-primary hover:border-primary"
                              >
                                p. {q.page_ref}
                              </button>
                            ) : (
                              <Badge variant="neutral">
                                <span className="font-metric tabular-nums">p. {q.page_ref}</span>
                              </Badge>
                            )
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-col gap-gutter-xs" role="radiogroup">
                        {q.options.map((opt, optIdx) => {
                          const isSelected = chosen === optIdx
                          const isRightOption = submitted && optIdx === q.correct_index
                          const isWrongSelection = submitted && isSelected && optIdx !== q.correct_index

                          const optionClasses = isRightOption
                            ? 'border-primary bg-surface-variant'
                            : isWrongSelection
                              ? 'border-error bg-error-container'
                              : isSelected
                                ? 'border-primary bg-surface-variant/60'
                                : 'border-outline-variant bg-surface-container-low/40 hover:border-primary'

                          return (
                            <button
                              key={`${q.id}-${optIdx}`}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              disabled={submitted}
                              onClick={() => handleSelectOption(q.id, optIdx)}
                              className={`flex w-full cursor-pointer items-center justify-between gap-gutter-sm rounded-lg border px-gutter-md py-gutter-sm text-left transition-colors duration-[120ms] disabled:cursor-default ${optionClasses}`}
                            >
                              <span className="flex items-start gap-gutter-sm font-body text-body-md text-on-surface">
                                <span className="font-metric text-label-sm font-semibold text-on-surface-variant">
                                  {OPTION_LETTERS[optIdx]}.
                                </span>
                                <span>{opt}</span>
                              </span>
                              {isRightOption ? (
                                <Icon name="check_circle" className="text-[18px] text-primary" />
                              ) : isWrongSelection ? (
                                <Icon name="cancel" className="text-[18px] text-error" />
                              ) : (
                                <Icon
                                  name={isSelected ? 'radio_button_checked' : 'radio_button_unchecked'}
                                  className={`text-[18px] ${isSelected ? 'text-primary' : 'text-outline'}`}
                                />
                              )}
                            </button>
                          )
                        })}
                      </div>

                      {submitted ? (
                        <p
                          className={`rounded-md px-gutter-sm py-gutter-xs font-body text-body-md ${
                            isCorrect
                              ? 'bg-surface-variant/50 text-primary'
                              : 'bg-surface-container-low text-on-surface-variant'
                          }`}
                        >
                          <span className="font-semibold">
                            {isCorrect ? 'Correct: ' : 'Explanation: '}
                          </span>
                          {q.explanation}
                        </p>
                      ) : null}
                    </li>
                  )
                })}
              </ol>
            </div>
          )}
        </div>

        {assessment && questions.length > 0 && !isGenerating ? (
          <footer className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-surface-container bg-surface-container-low px-gutter-lg py-gutter-md">
            <div className="flex flex-col gap-0.5">
              <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                {answeredCount} of {questions.length} answered
              </span>
              {submitError ? (
                <span role="alert" className="font-body text-label-sm text-error">
                  {submitError}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-gutter-sm">
              {submitted ? (
                <Button variant="secondary" size="md" onClick={handleRetake}>
                  Retake
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="md"
                  disabled={answeredCount === 0 || isSubmitting}
                  onClick={() => void handleSubmit()}
                >
                  {isSubmitting ? 'Saving...' : 'Submit assessment'}
                </Button>
              )}
              <Button variant="ghost" size="md" onClick={onClose}>
                Done
              </Button>
            </div>
          </footer>
        ) : null}
      </div>
    </div>
  )
}
