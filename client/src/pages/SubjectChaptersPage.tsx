import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Badge, ButtonLink, Card, Icon, ProgressBar, Tabs } from '../components/ui'
import type { TabOption } from '../components/ui'
import { ORGO_CHAPTERS, SUBJECTS } from '../data/learningData'

type ChapterFilter = 'all' | 'upcoming' | 'completed'

export function SubjectChaptersPage() {
  const { subjectId } = useParams<{ subjectId: string }>()
  const [filter, setFilter] = useState<ChapterFilter>('all')

  const subject = SUBJECTS.find((s) => s.id === subjectId) ?? SUBJECTS.find((s) => s.id === 'orgo2')!
  const activeSubjectId = subject.id

  const counts = useMemo(() => {
    const completed = ORGO_CHAPTERS.filter((c) => c.status === 'completed').length
    const upNext = ORGO_CHAPTERS.length - completed
    return { all: ORGO_CHAPTERS.length, upNext, completed }
  }, [])

  const tabOptions: TabOption<ChapterFilter>[] = [
    { id: 'all', label: `All (${counts.all})` },
    { id: 'upcoming', label: `Up next (${counts.upNext})` },
    { id: 'completed', label: `Completed (${counts.completed})` },
  ]

  const orderedChapters = useMemo(() => {
    const active = ORGO_CHAPTERS.filter((c) => c.status === 'active')
    const completed = ORGO_CHAPTERS.filter((c) => c.status === 'completed').reverse()
    const upcoming = ORGO_CHAPTERS.filter((c) => c.status === 'upcoming')
    return [...active, ...completed, ...upcoming]
  }, [])

  const visibleChapters = useMemo(() => {
    if (filter === 'all') return orderedChapters
    if (filter === 'completed') return orderedChapters.filter((c) => c.status === 'completed')
    return orderedChapters.filter((c) => c.status !== 'completed')
  }, [filter, orderedChapters])

  const heroPercent = subject.progressPercent ?? 60
  const heroAvg = subject.score ?? 86

  return (
    <div className="flex flex-col gap-section">
      <Card
        as="section"
        aria-labelledby="subject-heading"
        padding="xl"
        className="flex flex-col gap-gutter-xl"
      >
        <div className="flex flex-col justify-between gap-gutter-lg lg:flex-row lg:items-center">
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <Link
                to="/"
                className="inline-flex items-center gap-gutter-xs font-body text-label-lg text-on-surface-variant transition-colors duration-[120ms] hover:text-primary"
              >
                <Icon name="arrow_back" className="text-[18px]" />
                <span>All subjects</span>
              </Link>
              <span className="font-body text-label-sm text-on-surface-variant">/</span>
              <Badge variant="warning" icon="schedule">
                Learning now
              </Badge>
            </div>

            <h1
              id="subject-heading"
              className="font-display text-display-lg-mobile text-on-surface md:text-display-lg"
            >
              {subject.title}
            </h1>
            <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface-variant">
              {subject.heroDescription ?? subject.summary}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-gutter-md sm:flex-row sm:items-center">
            <div className="flex items-center gap-gutter-lg rounded-lg bg-surface-container-low px-gutter-lg py-gutter-md">
              <div className="flex flex-col">
                <span className="font-body text-label-sm text-on-surface-variant">
                  Assessment avg
                </span>
                <span className="font-metric text-metric-lg tabular-nums text-secondary">
                  {heroAvg}%
                </span>
              </div>
              <div className="h-10 w-px bg-outline-variant" />
              <div className="flex flex-col">
                <span className="font-body text-label-sm text-on-surface-variant">
                  Chapters done
                </span>
                <span className="font-metric text-metric-lg tabular-nums text-on-surface">
                  {counts.completed}/{counts.all}
                </span>
              </div>
            </div>

            <ButtonLink
              to={`/subjects/${activeSubjectId}/chapters/7`}
              variant="primary"
              size="lg"
              className="py-gutter-md"
            >
              Resume Chapter 7
            </ButtonLink>
          </div>
        </div>

        <div className="flex flex-col gap-gutter-xs border-t border-surface-container pt-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <span className="font-body text-label-sm text-on-surface-variant">
              Overall subject progress
            </span>
            <span className="font-metric text-label-sm tabular-nums text-on-surface">
              {heroPercent}% complete · {counts.upNext} chapters remaining
            </span>
          </div>
          <ProgressBar
            value={heroPercent}
            label="Overall subject progress"
            tone="accent"
            height="md"
          />
        </div>
      </Card>

      <div className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg sm:flex-row sm:items-center">
        <div>
          <h2 className="font-headline text-headline-lg text-on-surface">
            Chapters &amp; unit tests
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Each chapter pairs structured study lessons with a graded assessment.
          </p>
        </div>

        <Tabs
          ariaLabel="Filter chapters"
          options={tabOptions}
          value={filter}
          onChange={setFilter}
        />
      </div>

      <section aria-label="Subject chapters" className="flex flex-col gap-gutter-md">
        {visibleChapters.map((chapter) => {
          if (chapter.status === 'active') {
            return (
              <Card
                key={chapter.id}
                variant="highlight"
                padding="xl"
                className="flex flex-col gap-gutter-md"
              >
                <div className="flex flex-col justify-between gap-gutter-lg lg:flex-row lg:items-center">
                  <div className="flex items-start gap-gutter-md">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary-container font-metric text-metric-md tabular-nums text-on-secondary-container">
                      {chapter.num}
                    </span>
                    <div className="flex flex-col gap-gutter-xs">
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <h3 className="font-headline text-title-lg text-on-surface">
                          {chapter.title}
                        </h3>
                        <Badge variant="warning" icon="schedule">
                          Learning now
                        </Badge>
                      </div>
                      <p className="font-body text-body-md tabular-nums text-on-surface-variant">
                        {chapter.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-gutter-sm sm:gap-gutter-md">
                    <span className="font-body text-label-sm tabular-nums text-on-surface-variant">
                      {chapter.estimateLabel}
                    </span>
                    <ButtonLink
                      to={`/subjects/${activeSubjectId}/chapters/${chapter.id}`}
                      variant="primary"
                      size="lg"
                    >
                      Continue lesson
                    </ButtonLink>
                    <ButtonLink
                      to={`/subjects/${activeSubjectId}/chapters/${chapter.id}/assessment`}
                      variant="secondary"
                    >
                      Start unit test
                    </ButtonLink>
                  </div>
                </div>
              </Card>
            )
          }

          if (chapter.status === 'completed') {
            const isHighScore = (chapter.score ?? 0) >= 80
            return (
              <Card
                key={chapter.id}
                variant="elevated"
                padding="lg"
                className="flex flex-col justify-between gap-gutter-md lg:flex-row lg:items-center"
              >
                <div className="flex items-start gap-gutter-md">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-variant font-metric text-metric-md tabular-nums text-primary">
                    {chapter.num}
                  </span>
                  <div className="flex flex-col gap-gutter-xs">
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <h3 className="font-headline text-title-lg text-on-surface">
                        {chapter.title}
                      </h3>
                      {chapter.isStrongPoint ? (
                        <Badge variant="success" icon="verified">
                          Strong point
                        </Badge>
                      ) : null}
                    </div>
                    <p className="font-body text-body-md tabular-nums text-on-surface-variant">
                      {chapter.description}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-gutter-lg">
                  <div className="flex flex-col items-end">
                    <span
                      className={`font-metric text-metric-md tabular-nums ${
                        isHighScore ? 'text-primary' : 'text-secondary'
                      }`}
                    >
                      {chapter.score}%
                    </span>
                    <span className="font-body text-label-sm text-on-surface-variant">
                      Assessment score
                    </span>
                  </div>
                  <ButtonLink
                    to={
                      isHighScore
                        ? `/subjects/${activeSubjectId}/chapters/${chapter.id}`
                        : `/subjects/${activeSubjectId}/chapters/${chapter.id}/assessment`
                    }
                    variant="secondary"
                  >
                    {isHighScore ? 'Review chapter' : 'Retake test'}
                  </ButtonLink>
                </div>
              </Card>
            )
          }

          return (
            <Card
              key={chapter.id}
              variant="tonal"
              padding="lg"
              className="flex flex-col justify-between gap-gutter-md lg:flex-row lg:items-center"
            >
              <div className="flex items-start gap-gutter-md">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container font-metric text-metric-md tabular-nums text-on-surface-variant">
                  {chapter.num}
                </span>
                <div className="flex flex-col gap-gutter-xs">
                  <h3 className="font-headline text-title-lg text-on-surface">
                    {chapter.title}
                  </h3>
                  <p className="font-body text-body-md tabular-nums text-on-surface-variant">
                    {chapter.description}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-gutter-md">
                <span className="font-body text-label-sm tabular-nums text-on-surface-variant">
                  {chapter.estimateLabel}
                </span>
                <ButtonLink
                  to={`/subjects/${activeSubjectId}/chapters/${chapter.id}`}
                  variant="secondary"
                >
                  Preview chapter
                </ButtonLink>
              </div>
            </Card>
          )
        })}
      </section>
    </div>
  )
}
