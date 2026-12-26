import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ChapterAudioPlayer } from '../components/books/ChapterAudioPlayer'
import { Badge, Button, ButtonLink, Card, Icon } from '../components/ui'
import { ORGO_CHAPTERS, SUBJECTS } from '../data/learningData'

export function ChapterDetailPage() {
  const { subjectId, chapterId } = useParams<{ subjectId: string; chapterId: string }>()
  const navigate = useNavigate()

  const subject = SUBJECTS.find((s) => s.id === subjectId) ?? SUBJECTS.find((s) => s.id === 'orgo2')!
  const chapter = useMemo(
    () => ORGO_CHAPTERS.find((c) => c.id === chapterId) ?? ORGO_CHAPTERS.find((c) => c.id === '7')!,
    [chapterId],
  )

  const defaultSessionIndex = useMemo(() => {
    const activeIdx = chapter.sessions.findIndex((s) => s.state === 'active')
    return activeIdx >= 0 ? activeIdx : 0
  }, [chapter])

  const [sessionStateByChapter, setSessionStateByChapter] = useState<Record<string, number>>({})
  const [quizAnswer, setQuizAnswer] = useState<'correct' | 'wrong' | null>(null)
  const spokenContentRef = useRef<HTMLDivElement>(null)

  const activeSessionIdx = sessionStateByChapter[chapter.id] ?? defaultSessionIndex
  const activeSession = chapter.sessions[activeSessionIdx] ?? chapter.sessions[0]

  function setSessionIdx(idx: number) {
    setSessionStateByChapter((prev) => ({ ...prev, [chapter.id]: idx }))
    setQuizAnswer(null)
  }

  function handleChapterSelect(nextChapterId: string) {
    setQuizAnswer(null)
    navigate(`/subjects/${subject.id}/chapters/${nextChapterId}`)
  }

  const progressBadgeText =
    chapter.status === 'completed' && chapter.score !== undefined
      ? `${chapter.lessonsCompleted} of ${chapter.lessonsTotal} lessons read · ${chapter.score}%`
      : `${chapter.lessonsCompleted} of ${chapter.lessonsTotal} lessons read`

  return (
    <div className="flex flex-col gap-gutter-xl">
      <div className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg sm:flex-row sm:items-center">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Link
              to={`/subjects/${subject.id}`}
              className="inline-flex items-center gap-gutter-xs font-body text-label-lg text-on-surface-variant transition-colors duration-[120ms] hover:text-primary"
            >
              <Icon name="arrow_back" className="text-[18px]" />
              <span>{subject.title}</span>
            </Link>
            <span className="font-body text-label-sm text-on-surface-variant">/</span>
            <span className="font-body text-label-sm tabular-nums text-on-surface-variant">
              Chapter {chapter.num}
            </span>
          </div>
          <h1 className="font-headline text-headline-lg text-on-surface">{chapter.title}</h1>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-gutter-sm">
          <Badge variant={chapter.status === 'completed' ? 'success' : 'warning'} icon={chapter.status === 'completed' ? 'verified' : 'schedule'}>
            <span className="tabular-nums">{progressBadgeText}</span>
          </Badge>
          <ButtonLink to={`/subjects/${subject.id}/chapters/${chapter.id}/tutor`} variant="soft">
            <Icon name="smart_toy" className="text-[18px]" />
            <span>Ask AI Tutor</span>
          </ButtonLink>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
        {/* Left: All Chapters Switcher */}
        <Card
          as="aside"
          aria-label="All chapters"
          padding="md"
          className="flex flex-col gap-gutter-md lg:col-span-3"
        >
          <div className="flex items-center justify-between gap-gutter-sm px-gutter-xs">
            <h2 className="font-headline text-title-md text-on-surface">All chapters</h2>
            <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
              6/10
            </span>
          </div>

          <nav aria-label="Chapter switcher" className="flex flex-col gap-gutter-xs">
            {ORGO_CHAPTERS.map((item) => {
              const isSelected = item.id === chapter.id
              const iconName =
                item.status === 'completed'
                  ? 'check_circle'
                  : item.status === 'active'
                    ? 'menu_book'
                    : 'radio_button_unchecked'
              const iconTone =
                item.status === 'upcoming' && !isSelected ? 'text-outline' : 'text-primary'
              const rightLabel =
                item.score !== undefined ? `${item.score}%` : `${item.progressPercent}%`
              const rightTone =
                item.score !== undefined && item.score < 80
                  ? 'text-secondary'
                  : item.status === 'upcoming' && !isSelected
                    ? 'text-on-surface-variant'
                    : 'text-primary'

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => handleChapterSelect(item.id)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-gutter-xs rounded-lg px-gutter-sm py-gutter-sm text-left transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isSelected
                      ? 'bg-surface-variant font-semibold text-primary'
                      : item.status === 'upcoming'
                        ? 'text-on-surface-variant hover:bg-surface-container-low'
                        : 'text-on-surface hover:bg-surface-container-low'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-gutter-xs">
                    <Icon name={iconName} className={`text-[16px] ${iconTone}`} />
                    <span className="truncate font-body text-body-md">{item.shortTitle}</span>
                  </div>
                  <span className={`shrink-0 font-metric text-label-sm tabular-nums ${rightTone}`}>
                    {rightLabel}
                  </span>
                </button>
              )
            })}
          </nav>
        </Card>

        {/* Middle: Active Session Content */}
        <Card
          as="article"
          aria-labelledby="session-content-heading"
          padding="xl"
          className="flex flex-col gap-gutter-lg lg:col-span-6"
        >
          <header className="flex flex-col gap-gutter-xs border-b border-surface-container pb-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-body text-label-sm tabular-nums text-primary">
                Chapter {chapter.num} · Session {activeSessionIdx + 1} of {chapter.sessions.length}
              </span>
              <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                Est. {activeSession.duration.replace('m', ' min')} read
              </span>
            </div>
            <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <h2 id="session-content-heading" className="font-headline text-headline-md text-on-surface">
                {activeSession.title}
              </h2>
              <ChapterAudioPlayer
                key={`${chapter.id}-${activeSessionIdx}`}
                text={`${activeSession.intro} ${activeSession.detail}`}
                highlightContainerRef={spokenContentRef}
              />
            </div>
          </header>

          <div ref={spokenContentRef} className="flex max-w-prose flex-col gap-gutter-md">
            <p className="text-pretty font-body text-body-lg text-on-surface">
              {activeSession.intro}
            </p>

            <div
              data-tts-ignore="true"
              className="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md"
            >
              <h3 className="font-headline text-title-md text-on-surface">Key reaction takeaway</h3>
              <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-lg text-primary">Low temp (0–10 °C)</span>
                  <p className="font-body text-body-md text-on-surface-variant">
                    Stops at aldol addition, preserving the β-hydroxy group.
                  </p>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-lg text-secondary">With heat (60+ °C)</span>
                  <p className="font-body text-body-md text-on-surface-variant">
                    Drives E1cb dehydration to an α,β-unsaturated carbonyl.
                  </p>
                </div>
              </div>
            </div>

            <p className="text-pretty font-body text-body-md text-on-surface-variant">
              {activeSession.detail}
            </p>
          </div>

          <section
            aria-labelledby="concept-check-heading"
            className="flex flex-col gap-gutter-md rounded-xl border border-outline-variant bg-surface-container-low p-gutter-md"
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs">
                <Icon name="quiz" className="text-[18px] text-primary" />
                <h3 id="concept-check-heading" className="font-headline text-title-md text-on-surface">
                  Quick concept check
                </h3>
              </div>
              <span className="font-body text-label-sm text-on-surface-variant">1 question</span>
            </div>

            <p className="font-body text-body-md text-on-surface">
              Which product forms when acetaldehyde reacts with aqueous NaOH at 5 °C without heating?
            </p>

            <div className="flex flex-col gap-gutter-xs" role="radiogroup" aria-labelledby="concept-check-heading">
              <button
                type="button"
                role="radio"
                aria-checked={quizAnswer === 'correct'}
                onClick={() => setQuizAnswer('correct')}
                className={`flex w-full cursor-pointer items-center justify-between gap-gutter-sm rounded-lg border px-gutter-md py-gutter-sm text-left transition-colors duration-[120ms] ${
                  quizAnswer === 'correct'
                    ? 'border-primary bg-surface-variant'
                    : 'border-outline-variant bg-surface-container-lowest hover:border-primary'
                }`}
              >
                <span className="font-body text-body-md text-on-surface">
                  3-hydroxybutanal (addition product)
                </span>
                <Icon
                  name={quizAnswer === 'correct' ? 'check_circle' : 'radio_button_unchecked'}
                  className={`text-[18px] ${quizAnswer === 'correct' ? 'text-primary' : 'text-outline'}`}
                />
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={quizAnswer === 'wrong'}
                onClick={() => setQuizAnswer('wrong')}
                className={`flex w-full cursor-pointer items-center justify-between gap-gutter-sm rounded-lg border px-gutter-md py-gutter-sm text-left transition-colors duration-[120ms] ${
                  quizAnswer === 'wrong'
                    ? 'border-error bg-error-container'
                    : 'border-outline-variant bg-surface-container-lowest hover:border-primary'
                }`}
              >
                <span className="font-body text-body-md text-on-surface">
                  But-2-enal (dehydration product)
                </span>
                <Icon
                  name={quizAnswer === 'wrong' ? 'cancel' : 'radio_button_unchecked'}
                  className={`text-[18px] ${quizAnswer === 'wrong' ? 'text-error' : 'text-outline'}`}
                />
              </button>
            </div>

            {quizAnswer ? (
              <p
                role="status"
                className={`font-body text-body-md ${quizAnswer === 'correct' ? 'text-primary' : 'text-error'}`}
              >
                {quizAnswer === 'correct'
                  ? 'Correct — at 5 °C without heating, the reaction stops at the β-hydroxy aldehyde (3-hydroxybutanal).'
                  : 'Not quite — but-2-enal only forms when heated to drive E1cb dehydration.'}
              </p>
            ) : null}
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-surface-container pt-gutter-md">
            <Button
              variant="secondary"
              disabled={activeSessionIdx === 0}
              onClick={() => setSessionIdx(Math.max(0, activeSessionIdx - 1))}
            >
              <Icon name="arrow_back" className="text-[18px]" />
              <span>Previous</span>
            </Button>

            {activeSessionIdx < chapter.sessions.length - 1 ? (
              <Button
                variant="primary"
                size="lg"
                onClick={() => setSessionIdx(activeSessionIdx + 1)}
              >
                <span>Complete &amp; next</span>
                <Icon name="arrow_forward" className="text-[18px]" />
              </Button>
            ) : (
              <ButtonLink
                to={`/subjects/${subject.id}/chapters/${chapter.id}/assessment`}
                variant="primary"
                size="lg"
              >
                <span>Start unit test</span>
                <Icon name="arrow_forward" className="text-[18px]" />
              </ButtonLink>
            )}
          </footer>
        </Card>

        {/* Right: Chapter Sessions & Unit Test Card */}
        <aside aria-label="Chapter sessions" className="flex flex-col gap-gutter-md lg:col-span-3">
          <Card as="div" padding="md" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm px-gutter-xs">
              <h2 className="font-headline text-title-md text-on-surface">Chapter sessions</h2>
              <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                {chapter.lessonsCompleted}/{chapter.sessions.length} done
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              {chapter.sessions.map((session, idx) => {
                const isSelected = idx === activeSessionIdx
                const iconName =
                  session.state === 'done'
                    ? 'check_circle'
                    : session.state === 'active'
                      ? 'play_circle'
                      : 'radio_button_unchecked'
                const iconColor =
                  isSelected || session.state === 'done' || session.state === 'active'
                    ? 'text-primary'
                    : 'text-outline'

                return (
                  <button
                    key={session.num}
                    type="button"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => setSessionIdx(idx)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-gutter-xs rounded-lg px-gutter-sm py-gutter-sm text-left transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      isSelected
                        ? 'bg-surface-variant font-semibold text-primary'
                        : session.state === 'upcoming'
                          ? 'text-on-surface-variant hover:bg-surface-container-low'
                          : 'text-on-surface hover:bg-surface-container-low'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-gutter-xs">
                      <Icon name={iconName} className={`text-[16px] ${iconColor}`} />
                      <span className="truncate font-body text-body-md">{session.shortTitle}</span>
                    </div>
                    <span
                      className={`shrink-0 font-metric text-label-sm tabular-nums ${
                        isSelected ? 'text-primary' : 'text-on-surface-variant'
                      }`}
                    >
                      {session.duration}
                    </span>
                  </button>
                )
              })}
            </div>
          </Card>

          <Card variant="tonal" padding="md" as="div" className="flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-title-md text-on-surface">Chapter unit test</h3>
                <p className="font-body text-body-md tabular-nums text-on-surface-variant">
                  12 questions · ~15 min
                </p>
              </div>
              <Icon name="fact_check" className="text-[20px] text-primary" />
            </div>

            <ButtonLink
              to={`/subjects/${subject.id}/chapters/${chapter.id}/assessment`}
              variant="primary"
              fullWidth
            >
              {chapter.ctaLabel}
            </ButtonLink>
          </Card>
        </aside>
      </div>
    </div>
  )
}
