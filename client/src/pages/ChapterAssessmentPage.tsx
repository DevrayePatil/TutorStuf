import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Badge, Button, ButtonLink, Card, Icon } from '../components/ui'
import { ASSESSMENT_QUESTIONS, ORGO_CHAPTERS, SUBJECTS } from '../data/learningData'

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const

export function ChapterAssessmentPage() {
  const { subjectId, chapterId } = useParams<{ subjectId: string; chapterId: string }>()

  const subject = SUBJECTS.find((s) => s.id === subjectId) ?? SUBJECTS.find((s) => s.id === 'orgo2')!
  const chapter = ORGO_CHAPTERS.find((c) => c.id === chapterId) ?? ORGO_CHAPTERS.find((c) => c.id === '7')!

  const [currentIdx, setCurrentIdx] = useState(3)
  const [answers, setAnswers] = useState<(number | null)[]>(() =>
    ASSESSMENT_QUESTIONS.map((_, idx) => {
      if (idx === 0) return 0
      if (idx === 1) return 1
      if (idx === 2) return 0
      return null
    }),
  )
  const [flagged, setFlagged] = useState<Set<number>>(() => new Set())
  const [submitted, setSubmitted] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(11 * 60 + 42)

  useEffect(() => {
    if (submitted) return
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [submitted])

  const formattedTime = useMemo(() => {
    const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
    const secs = String(secondsLeft % 60).padStart(2, '0')
    return `${mins}:${secs} left`
  }, [secondsLeft])

  const answeredCount = answers.filter((a) => a !== null).length
  const remainingCount = ASSESSMENT_QUESTIONS.length - answeredCount
  const currentQuestion = ASSESSMENT_QUESTIONS[currentIdx]
  const selectedAnswer = answers[currentIdx]
  const isFlagged = flagged.has(currentIdx)

  const scoreSummary = useMemo(() => {
    const correctCount = ASSESSMENT_QUESTIONS.reduce(
      (sum, q, idx) => sum + (answers[idx] === q.correct ? 1 : 0),
      0,
    )
    const percent = Math.round((correctCount / ASSESSMENT_QUESTIONS.length) * 100)
    return { correctCount, percent, passed: percent >= 75 }
  }, [answers])

  function selectOption(optionIdx: number) {
    setAnswers((prev) => prev.map((value, idx) => (idx === currentIdx ? optionIdx : value)))
  }

  function clearChoice() {
    setAnswers((prev) => prev.map((value, idx) => (idx === currentIdx ? null : value)))
  }

  function toggleFlag() {
    setFlagged((prev) => {
      const next = new Set(prev)
      if (next.has(currentIdx)) {
        next.delete(currentIdx)
      } else {
        next.add(currentIdx)
      }
      return next
    })
  }

  return (
    <div className="flex flex-col gap-gutter-xl">
      <div className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg md:flex-row md:items-center">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Link
              to={`/subjects/${subject.id}/chapters/${chapter.id}`}
              className="inline-flex items-center gap-gutter-xs font-body text-label-lg text-on-surface-variant transition-colors duration-[120ms] hover:text-primary"
            >
              <Icon name="arrow_back" className="text-[18px]" />
              <span>{subject.title}</span>
            </Link>
            <span className="font-body text-label-sm text-on-surface-variant">/</span>
            <span className="font-body text-label-sm tabular-nums text-on-surface-variant">
              Chapter {chapter.num} · Unit Assessment
            </span>
          </div>
          <h1 className="text-balance font-headline text-headline-lg text-on-surface">
            {chapter.title}
          </h1>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-gutter-sm">
          <Badge variant="warning" icon="timer" iconSize="text-[16px]">
            <span className="font-metric tabular-nums">{formattedTime}</span>
          </Badge>
          <Badge variant="success">
            <span className="font-metric tabular-nums">
              Question {currentIdx + 1} of {ASSESSMENT_QUESTIONS.length}
            </span>
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
        {/* Primary Column: Active Question or Results */}
        <div className="flex flex-col gap-gutter-lg lg:col-span-8">
          {!submitted ? (
            <Card
              as="section"
              aria-labelledby="question-topic-heading"
              padding="xl"
              className="flex flex-col gap-gutter-lg"
            >
              <header className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-surface-container pb-gutter-md">
                <div className="flex items-center gap-gutter-sm">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-metric text-label-lg tabular-nums text-on-primary">
                    {String(currentIdx + 1).padStart(2, '0')}
                  </span>
                  <div className="flex flex-col">
                    <h2 id="question-topic-heading" className="font-headline text-title-md text-on-surface">
                      {currentQuestion.topic}
                    </h2>
                    <span className="font-body text-label-sm text-on-surface-variant">
                      Single choice · 1 point
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  aria-pressed={isFlagged}
                  onClick={toggleFlag}
                  className={`inline-flex cursor-pointer items-center gap-gutter-xs rounded-md border px-gutter-md py-gutter-xs font-body text-label-sm transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isFlagged
                      ? 'border-secondary bg-secondary-container text-on-secondary-container'
                      : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  <Icon name="flag" className="text-[16px]" />
                  <span>{isFlagged ? 'Flagged' : 'Flag for review'}</span>
                </button>
              </header>

              <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface">
                {currentQuestion.stem}
              </p>

              <div className="flex flex-col gap-gutter-sm" role="radiogroup" aria-labelledby="question-topic-heading">
                {currentQuestion.options.map((option, optIdx) => {
                  const isSelected = selectedAnswer === optIdx
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => selectOption(optIdx)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-gutter-md rounded-xl border px-gutter-lg py-gutter-md text-left transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        isSelected
                          ? 'border-primary bg-surface-variant'
                          : 'border-outline-variant bg-surface-container-lowest hover:border-primary'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-gutter-md">
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-metric text-label-sm ${
                            isSelected
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface-container-low text-on-surface'
                          }`}
                        >
                          {OPTION_LETTERS[optIdx]}
                        </span>
                        <span className="font-body text-body-md text-on-surface">{option}</span>
                      </div>
                      <Icon
                        name={isSelected ? 'check_circle' : 'radio_button_unchecked'}
                        className={`text-[20px] ${isSelected ? 'text-primary' : 'text-outline'}`}
                      />
                    </button>
                  )
                })}
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-surface-container pt-gutter-md">
                <div className="flex items-center gap-gutter-sm">
                  <Button
                    variant="secondary"
                    disabled={currentIdx === 0}
                    onClick={() => setCurrentIdx((prev) => Math.max(0, prev - 1))}
                  >
                    <Icon name="arrow_back" className="text-[18px]" />
                    <span>Previous</span>
                  </Button>

                  <Button variant="ghost" disabled={selectedAnswer === null} onClick={clearChoice}>
                    Clear choice
                  </Button>
                </div>

                {currentIdx < ASSESSMENT_QUESTIONS.length - 1 ? (
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() => setCurrentIdx((prev) => prev + 1)}
                  >
                    <span>Save &amp; next</span>
                    <Icon name="arrow_forward" className="text-[18px]" />
                  </Button>
                ) : (
                  <Button variant="primary" size="lg" onClick={() => setSubmitted(true)}>
                    <Icon name="check_circle" className="text-[18px]" />
                    <span>Submit unit test</span>
                  </Button>
                )}
              </footer>
            </Card>
          ) : (
            <Card
              as="section"
              aria-labelledby="results-heading"
              padding="xl"
              className="flex flex-col gap-gutter-lg"
            >
              <header className="flex flex-wrap items-start justify-between gap-gutter-md border-b border-surface-container pb-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <Badge
                    variant={scoreSummary.passed ? 'success' : 'warning'}
                    icon={scoreSummary.passed ? 'verified' : 'schedule'}
                    className="w-fit"
                  >
                    {scoreSummary.passed
                      ? 'Assessment complete · Passed'
                      : 'Assessment complete · Review recommended'}
                  </Badge>
                  <h2 id="results-heading" className="font-headline text-headline-md text-on-surface">
                    Chapter {chapter.num} Unit Test Results
                  </h2>
                </div>
                <div className="flex flex-col items-end">
                  <span
                    className={`font-metric text-metric-lg tabular-nums ${
                      scoreSummary.passed ? 'text-primary' : 'text-secondary'
                    }`}
                  >
                    {scoreSummary.percent}%
                  </span>
                  <span className="font-body text-label-sm tabular-nums text-on-surface-variant">
                    {scoreSummary.correctCount} of {ASSESSMENT_QUESTIONS.length} correct
                  </span>
                </div>
              </header>

              <div className="flex flex-col gap-gutter-sm">
                <h3 className="font-headline text-title-md text-on-surface">
                  Topic breakdown from this attempt
                </h3>
                <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
                  {ASSESSMENT_QUESTIONS.slice(0, 3).map((q, idx) => {
                    const isCorrect = answers[idx] === q.correct
                    return (
                      <div
                        key={q.topic}
                        className="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md"
                      >
                        <span
                          className={`font-body text-label-lg ${isCorrect ? 'text-primary' : 'text-secondary'}`}
                        >
                          {q.topic}
                        </span>
                        <span className="font-metric text-metric-md tabular-nums text-on-surface">
                          {isCorrect ? '100%' : '0%'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-surface-container pt-gutter-md">
                <Button variant="secondary" onClick={() => setSubmitted(false)}>
                  Review questions
                </Button>
                <ButtonLink to="/profile" variant="primary" size="lg">
                  <span>View updated profile</span>
                  <Icon name="arrow_forward" className="text-[18px]" />
                </ButtonLink>
              </footer>
            </Card>
          )}
        </div>

        {/* Right: Question Navigator & Summary */}
        <aside aria-label="Question navigator and submission" className="flex flex-col gap-gutter-md lg:col-span-4">
          <Card as="div" padding="lg" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-md text-on-surface">Question navigator</h2>
              <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                {answeredCount}/{ASSESSMENT_QUESTIONS.length} answered
              </span>
            </div>

            <div className="grid grid-cols-4 gap-gutter-sm">
              {ASSESSMENT_QUESTIONS.map((q, idx) => {
                const isCurrent = idx === currentIdx
                const isAnswered = answers[idx] !== null
                const isTileFlagged = flagged.has(idx)

                let tileStyle =
                  'border-outline-variant bg-surface-container-low text-on-surface-variant hover:border-primary'
                if (isCurrent) {
                  tileStyle = 'border-primary bg-primary text-on-primary'
                } else if (isTileFlagged) {
                  tileStyle =
                    'border-secondary bg-secondary-container text-on-secondary-container'
                } else if (isAnswered) {
                  tileStyle = 'border-primary bg-surface-variant text-primary'
                }

                return (
                  <button
                    key={q.topic}
                    type="button"
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => {
                      setSubmitted(false)
                      setCurrentIdx(idx)
                    }}
                    className={`h-10 cursor-pointer rounded-lg border font-metric text-label-lg tabular-nums transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${tileStyle}`}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-gutter-md border-t border-surface-container pt-gutter-sm">
              <div className="flex items-center gap-gutter-xs">
                <span className="inline-block h-3 w-3 rounded-sm bg-primary" />
                <span className="font-body text-label-sm text-on-surface-variant">Current</span>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <span className="inline-block h-3 w-3 rounded-sm border border-primary bg-surface-variant" />
                <span className="font-body text-label-sm text-on-surface-variant">Answered</span>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <span className="inline-block h-3 w-3 rounded-sm bg-secondary-container" />
                <span className="font-body text-label-sm text-on-surface-variant">Flagged</span>
              </div>
            </div>
          </Card>

          <Card variant="tonal" padding="lg" as="div" className="flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-headline text-title-md text-on-surface">Assessment summary</h2>
                <p className="font-body text-body-md tabular-nums text-on-surface-variant">
                  {answeredCount} answered · {flagged.size} flagged · {remainingCount} remaining
                </p>
              </div>
              <Icon name="fact_check" className="text-[20px] text-primary" />
            </div>

            <div className="flex items-center justify-between gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-sm">
              <span className="font-body text-body-md text-on-surface-variant">
                Passing threshold
              </span>
              <span className="font-metric text-label-lg tabular-nums text-primary">
                75% (9/12)
              </span>
            </div>

            <Button variant="primary" fullWidth onClick={() => setSubmitted(true)}>
              <Icon name="check_circle" className="text-[18px]" />
              <span>Submit unit test</span>
            </Button>
          </Card>
        </aside>
      </div>
    </div>
  )
}
