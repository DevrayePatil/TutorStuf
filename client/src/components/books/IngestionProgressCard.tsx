import { Badge, Button, ButtonLink, Card, Icon, ProgressBar } from '../ui'
import {
  BOOK_STATUS_LABELS,
  formatEventTime,
  getBookStatusBadgeVariant,
  isTerminalBookStatus,
} from '../../types/books'
import type { BookDetail } from '../../types/books'

export interface IngestionProgressCardProps {
  book: BookDetail
  canManage?: boolean
  isReprocessing?: boolean
  onReprocess?: () => void
  showOpenButton?: boolean
}

interface SubProcessProgress {
  label: string
  percent: number
  indeterminate: boolean
  counterLabel?: string
}

function deriveSubProcessProgress(book: BookDetail): SubProcessProgress {
  const isReady = book.status === 'ready'
  const isFailed = book.status === 'failed'

  if (isReady) {
    return {
      label: book.sub_progress_label ?? 'All sub-steps complete',
      percent: 100,
      indeterminate: false,
    }
  }

  if (isFailed) {
    const failedPercent =
      typeof book.sub_progress_percent === 'number' ? book.sub_progress_percent : 0
    return {
      label: book.sub_progress_label ?? 'Stopped due to error',
      percent: failedPercent,
      indeterminate: false,
    }
  }

  // Prefer structured sub-process fields from the backend when available.
  if (
    book.sub_progress_label ||
    typeof book.sub_progress_percent === 'number' ||
    (typeof book.sub_progress_current === 'number' &&
      typeof book.sub_progress_total === 'number' &&
      book.sub_progress_total > 0)
  ) {
    const hasCounter =
      typeof book.sub_progress_current === 'number' &&
      typeof book.sub_progress_total === 'number' &&
      book.sub_progress_total > 0
    const counterLabel = hasCounter
      ? `${book.sub_progress_current}/${book.sub_progress_total}`
      : undefined
    const computedPercent =
      typeof book.sub_progress_percent === 'number'
        ? book.sub_progress_percent
        : hasCounter
          ? Math.round((book.sub_progress_current! / book.sub_progress_total!) * 100)
          : 0
    const showIndeterminate =
      typeof book.sub_progress_percent !== 'number'
        ? !hasCounter || book.sub_progress_current === 0
        : computedPercent === 0 && hasCounter && book.sub_progress_current === 0

    return {
      label: book.sub_progress_label ?? BOOK_STATUS_LABELS[book.status] ?? book.status,
      percent: computedPercent,
      indeterminate: showIndeterminate,
      counterLabel,
    }
  }

  // Fallback parser for servers/records without structured sub-process fields.
  const latestMessage = book.status_message || book.events.at(-1)?.message || ''
  const pagesRangeMatch = latestMessage.match(/pages?\s+\d+\s*[-–]\s*(\d+)\s+of\s+(\d+)/i)
  if (pagesRangeMatch) {
    const current = Number(pagesRangeMatch[1])
    const total = Number(pagesRangeMatch[2])
    if (total > 0) {
      return {
        label: 'Parsing pages',
        percent: Math.min(100, Math.round((current / total) * 100)),
        indeterminate: false,
        counterLabel: `${current}/${total}`,
      }
    }
  }

  const ratioMatch = latestMessage.match(/\b(\d+)\s*\/\s*(\d+)\b/)
  if (ratioMatch) {
    const current = Number(ratioMatch[1])
    const total = Number(ratioMatch[2])
    if (total > 0) {
      return {
        label: BOOK_STATUS_LABELS[book.status] ?? 'Processing sub-step',
        percent: Math.min(100, Math.round((current / total) * 100)),
        indeterminate: current === 0,
        counterLabel: `${current}/${total}`,
      }
    }
  }

  return {
    label: BOOK_STATUS_LABELS[book.status] ?? 'Running sub-process',
    percent: 0,
    indeterminate: true,
  }
}

