import { useRef, useState } from 'react'
import { Button, Icon } from '../ui'
import { ChapterAudioPlayer } from './ChapterAudioPlayer'
import { MarkdownView } from './MarkdownView'

export interface ParsedBookPage {
  pageNumber: number
  content: string
}

export interface ChapterPageReaderProps {
  text: string
  fallbackStartPage: number
  isMarkdown: boolean
  onOpenPdfAtPage?: (pageNumber: number) => void
  allowSourceToggle?: boolean
  activePageIndex?: number
  onPageIndexChange?: (pageIndex: number) => void
}

const PAGE_MARKER_LINE_RE = /^<!--\s*page:\s*(\d+)\s*-->$/gim

function splitContentIntoPages(
  raw: string,
  fallbackStartPage: number,
): ParsedBookPage[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const matches = [...normalized.matchAll(PAGE_MARKER_LINE_RE)]

  if (matches.length === 0) {
    return [{ pageNumber: fallbackStartPage, content: normalized.trim() }]
  }

  const pages: ParsedBookPage[] = []
  const leadingText = normalized.slice(0, matches[0].index ?? 0).trim()
  if (leadingText) {
    pages.push({ pageNumber: fallbackStartPage, content: leadingText })
  }

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i]
    const pageNumber = Number(match[1])
    const startIdx = (match.index ?? 0) + match[0].length
    const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length
    const content = normalized.slice(startIdx, endIdx).trim()
    if (content) {
      pages.push({ pageNumber, content })
    }
  }

  return pages.length > 0
    ? pages
    : [{ pageNumber: fallbackStartPage, content: normalized.trim() }]
}

function getPaginationItems(
  currentIndex: number,
  totalPages: number,
): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx)
  }

  const items: Array<number | 'ellipsis'> = [0]
  const start = Math.max(1, currentIndex - 1)
  const end = Math.min(totalPages - 2, currentIndex + 1)

  if (start > 1) items.push('ellipsis')
  for (let i = start; i <= end; i += 1) {
    items.push(i)
  }
  if (end < totalPages - 2) items.push('ellipsis')
  items.push(totalPages - 1)
  return items
}

function formatReadingStats(text: string): string {
  const cleaned = text.replace(/<!--.*?-->/g, ' ').trim()
  if (!cleaned) return '0 words'
  const words = cleaned.split(/\s+/).length
  const minutes = Math.max(1, Math.round(words / 220))
  return `${words.toLocaleString()} words · ~${minutes} min read`
}

