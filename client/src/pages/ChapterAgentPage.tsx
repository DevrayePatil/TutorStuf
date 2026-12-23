import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Badge, Button, ButtonLink, Card, Icon, Input, Select } from '../components/ui'
import {
  LEARNER_PROFILE,
  ORGO_CHAPTERS,
  SUBJECTS,
  TUTOR_QUICK_PROMPTS,
} from '../data/learningData'

interface ChatMessage {
  id: string
  role: 'user' | 'agent'
  text: string
}

export function ChapterAgentPage() {
  const { subjectId, chapterId } = useParams<{ subjectId: string; chapterId: string }>()
  const navigate = useNavigate()

  const subject = SUBJECTS.find((s) => s.id === subjectId) ?? SUBJECTS.find((s) => s.id === 'orgo2')!
  const chapter = useMemo(
    () => ORGO_CHAPTERS.find((c) => c.id === chapterId) ?? ORGO_CHAPTERS.find((c) => c.id === '7')!,
    [chapterId],
  )

  const [messagesByChapter, setMessagesByChapter] = useState<Record<string, ChatMessage[]>>({})
  const [draft, setDraft] = useState('')

  const extraMessages = messagesByChapter[chapter.id] ?? []

  function appendExchange(userText: string, agentReply: string) {
    const stamp = Date.now().toString()
    setMessagesByChapter((prev) => ({
      ...prev,
      [chapter.id]: [
        ...(prev[chapter.id] ?? []),
        { id: `u-${stamp}`, role: 'user', text: userText },
        { id: `a-${stamp}`, role: 'agent', text: agentReply },
      ],
    }))
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = draft.trim()
    if (!trimmed) return
    appendExchange(
      trimmed,
      `Great question on "${trimmed}". Focus on which carbon acts as the nucleophile (the α-carbon) and which carbonyl carbon acts as the electrophile.`,
    )
    setDraft('')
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
              Chapter {chapter.num} · AI Tutor
            </span>
          </div>
          <h1 className="text-balance font-headline text-headline-lg text-on-surface">
            {chapter.title}
          </h1>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-gutter-sm">
          <label htmlFor="chapter-select" className="font-body text-label-sm text-on-surface-variant">
            Teaching chapter:
          </label>
          <Select
            id="chapter-select"
            value={chapter.id}
            onChange={(e) => navigate(`/subjects/${subject.id}/chapters/${e.target.value}/tutor`)}
            className="w-auto min-w-[230px]"
          >
            {ORGO_CHAPTERS.slice(0, 8).map((item) => (
              <option key={item.id} value={item.id}>
                {item.num}. {item.shortTitle.replace(/^\d+\.\s*/, '')}{' '}
                {item.score !== undefined
                  ? `(${item.score}%)`
                  : item.status === 'active'
                    ? '(Active)'
                    : '(Up next)'}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
        {/* Left: Interactive AI Agent Teaching Stream */}
        <Card
          as="section"
          aria-label="AI Tutor Teaching Session"
          padding="none"
          className="flex flex-col lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-surface-container px-gutter-lg py-gutter-md sm:px-gutter-xl">
            <div className="flex items-center gap-gutter-sm">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-variant text-primary">
                <Icon name="smart_toy" className="text-[20px]" />
              </span>
              <div className="flex flex-col">
                <span className="font-headline text-title-md text-on-surface">VerveTutor</span>
                <span className="font-body text-label-sm text-on-surface-variant">
                  {chapter.subtitle}
                </span>
              </div>
            </div>

            <Badge variant="success" icon="verified">
              Adaptive pace
            </Badge>
          </div>

          <div className="flex flex-col gap-gutter-lg p-gutter-lg sm:p-gutter-xl">
            {/* Agent Turn 1 */}
            <div className="flex items-start gap-gutter-md">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
                <Icon name="smart_toy" className="text-[16px]" />
              </span>
              <div className="flex max-w-prose flex-1 flex-col gap-gutter-md">
                <p className="text-pretty font-body text-body-lg text-on-surface">
                  {chapter.tutorIntro}
                </p>

                {chapter.id === '7' ? (
                  <div className="flex flex-col gap-gutter-sm rounded-xl border border-outline-variant bg-surface-container-low p-gutter-md">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <h2 className="font-headline text-title-md text-on-surface">
                        Core concept: Kinetic vs. Thermodynamic Enolates
                      </h2>
                      <span className="font-metric text-label-sm tabular-nums text-primary">
                        Topic 2 of 5
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                      <div className="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-sm">
                        <span className="font-body text-label-lg text-primary">
                          Kinetic · LDA, −78 °C
                        </span>
                        <p className="font-body text-body-md text-on-surface-variant">
                          Bulky base removes the less sterically hindered α-proton rapidly.
                        </p>
                      </div>
                      <div className="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-sm">
                        <span className="font-body text-label-lg text-secondary">
                          Thermodynamic · NaOEt, 25 °C
                        </span>
                        <p className="font-body text-body-md text-on-surface-variant">
                          Reversible equilibration favors the more substituted, stable double bond.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {chapter.id === '7' ? (
              <>
                {/* Learner Turn */}
                <div className="flex items-start justify-end gap-gutter-md">
                  <div className="max-w-prose rounded-xl bg-surface-variant px-gutter-md py-gutter-sm text-on-surface">
                    <p className="text-pretty font-body text-body-md">
                      Can you walk me through an aldol addition step by step before I try the unit test?
                    </p>
                  </div>
                  <img
                    src={LEARNER_PROFILE.avatarUrl}
                    alt={LEARNER_PROFILE.name}
                    className="h-8 w-8 shrink-0 rounded-full border border-outline-variant object-cover"
                  />
                </div>

                {/* Agent Turn 2 */}
                <div className="flex items-start gap-gutter-md">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
                    <Icon name="smart_toy" className="text-[16px]" />
                  </span>
                  <div className="flex max-w-prose flex-1 flex-col gap-gutter-sm">
                    <p className="text-pretty font-body text-body-md text-on-surface">
                      Here is the 3-step aldol addition sequence using acetaldehyde and aqueous NaOH at 5 °C:
                    </p>
                    <ol className="flex list-decimal flex-col gap-gutter-xs pl-gutter-md font-body text-body-md text-on-surface-variant">
                      <li>
                        <span className="font-medium text-on-surface">α-Deprotonation:</span>{' '}
                        Hydroxide removes an α-proton to form a resonance-stabilized enolate nucleophile.
                      </li>
                      <li>
                        <span className="font-medium text-on-surface">Nucleophilic attack:</span>{' '}
                        The α-carbon attacks the carbonyl carbon of a second aldehyde, forming a new C–C bond.
                      </li>
                      <li>
                        <span className="font-medium text-on-surface">Protonation:</span> Water protonates
                        the alkoxide intermediate, yielding 3-hydroxybutanal (a β-hydroxy aldehyde).
                      </li>
                    </ol>
                    <p className="text-pretty font-body text-body-md text-primary">
                      Want to try a quick reaction prediction, or see what changes when we add heat?
                    </p>
                  </div>
                </div>
              </>
            ) : null}

            {/* Interactive Messages */}
            {extraMessages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex items-start justify-end gap-gutter-md">
                  <div className="max-w-prose rounded-xl bg-surface-variant px-gutter-md py-gutter-sm text-on-surface">
                    <p className="text-pretty font-body text-body-md">{msg.text}</p>
                  </div>
                  <img
                    src={LEARNER_PROFILE.avatarUrl}
                    alt={LEARNER_PROFILE.name}
                    className="h-8 w-8 shrink-0 rounded-full border border-outline-variant object-cover"
                  />
                </div>
              ) : (
                <div key={msg.id} className="flex items-start gap-gutter-md">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
                    <Icon name="smart_toy" className="text-[16px]" />
                  </span>
                  <div className="flex max-w-prose flex-1 flex-col gap-gutter-xs">
                    <p className="text-pretty font-body text-body-md text-on-surface">{msg.text}</p>
                  </div>
                </div>
              ),
            )}
          </div>

          <div className="flex flex-col gap-gutter-sm rounded-b-xl border-t border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-md sm:px-gutter-xl">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              {TUTOR_QUICK_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => appendExchange(item.prompt, item.reply)}
                  className="cursor-pointer rounded-full border border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-xs font-body text-label-sm text-on-surface transition-colors duration-[120ms] hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="flex items-center gap-gutter-sm">
              <label htmlFor="agent-input" className="sr-only">
                Ask VerveTutor a question
              </label>
              <Input
                id="agent-input"
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Ask VerveTutor about Chapter ${chapter.num}...`}
                className="flex-1"
              />
              <Button type="submit" variant="primary" size="lg" className="shrink-0">
                <span>Ask</span>
                <Icon name="arrow_upward" className="text-[18px]" />
              </Button>
            </form>
          </div>
        </Card>

        {/* Right: Chapter Teaching Plan & Strong Points */}
        <aside aria-label="Chapter teaching plan and readiness" className="flex flex-col gap-gutter-md lg:col-span-4">
          <Card as="div" padding="lg" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-md text-on-surface">Chapter teaching plan</h2>
              <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                {chapter.tutorProgress}
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              {chapter.tutorTopics.map((topic, idx) => {
                const isActiveTopic = chapter.id === '7' ? idx === 3 : idx === 0
                const isCovered = chapter.id === '7' ? idx < 3 : chapter.status === 'completed'
                const iconName = isActiveTopic
                  ? 'smart_toy'
                  : isCovered
                    ? 'check_circle'
                    : 'radio_button_unchecked'
                const statusLabel = isActiveTopic
                  ? 'Teaching'
                  : isCovered
                    ? 'Covered'
                    : 'Up next'

                return (
                  <button
                    key={topic}
                    type="button"
                    aria-current={isActiveTopic ? 'true' : undefined}
                    onClick={() =>
                      appendExchange(
                        `Teach me "${topic}" next.`,
                        `Let's dive into ${topic}. First, identify the reactive functional group and the role of the base or nucleophile before drawing the curved arrows.`,
                      )
                    }
                    className={`flex w-full cursor-pointer items-center justify-between gap-gutter-xs rounded-lg px-gutter-sm py-gutter-sm text-left transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      isActiveTopic
                        ? 'bg-surface-variant font-semibold text-primary'
                        : isCovered
                          ? 'text-on-surface hover:bg-surface-container-low'
                          : 'text-on-surface-variant hover:bg-surface-container-low'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-gutter-xs">
                      <Icon
                        name={iconName}
                        className={`text-[16px] ${isActiveTopic || isCovered ? 'text-primary' : 'text-outline'}`}
                      />
                      <span className="truncate font-body text-body-md">
                        0{idx + 1}. {topic}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 font-body text-label-sm ${
                        isActiveTopic || isCovered ? 'text-primary' : 'text-on-surface-variant'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </button>
                )
              })}
            </div>
          </Card>

          <Card variant="tonal" padding="lg" as="div" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-md text-on-surface">Your strong points</h2>
              <Icon name="insights" className="text-[20px] text-primary" />
            </div>

            <div className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-sm">
                <span className="font-body text-body-md text-on-surface">Carbonyl Nucleophiles</span>
                <span className="font-metric text-label-lg tabular-nums text-primary">92%</span>
              </div>
              <div className="flex items-center justify-between gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-sm">
                <span className="font-body text-body-md text-on-surface">Acid–Base pKa Trends</span>
                <span className="font-metric text-label-lg tabular-nums text-primary">90%</span>
              </div>
            </div>

            <ButtonLink
              to={`/subjects/${subject.id}/chapters/${chapter.id}/assessment`}
              variant="primary"
              fullWidth
            >
              <Icon name="fact_check" className="text-[18px]" />
              <span>{chapter.tutorCta}</span>
            </ButtonLink>
          </Card>
        </aside>
      </div>
    </div>
  )
}