export function IngestionProgressCard({
  book,
  canManage = false,
  isReprocessing = false,
  onReprocess,
  showOpenButton = false,
}: IngestionProgressCardProps) {
  const isTerminal = isTerminalBookStatus(book.status)
  const isFailed = book.status === 'failed'
  const isReady = book.status === 'ready'
  const badgeVariant = getBookStatusBadgeVariant(book.status)
  const statusLabel = BOOK_STATUS_LABELS[book.status] ?? book.status
  const subProcess = deriveSubProcessProgress(book)

  return (
    <Card
      as="section"
      variant={isReady ? 'highlight' : 'elevated'}
      padding="xl"
      aria-labelledby="ingestion-status-heading"
      className="flex flex-col gap-gutter-lg"
    >
      <div className="flex flex-col justify-between gap-gutter-md sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2
              id="ingestion-status-heading"
              className="truncate font-headline text-headline-md text-on-surface"
            >
              {book.title}
            </h2>
            <Badge
              variant={badgeVariant}
              icon={
                isReady
                  ? 'check_circle'
                  : isFailed
                    ? 'error'
                    : 'progress_activity'
              }
              iconClassName={isTerminal ? '' : 'motion-safe:animate-spin'}
            >
              {statusLabel}
            </Badge>
          </div>
          <p className="font-body text-body-md text-on-surface-variant">
            {book.status_message}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-gutter-sm">
          {showOpenButton ? (
            <ButtonLink to={`/books/${book.id}`} variant="primary" size="md">
              <Icon name="menu_book" className="text-[18px]" />
              <span>View chapters &amp; concepts</span>
            </ButtonLink>
          ) : null}

          {canManage && onReprocess && isTerminal ? (
            <Button
              variant="secondary"
              size="md"
              disabled={isReprocessing}
              onClick={onReprocess}
            >
              <Icon name="refresh" className="text-[18px]" />
              <span>{isReprocessing ? 'Starting...' : isFailed ? 'Retry processing' : 'Reprocess'}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Overall & Sub-Process Progress Bars */}
      <div className="flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-body text-label-sm text-on-surface-variant">
              {isTerminal
                ? isFailed
                  ? 'Pipeline stopped with an error'
                  : 'Overall pipeline complete'
                : 'Overall progress'}
            </span>
            <span className="font-metric text-label-lg tabular-nums text-primary">
              {book.progress_percent}%
            </span>
          </div>
          <ProgressBar
            value={book.progress_percent}
            label="Overall book ingestion progress"
            tone={isReady ? 'primary' : 'accent'}
            height="md"
            animated={!isTerminal}
          />
        </div>

        <div className="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="inline-flex min-w-0 items-center gap-gutter-xs font-body text-label-sm text-on-surface">
              {!isTerminal ? (
                <Icon
                  name="progress_activity"
                  className="text-[16px] text-primary motion-safe:animate-spin"
                />
              ) : (
                <Icon
                  name={isReady ? 'check_circle' : 'error'}
                  className={`text-[16px] ${isReady ? 'text-primary' : 'text-error'}`}
                />
              )}
              <span className="truncate">{subProcess.label}</span>
              {subProcess.counterLabel ? (
                <span className="shrink-0 font-metric text-label-sm tabular-nums text-on-surface-variant">
                  ({subProcess.counterLabel})
                </span>
              ) : null}
            </span>
            <span className="shrink-0 font-metric text-label-sm tabular-nums text-on-surface-variant">
              {subProcess.indeterminate ? 'Working...' : `${subProcess.percent}%`}
            </span>
          </div>
          <ProgressBar
            value={subProcess.percent}
            label={`Sub-process progress: ${subProcess.label}`}
            tone="primary"
            height="sm"
            indeterminate={subProcess.indeterminate}
            animated={!isTerminal && !subProcess.indeterminate}
          />
        </div>
      </div>

      {/* Counts Summary */}
      <div className="grid grid-cols-2 gap-gutter-md sm:grid-cols-4">
        <div className="flex flex-col gap-gutter-xs rounded-lg bg-surface-container-low p-gutter-md">
          <span className="font-body text-label-sm text-on-surface-variant">Pages</span>
          <span className="font-metric text-metric-md tabular-nums text-on-surface">
            {book.page_count}
          </span>
        </div>
        <div className="flex flex-col gap-gutter-xs rounded-lg bg-surface-container-low p-gutter-md">
          <span className="font-body text-label-sm text-on-surface-variant">Chapters</span>
          <span className="font-metric text-metric-md tabular-nums text-primary">
            {book.chapter_count}
          </span>
        </div>
        <div className="flex flex-col gap-gutter-xs rounded-lg bg-surface-container-low p-gutter-md">
          <span className="font-body text-label-sm text-on-surface-variant">Concepts</span>
          <span className="font-metric text-metric-md tabular-nums text-primary">
            {book.concept_count}
          </span>
        </div>
        <div className="flex flex-col gap-gutter-xs rounded-lg bg-surface-container-low p-gutter-md">
          <span className="font-body text-label-sm text-on-surface-variant">Chunks</span>
          <span className="font-metric text-metric-md tabular-nums text-on-surface">
            {book.chunk_count}
          </span>
        </div>
      </div>

      {/* Error Message */}
      {isFailed && book.error_message ? (
        <div
          role="alert"
          className="flex items-start gap-gutter-sm rounded-md border border-error/25 bg-error-container px-gutter-md py-gutter-sm font-body text-body-md text-on-error-container"
        >
          <Icon name="error" className="mt-0.5 shrink-0 text-[18px]" />
          <span>{book.error_message}</span>
        </div>
      ) : null}

      {/* Step-by-step Activity Log */}
      {book.events.length > 0 ? (
        <div className="flex flex-col gap-gutter-sm border-t border-surface-container pt-gutter-md">
          <h3 className="font-headline text-title-md text-on-surface">Processing activity</h3>
          <ol className="flex max-h-64 flex-col gap-gutter-xs overflow-y-auto pr-gutter-xs">
            {book.events.map((event) => {
              const eventIsReady = event.stage === 'ready'
              const eventIsFailed = event.stage === 'failed'
              return (
                <li
                  key={event.id}
                  className="flex items-start justify-between gap-gutter-md rounded-md bg-surface-container-low px-gutter-md py-gutter-xs"
                >
                  <div className="flex min-w-0 items-start gap-gutter-sm">
                    <Icon
                      name={
                        eventIsReady
                          ? 'check_circle'
                          : eventIsFailed
                            ? 'error'
                            : 'chevron_right'
                      }
                      className={`mt-0.5 shrink-0 text-[16px] ${
                        eventIsReady
                          ? 'text-primary'
                          : eventIsFailed
                            ? 'text-error'
                            : 'text-on-surface-variant'
                      }`}
                    />
                    <span className="font-body text-body-md text-on-surface">
                      {event.message}
                    </span>
                  </div>
                  <span className="shrink-0 font-metric text-label-sm tabular-nums text-on-surface-variant">
                    {formatEventTime(event.created_at)}
                  </span>
                </li>
              )
            })}
          </ol>
        </div>
      ) : null}
    </Card>
  )
}