export function ChapterPageReader({
  text,
  fallbackStartPage,
  isMarkdown,
  onOpenPdfAtPage,
  allowSourceToggle = true,
  activePageIndex,
  onPageIndexChange,
}: ChapterPageReaderProps) {
  const pages = splitContentIntoPages(text, fallbackStartPage)
  const hasMultiplePages = pages.length > 1
  const [internalPageIndex, setInternalPageIndex] = useState(0)
  const [viewAll, setViewAll] = useState(false)
  const [showSource, setShowSource] = useState(false)
  const [copied, setCopied] = useState(false)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const contentContainerRef = useRef<HTMLDivElement>(null)

  const rawIndex = activePageIndex !== undefined ? activePageIndex : internalPageIndex
  const safeIndex = Math.min(Math.max(0, rawIndex), pages.length - 1)
  const currentPage = pages[safeIndex]
  const displayedText = viewAll ? text : currentPage.content
  const activePdfPage = viewAll ? pages[0].pageNumber : currentPage.pageNumber
  const paginationItems = getPaginationItems(safeIndex, pages.length)

  function goToPage(nextIndex: number) {
    const clamped = Math.min(Math.max(0, nextIndex), pages.length - 1)
    setViewAll(false)
    if (activePageIndex === undefined) {
      setInternalPageIndex(clamped)
    }
    onPageIndexChange?.(clamped)
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(displayedText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard API may be unavailable in insecure contexts.
    }
  }

  if (!text.trim()) {
    return (
      <p className="font-body text-body-md text-on-surface-variant">
        No extracted text available for this representation.
      </p>
    )
  }

  return (
    <div className="rounded-lg border border-outline-variant bg-surface-container-lowest">
      {/* Top Reader Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-t-lg border-b border-surface-container bg-surface-container-low/70 px-gutter-md py-gutter-xs">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {hasMultiplePages && !viewAll ? (
            <span className="font-metric text-label-sm tabular-nums text-on-surface">
              Page {safeIndex + 1} of {pages.length}
            </span>
          ) : hasMultiplePages ? (
            <span className="font-metric text-label-sm tabular-nums text-on-surface">
              All {pages.length} pages
            </span>
          ) : null}

          {onOpenPdfAtPage ? (
            <button
              type="button"
              onClick={() => onOpenPdfAtPage(activePdfPage)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-outline-variant bg-surface-container-lowest px-gutter-sm py-0.5 font-metric text-label-sm tabular-nums text-primary transition-colors duration-[120ms] hover:border-primary hover:bg-surface-variant/40"
            >
              <Icon name="picture_as_pdf" className="text-[13px]" />
              <span>PDF p. {activePdfPage}</span>
            </button>
          ) : (
            <span className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-lowest px-gutter-sm py-0.5 font-metric text-label-sm tabular-nums text-on-surface-variant">
              p. {activePdfPage}
            </span>
          )}

          <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
            {formatReadingStats(displayedText)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-xs">
          {hasMultiplePages ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setViewAll((prev) => !prev)
                scrollContainerRef.current?.scrollTo({ top: 0 })
              }}
            >
              <Icon name={viewAll ? 'auto_stories' : 'view_agenda'} className="text-[16px]" />
              <span>{viewAll ? 'Paginated' : 'All pages'}</span>
            </Button>
          ) : null}

          {isMarkdown && allowSourceToggle ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowSource((prev) => !prev)}
            >
              <Icon name={showSource ? 'article' : 'code'} className="text-[16px]" />
              <span>{showSource ? 'Rendered' : 'Source'}</span>
            </Button>
          ) : null}

          <ChapterAudioPlayer
            key={`${activePdfPage}-${viewAll ? 'all' : safeIndex}`}
            text={displayedText}
            compact
            highlightContainerRef={contentContainerRef}
            scrollContainerRef={scrollContainerRef}
          />

          <Button variant="ghost" size="sm" onClick={() => void handleCopy()}>
            <Icon name={copied ? 'check' : 'content_copy'} className="text-[16px]" />
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </Button>
        </div>
      </div>

      {/* Page Body */}
      <div
        ref={scrollContainerRef}
        className="max-h-[44rem] overflow-y-auto px-gutter-lg py-gutter-xl sm:px-gutter-xl"
      >
        <div ref={contentContainerRef}>
          {isMarkdown && (!allowSourceToggle || !showSource) ? (
            <div className="mx-auto max-w-3xl">
              <MarkdownView content={displayedText} onPageClick={onOpenPdfAtPage} />
            </div>
          ) : (
            <pre className="whitespace-pre-wrap font-metric text-body-md leading-relaxed text-on-surface">
              {displayedText}
            </pre>
          )}
        </div>
      </div>

      {/* Bottom Page Pagination Bar */}
      {hasMultiplePages && !viewAll ? (
        <nav
          aria-label="Chapter page pagination"
          className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-b-lg border-t border-surface-container bg-surface-container-low/70 px-gutter-md py-gutter-sm"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={safeIndex === 0}
            onClick={() => goToPage(safeIndex - 1)}
          >
            <Icon name="chevron_left" className="text-[18px]" />
            <span>Previous</span>
          </Button>

          <div className="flex flex-wrap items-center justify-center gap-1">
            {paginationItems.map((item, idx) => {
              if (item === 'ellipsis') {
                return (
                  <span
                    key={`ellipsis-${idx}`}
                    aria-hidden="true"
                    className="px-1.5 font-metric text-label-sm text-on-surface-variant"
                  >
                    …
                  </span>
                )
              }

              const isCurrent = item === safeIndex
              const pdfPageNum = pages[item].pageNumber
              return (
                <button
                  key={item}
                  type="button"
                  aria-current={isCurrent ? 'page' : undefined}
                  aria-label={`Page ${item + 1} (PDF page ${pdfPageNum})`}
                  title={`PDF page ${pdfPageNum}`}
                  onClick={() => goToPage(item)}
                  className={`inline-flex h-8 min-w-[2rem] cursor-pointer items-center justify-center rounded-md px-2 font-metric text-label-sm tabular-nums transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isCurrent
                      ? 'bg-primary font-semibold text-on-primary'
                      : 'border border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary hover:text-primary'
                  }`}
                >
                  {item + 1}
                </button>
              )
            })}
          </div>

          <Button
            variant="secondary"
            size="sm"
            disabled={safeIndex >= pages.length - 1}
            onClick={() => goToPage(safeIndex + 1)}
          >
            <span>Next</span>
            <Icon name="chevron_right" className="text-[18px]" />
          </Button>
        </nav>
      ) : null}
    </div>
  )
}
