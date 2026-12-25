import { useState } from 'react'
import { useNavigate } from 'react-router'
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Icon,
  ProgressBar,
  StatusDot,
  Tabs,
} from '../components/ui'
import type { TabOption } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { LEARNER_PROFILE, SUBJECTS } from '../data/learningData'
import type { Subject } from '../data/learningData'
import { STUDY_TRACK_LABELS, getUserInitials } from '../types/auth'

type ProfileFilter = 'all' | 'active' | 'completed'

const FILTER_OPTIONS: TabOption<ProfileFilter>[] = [
  { id: 'all', label: 'All subjects (4)' },
  { id: 'active', label: 'Learning now (2)' },
  { id: 'completed', label: 'Completed (2)' },
]

function SubjectProgressCard({
  subject,
  expanded,
  onToggleExpand,
}: {
  subject: Subject
  expanded: boolean
  onToggleExpand: () => void
}) {
  const isCompleted = subject.status === 'completed'
  const isHighScore = (subject.score ?? 0) >= 88
  const breakdownId = `breakdown-${subject.id}`

  return (
    <Card padding="xl" className="flex h-full flex-col justify-between gap-gutter-lg">
      <div className="flex flex-col gap-gutter-md">
        <header className="flex items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <h4 className="font-headline text-title-lg text-on-surface">{subject.title}</h4>
              {isCompleted ? (
                <Badge variant="success" icon="verified">
                  Completed · Distinction
                </Badge>
              ) : (
                <Badge variant="warning" icon="schedule">
                  Learning now
                </Badge>
              )}
            </div>
            <p className="font-body text-body-md tabular-nums text-on-surface-variant">
              {isCompleted
                ? `${subject.completedTopics} of ${subject.totalTopics} topics completed · ${subject.rankSummary}`
                : `${subject.completedTopics} of ${subject.totalTopics} topics completed · Next: ${subject.nextTopic}`}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-end">
            <span
              className={`font-metric text-metric-lg tabular-nums ${
                isCompleted || isHighScore ? 'text-primary' : 'text-secondary'
              }`}
            >
              {subject.score}%
            </span>
            <span
              className={`font-body text-label-sm ${
                isCompleted || isHighScore ? 'text-primary' : 'text-on-surface-variant'
              }`}
            >
              {subject.statusLabel}
            </span>
          </div>
        </header>

        {!isCompleted && subject.progressPercent !== undefined ? (
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between">
              <span className="font-body text-label-sm text-on-surface-variant">
                Subject completion
              </span>
              <span className="font-metric text-label-sm tabular-nums text-on-surface">
                {subject.progressPercent}%
              </span>
            </div>
            <ProgressBar
              value={subject.progressPercent}
              label={`${subject.title} completion`}
              tone="accent"
              height="md"
            />
          </div>
        ) : null}

        {subject.strongPoints?.length ? (
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-sm text-on-surface-variant">
              {isCompleted ? 'Verified strong points' : 'Strong points in this subject'}
            </span>
            <div className="flex flex-wrap gap-gutter-sm">
              {subject.strongPoints.map((point) => (
                <Badge key={point.topic} variant="neutral">
                  <span className="tabular-nums">
                    {point.topic} · {point.score}%
                  </span>
                </Badge>
              ))}
            </div>
          </div>
        ) : null}

        {expanded && subject.assessmentBreakdown?.length ? (
          <div
            id={breakdownId}
            className="flex flex-col gap-gutter-sm rounded-lg border border-surface-container-highest bg-surface-container-low p-gutter-md"
          >
            <span className="font-body text-label-sm text-on-surface-variant">
              {subject.breakdownHeading}
            </span>
            {subject.assessmentBreakdown.map((row, idx) => (
              <div
                key={row.label}
                className={`flex items-center justify-between py-gutter-xs ${
                  idx < subject.assessmentBreakdown!.length - 1
                    ? 'border-b border-surface-container'
                    : ''
                }`}
              >
                <span className="font-body text-body-md text-on-surface">{row.label}</span>
                <span
                  className={`font-metric text-metric-md tabular-nums ${
                    row.tone === 'secondary' ? 'text-secondary' : 'text-primary'
                  }`}
                >
                  {row.score}%
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-gutter-md border-t border-surface-container pt-gutter-md">
        {isCompleted ? (
          <span className="font-body text-label-sm tabular-nums text-on-surface-variant">
            {subject.completionDate}
          </span>
        ) : (
          <ButtonLink to={`/subjects/${subject.id}/chapters/7/assessment`} variant="primary" size="lg">
            Resume assessment
          </ButtonLink>
        )}

        <Button
          variant="secondary"
          aria-expanded={expanded}
          aria-controls={breakdownId}
          onClick={onToggleExpand}
        >
          <span>{isCompleted ? 'Review breakdown' : 'Score breakdown'}</span>
          <Icon name={expanded ? 'expand_less' : 'expand_more'} className="text-[18px]" />
        </Button>
      </footer>
    </Card>
  )
}

export function LearnerProfilePage() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [filter, setFilter] = useState<ProfileFilter>('all')
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())

  const displayName = user?.name ?? LEARNER_PROFILE.name
  const trackLabel = user ? STUDY_TRACK_LABELS[user.study_track] : LEARNER_PROFILE.cohortBadge
  const initials = getUserInitials(displayName)

  const activeSubjects = SUBJECTS.filter((s) => s.status === 'learning')
  const completedSubjects = SUBJECTS.filter((s) => s.status === 'completed')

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
      {/* Section 1: Learner Summary & Strong Points Spotlight */}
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
                  <Badge variant="success" icon="verified">
                    {trackLabel}
                  </Badge>
                  {user?.role === 'admin' ? (
                    <Badge variant="warning" icon="admin_panel_settings">
                      Admin
                    </Badge>
                  ) : null}
                </div>
                <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface-variant">
                  {user ? user.email : LEARNER_PROFILE.trackSummary}
                </p>
              </div>
            </div>

            {user ? (
              <Button variant="secondary" onClick={() => void handleSignOut()} className="self-start sm:self-center">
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
              <div className="flex items-baseline gap-gutter-sm">
                <span className="font-metric text-metric-lg tabular-nums text-primary">
                  {LEARNER_PROFILE.overallAvg}%
                </span>
                <span className="font-body text-label-sm text-primary">
                  {LEARNER_PROFILE.overallDelta}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs rounded-lg bg-surface-container-low p-gutter-md">
              <span className="font-body text-label-sm text-on-surface-variant">
                Completed subjects
              </span>
              <div className="flex items-baseline gap-gutter-sm">
                <span className="font-metric text-metric-lg tabular-nums text-on-surface">
                  {LEARNER_PROFILE.completedSubjectsCount}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant">
                  {LEARNER_PROFILE.masteredTopicsCount} topics mastered
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs rounded-lg bg-surface-container-low p-gutter-md">
              <span className="font-body text-label-sm text-on-surface-variant">
                Currently learning
              </span>
              <div className="flex items-baseline gap-gutter-sm">
                <span className="font-metric text-metric-lg tabular-nums text-secondary">
                  {LEARNER_PROFILE.activeSubjectsCount}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant">
                  {LEARNER_PROFILE.activeTopicsSummary}
                </span>
              </div>
            </div>
          </div>
        </Card>

        <Card padding="xl" className="flex h-full flex-col justify-between gap-gutter-lg lg:col-span-5">
          <header className="flex items-start justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-headline text-headline-md text-on-surface">Strong points</h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Top-scoring areas verified across {LEARNER_PROFILE.assessmentsGradedCount} graded assessments
              </p>
            </div>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-variant text-primary">
              <Icon name="workspace_premium" className="text-[20px]" />
            </span>
          </header>

          <ul className="flex flex-col gap-gutter-md">
            {LEARNER_PROFILE.strongPoints.map((point) => (
              <li key={point.topic} className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-gutter-md">
                  <span className="font-body text-title-md text-on-surface">{point.topic}</span>
                  <span
                    className={`font-metric text-metric-md tabular-nums ${
                      point.tone === 'accent' ? 'text-secondary' : 'text-primary'
                    }`}
                  >
                    {point.score}%
                  </span>
                </div>
                <ProgressBar
                  value={point.score}
                  label={`${point.topic} score`}
                  tone={point.tone}
                />
              </li>
            ))}
          </ul>
        </Card>
      </section>

      {/* Filter Tabs Bar */}
      <div className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg sm:flex-row sm:items-center">
        <div>
          <h2 className="font-headline text-headline-lg text-on-surface">
            Subject progress &amp; mastery
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Inspect active coursework, completed subjects, and topic-level assessment scores.
          </p>
        </div>

        <Tabs
          ariaLabel="Filter subjects"
          options={FILTER_OPTIONS}
          value={filter}
          onChange={setFilter}
        />
      </div>

      {/* Section 2: Currently Learning */}
      {filter === 'all' || filter === 'active' ? (
        <section aria-labelledby="active-heading" className="flex flex-col gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <StatusDot label="Active subjects" />
            <h3 id="active-heading" className="font-headline text-headline-md text-on-surface">
              Currently learning
            </h3>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-2">
            {activeSubjects.map((subject) => (
              <SubjectProgressCard
                key={subject.id}
                subject={subject}
                expanded={expandedIds.has(subject.id)}
                onToggleExpand={() => toggleBreakdown(subject.id)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Section 3: Completed Subjects */}
      {filter === 'all' || filter === 'completed' ? (
        <section aria-labelledby="completed-heading" className="flex flex-col gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <Icon name="check_circle" className="text-[20px] text-primary" />
            <h3 id="completed-heading" className="font-headline text-headline-md text-on-surface">
              Completed subjects
            </h3>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-2">
            {completedSubjects.map((subject) => (
              <SubjectProgressCard
                key={subject.id}
                subject={subject}
                expanded={expandedIds.has(subject.id)}
                onToggleExpand={() => toggleBreakdown(subject.id)}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}
