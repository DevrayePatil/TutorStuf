import { useEffect, useRef, useState } from 'react'
import type { FormEvent, RefObject } from 'react'
import { ApiError } from '../../lib/api'
import { askBookTutor, clearTutorMessages, listTutorMessages } from '../../lib/booksApi'
import type { ChapterSummary, TutorMessage, TutorSource } from '../../types/books'
import { Badge, Button, Icon, Input, Skeleton } from '../ui'
import { ChapterAudioPlayer } from './ChapterAudioPlayer'
import { MarkdownView } from './MarkdownView'

interface ChatEntry extends TutorMessage {
  id: string
  sources?: TutorSource[]
  retrievalMode?: 'chunks' | 'chapter_text'
}

interface TutorAssistantBubbleProps {
  msg: ChatEntry
  scrollContainerRef: RefObject<HTMLDivElement | null>
  onOpenPdfAtPage?: (pageNumber: number) => void
  onClose: () => void
}

function TutorAssistantBubble({
  msg,
  scrollContainerRef,
  onOpenPdfAtPage,
  onClose,
}: TutorAssistantBubbleProps) {
  const contentRef = useRef<HTMLDivElement>(null)

  return (
    <div className="flex w-full max-w-[92%] flex-col gap-gutter-sm rounded-2xl rounded-bl-sm border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-md">
      <div ref={contentRef}>
        <MarkdownView
          content={msg.content}
          compact
          onPageClick={
            onOpenPdfAtPage
              ? (page) => {
                  onOpenPdfAtPage(page)
                  onClose()
                }
              : undefined
          }
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-gutter-xs border-t border-surface-container pt-gutter-xs">
        <div className="flex flex-wrap items-center gap-gutter-xs">
          {msg.sources && msg.sources.length > 0 ? (
            <>
              <span className="font-body text-label-sm text-on-surface-variant">
                Sources:
              </span>
              {msg.sources.slice(0, 4).map((src, idx) =>
                onOpenPdfAtPage ? (
                  <button
                    key={`${msg.id}-src-${idx}`}
                    type="button"
                    onClick={() => {
                      onOpenPdfAtPage(src.page_number)
                      onClose()
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-outline-variant bg-surface-container-lowest px-gutter-sm py-0.5 font-metric text-label-sm tabular-nums text-primary hover:border-primary"
                  >
                    <span>
                      Ch. {src.chapter_number}, p. {src.page_number}
                    </span>
                  </button>
                ) : (
                  <Badge key={`${msg.id}-src-${idx}`} variant="neutral">
                    <span className="font-metric tabular-nums">
                      Ch. {src.chapter_number}, p. {src.page_number}
                    </span>
                  </Badge>
                ),
              )}
            </>
          ) : null}
        </div>

        <ChapterAudioPlayer
          text={msg.content}
          compact
          highlightContainerRef={contentRef}
          scrollContainerRef={scrollContainerRef}
        />
      </div>
    </div>
  )
}

export interface BookTutorModalProps {
  open: boolean
  onClose: () => void
  bookId: string
  bookTitle: string
  activeChapter: ChapterSummary | null
  onOpenPdfAtPage?: (pageNumber: number) => void
}

const STARTER_PROMPTS = [
  'Teach me this chapter step by step',
  'Summarize the key ideas in simple terms',
  'Give me examples explained in the book',
  'Ask me 3 practice questions to check my understanding',
]

export function BookTutorModal({
  open,
  onClose,
  bookId,
  bookTitle,
  activeChapter,
  onOpenPdfAtPage,
}: BookTutorModalProps) {
  const [scope, setScope] = useState<'chapter' | 'book'>(activeChapter ? 'chapter' : 'book')
  const [messages, setMessages] = useState<ChatEntry[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)
  const [draft, setDraft] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const messagesScrollRef = useRef<HTMLDivElement>(null)
  const listEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const effectiveScope: 'chapter' | 'book' = activeChapter ? scope : 'book'
  const scopedChapterId = effectiveScope === 'chapter' ? (activeChapter?.id ?? null) : null

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void listTutorMessages(bookId, scopedChapterId, controller.signal)
      .then((records) => {
        setMessages(
          records.map((rec) => ({
            id: rec.id,
            role: rec.role,
            content: rec.content,
            sources: rec.sources,
            retrievalMode: rec.retrieval_mode ?? undefined,
          })),
        )
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load saved chat history.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingHistory(false)
        }
      })
    return () => controller.abort()
  }, [open, bookId, scopedChapterId])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!open) return
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isSending, open])

  if (!open) return null

  async function sendQuestion(rawQuestion: string) {
    const question = rawQuestion.trim()
    if (!question || isSending) return

    setError(null)
    setDraft('')

    const historyPayload: TutorMessage[] = messages.slice(-10).map((msg) => ({
      role: msg.role,
      content: msg.content,
    }))

    const userEntry: ChatEntry = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
    }
    setMessages((prev) => [...prev, userEntry])
    setIsSending(true)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const response = await askBookTutor(
        bookId,
        {
          question,
          chapter_id: effectiveScope === 'chapter' ? activeChapter?.id : null,
          history: historyPayload,
        },
        controller.signal,
      )
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: response.answer,
          sources: response.sources,
          retrievalMode: response.retrieval_mode,
        },
      ])
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not reach the AI tutor right now. Please try again.',
      )
    } finally {
      abortRef.current = null
      setIsSending(false)
    }
  }

  function handleScopeChange(nextScope: 'chapter' | 'book') {
    if (nextScope === scope) return
    setIsLoadingHistory(true)
    setError(null)
    setScope(nextScope)
  }

  async function handleClearHistory() {
    setError(null)
    try {
      await clearTutorMessages(bookId, scopedChapterId)
      setMessages([])
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not clear saved chat history.',
      )
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendQuestion(draft)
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
        aria-labelledby="tutor-modal-title"
        className="flex h-[85vh] max-h-[48rem] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-2xl"
      >
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-gutter-sm border-b border-surface-container bg-surface-container-low px-gutter-lg py-gutter-md">
          <div className="flex min-w-0 flex-1 items-start gap-gutter-sm">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
              <Icon name="auto_awesome" className="text-[20px]" />
            </span>
            <div className="flex min-w-0 flex-col">
              <h2
                id="tutor-modal-title"
                className="truncate font-headline text-title-lg text-on-surface"
              >
                AI Tutor · {bookTitle}
              </h2>
              <p className="truncate font-body text-label-sm text-on-surface-variant">
                Teaches strictly from the content inside this book
              </p>
            </div>
          </div>

          <div className="flex items-center gap-gutter-xs">
            {messages.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleClearHistory()}
              >
                <Icon name="delete_sweep" className="text-[18px]" />
                <span className="hidden sm:inline">Clear</span>
              </Button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Tutor"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-on-surface-variant transition-colors duration-[120ms] hover:bg-surface-container hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Icon name="close" className="text-[20px]" />
            </button>
          </div>
        </header>

        {/* Scope Selector */}
        {activeChapter ? (
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-surface-container px-gutter-lg py-gutter-xs">
            <span className="truncate font-body text-label-sm text-on-surface-variant">
              Focus:{' '}
              <span className="font-medium text-on-surface">
                {effectiveScope === 'chapter'
                  ? `Ch. ${activeChapter.chapter_number}: ${activeChapter.title}`
                  : 'Entire book'}
              </span>
            </span>

            <div className="inline-flex rounded-md border border-outline-variant bg-surface-container-low p-0.5">
              <button
                type="button"
                aria-pressed={effectiveScope === 'chapter'}
                onClick={() => handleScopeChange('chapter')}
                className={`cursor-pointer rounded px-gutter-sm py-1 font-body text-label-sm transition-colors duration-[120ms] ${
                  effectiveScope === 'chapter'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                This chapter
              </button>
              <button
                type="button"
                aria-pressed={effectiveScope === 'book'}
                onClick={() => handleScopeChange('book')}
                className={`cursor-pointer rounded px-gutter-sm py-1 font-body text-label-sm transition-colors duration-[120ms] ${
                  effectiveScope === 'book'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Whole book
              </button>
            </div>
          </div>
        ) : null}

        {/* Messages Area */}
        <div
          ref={messagesScrollRef}
          className="flex-1 space-y-gutter-md overflow-y-auto px-gutter-lg py-gutter-md"
        >
          {isLoadingHistory ? (
            <div aria-busy="true" aria-label="Loading conversation history" className="space-y-gutter-md py-gutter-sm">
              <div className="flex justify-end">
                <Skeleton className="h-10 w-2/5 rounded-2xl rounded-br-sm" />
              </div>
              <div className="flex justify-start">
                <div className="flex w-4/5 flex-col gap-gutter-xs rounded-2xl rounded-bl-sm border border-outline-variant bg-surface-container-low p-gutter-md">
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </div>
              <div className="flex justify-end">
                <Skeleton className="h-10 w-1/3 rounded-2xl rounded-br-sm" />
              </div>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-gutter-md py-gutter-lg text-center">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-surface-variant text-primary">
                <Icon name="school" className="text-[24px]" />
              </span>
              <div className="flex max-w-md flex-col gap-gutter-xs">
                <h3 className="font-headline text-title-lg text-on-surface">
                  What would you like to learn?
                </h3>
                <p className="font-body text-body-md text-on-surface-variant">
                  Ask any question about this book and get a step-by-step explanation grounded in the book&rsquo;s own text and pages.
                </p>
              </div>

              <div className="grid w-full max-w-lg grid-cols-1 gap-gutter-xs sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isSending}
                    onClick={() => void sendQuestion(prompt)}
                    className="cursor-pointer rounded-lg border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm text-left font-body text-body-md text-on-surface transition-colors duration-[120ms] hover:border-primary hover:bg-surface-variant/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-gutter-md py-gutter-sm font-body text-body-md text-on-primary">
                    {msg.content}
                  </div>
                ) : (
                  <TutorAssistantBubble
                    msg={msg}
                    scrollContainerRef={messagesScrollRef}
                    onOpenPdfAtPage={onOpenPdfAtPage}
                    onClose={onClose}
                  />
                )}
              </div>
            ))
          )}

          {isSending ? (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-gutter-sm rounded-2xl rounded-bl-sm border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm font-body text-body-md text-on-surface-variant">
                <Icon
                  name="progress_activity"
                  className="text-[18px] text-primary motion-safe:animate-spin"
                />
                <span>Reading book excerpts and preparing explanation...</span>
              </div>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-gutter-sm rounded-md border border-error/25 bg-error-container px-gutter-md py-gutter-sm font-body text-body-md text-on-error-container"
            >
              <Icon name="error" className="mt-0.5 shrink-0 text-[18px]" />
              <span>{error}</span>
            </div>
          ) : null}

          <div ref={listEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-gutter-sm border-t border-surface-container bg-surface-container-lowest px-gutter-lg py-gutter-md"
        >
          <Input
            ref={inputRef}
            aria-label="Ask the AI tutor a question"
            value={draft}
            disabled={isSending}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              effectiveScope === 'chapter' && activeChapter
                ? `Ask about Ch. ${activeChapter.chapter_number}: ${activeChapter.title}...`
                : `Ask anything from ${bookTitle}...`
            }
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={!draft.trim() || isSending}
            className="shrink-0"
          >
            <Icon name="send" className="text-[18px]" />
            <span className="hidden sm:inline">Ask</span>
          </Button>
        </form>
      </div>
    </div>
  )
}
