import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent } from 'react'
import { Link } from 'react-router'
import { IngestionProgressCard } from '../components/books/IngestionProgressCard'
import { Badge, Button, Card, Field, Icon, Input, ProgressBar } from '../components/ui'
import { ApiError, apiRequest } from '../lib/api'
import { getBookDetail, reprocessBook, uploadBookWithProgress } from '../lib/booksApi'
import { isTerminalBookStatus } from '../types/books'
import type { BookDetail } from '../types/books'
import {
  MAX_PDF_UPLOAD_BYTES,
  formatFileSize,
  isPdfBrowserFile,
} from '../types/files'

function validatePdfSelection(file: File, maxBytes: number): string | null {
  if (!isPdfBrowserFile(file)) {
    return 'Please select a valid PDF file (.pdf). Other document formats are not accepted on this page.'
  }
  if (file.size === 0) {
    return 'The selected PDF file is empty. Please choose a different file.'
  }
  if (file.size > maxBytes) {
    return `This file is ${formatFileSize(file.size)}, which exceeds the ${formatFileSize(maxBytes)} upload limit.`
  }
  return null
}

export function UploadBookPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const uploadAbortRef = useRef<AbortController | null>(null)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [subject, setSubject] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [selectionError, setSelectionError] = useState<string | null>(null)

  const [isUploading, setIsUploading] = useState(false)
  const [maxUploadBytes, setMaxUploadBytes] = useState(MAX_PDF_UPLOAD_BYTES)

  useEffect(() => {
    const controller = new AbortController()
    void apiRequest<{ max_upload_size_bytes: number }>('/api/config', {
      method: 'GET',
      signal: controller.signal,
    })
      .then((cfg) => {
        if (cfg.max_upload_size_bytes > 0) {
          setMaxUploadBytes(cfg.max_upload_size_bytes)
        }
      })
      .catch(() => {
        // Keep fallback default if config endpoint is unavailable.
      })
    return () => controller.abort()
  }, [])
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const [activeBook, setActiveBook] = useState<BookDetail | null>(null)
  const [isReprocessing, setIsReprocessing] = useState(false)

  const pollBook = useCallback(async (bookId: string, signal?: AbortSignal) => {
    try {
      const detail = await getBookDetail(bookId, signal)
      setActiveBook(detail)
    } catch {
      // Next poll tick will retry cleanly while processing is running.
    }
  }, [])

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort()
    }
  }, [])

  // Live poll ingestion progress until the book reaches ready or failed.
  const activeBookId = activeBook?.id
  const activeStatus = activeBook?.status
  useEffect(() => {
    if (!activeBookId || !activeStatus || isTerminalBookStatus(activeStatus)) return
    const controller = new AbortController()
    const timer = window.setInterval(() => {
      void pollBook(activeBookId, controller.signal)
    }, 1000)
    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [activeBookId, activeStatus, pollBook])

  function handleCandidateFile(file: File | undefined) {
    if (!file || isUploading) return
    setUploadError(null)

    const error = validatePdfSelection(file, maxUploadBytes)
    if (error) {
      setSelectedFile(null)
      setSelectionError(error)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
      return
    }

    setSelectionError(null)
    setSelectedFile(file)
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    handleCandidateFile(event.target.files?.[0])
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (!isUploading) setIsDragging(true)
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false)
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    if (isUploading) return
    handleCandidateFile(event.dataTransfer.files?.[0])
  }

  function clearSelectedFile() {
    if (isUploading) return
    setSelectedFile(null)
    setSelectionError(null)
    setUploadError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function openFilePicker() {
    if (!isUploading) {
      fileInputRef.current?.click()
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedFile || isUploading) return

    const validationError = validatePdfSelection(selectedFile, maxUploadBytes)
    if (validationError) {
      setSelectionError(validationError)
      return
    }

    const controller = new AbortController()
    uploadAbortRef.current = controller
    setIsUploading(true)
    setUploadProgress(0)
    setUploadError(null)

    try {
      const created = await uploadBookWithProgress({
        file: selectedFile,
        title,
        author,
        subject,
        onProgress: setUploadProgress,
        signal: controller.signal,
      })
      setActiveBook(created)
      setSelectedFile(null)
      setTitle('')
      setAuthor('')
      setSubject('')
      setUploadProgress(100)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setUploadError('Upload was canceled.')
      } else {
        setUploadError(
          error instanceof ApiError
            ? error.message
            : 'Could not upload the PDF book. Please try again.',
        )
      }
    } finally {
      uploadAbortRef.current = null
      setIsUploading(false)
    }
  }

  async function handleReprocessActive() {
    if (!activeBook || isReprocessing) return
    setIsReprocessing(true)
    try {
      await reprocessBook(activeBook.id)
      await pollBook(activeBook.id)
    } catch (error) {
      setUploadError(
        error instanceof ApiError ? error.message : 'Could not restart processing.',
      )
    } finally {
      setIsReprocessing(false)
    }
  }

  return (
    <div className="flex flex-col gap-section">
      {/* Header */}
      <header className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg md:flex-row md:items-end">
        <div className="flex max-w-prose flex-col gap-gutter-xs">
          <Link
            to="/"
            className="inline-flex w-fit items-center gap-gutter-xs font-body text-label-lg text-on-surface-variant transition-colors duration-[120ms] hover:text-primary"
          >
            <Icon name="arrow_back" className="text-[18px]" />
            <span>Back to library</span>
          </Link>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h1 className="font-headline text-headline-lg text-on-surface">Upload PDF Book</h1>
            <Badge variant="warning" icon="admin_panel_settings">
              Admin only
            </Badge>
          </div>
          <p className="text-pretty font-body text-body-lg text-on-surface-variant">
            Upload a PDF book to extract chapters and concepts, chunk text for the AI tutor, and save embeddings into PostgreSQL pgvector.
          </p>
        </div>
      </header>

      {/* Upload Form & Pipeline Overview */}
      <section
        aria-labelledby="upload-form-heading"
        className="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-12"
      >
        <Card padding="xl" className="flex flex-col gap-gutter-lg lg:col-span-8">
          <div className="flex flex-col gap-gutter-xs">
            <h2 id="upload-form-heading" className="font-headline text-headline-md text-on-surface">
              Add a book from your device
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              The file is saved first, then chapters, concepts, chunks, and OpenAI embeddings are processed in the background.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <input
              ref={fileInputRef}
              id="pdf-book-input"
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleInputChange}
              disabled={isUploading}
              className="sr-only"
              aria-describedby="pdf-upload-hint"
            />

            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center gap-gutter-md rounded-xl border-2 border-dashed px-gutter-lg py-gutter-xl text-center transition-colors duration-[120ms] ease-out ${
                isDragging
                  ? 'border-primary bg-surface-variant/50'
                  : 'border-outline-variant bg-surface-container-low hover:border-primary/60'
              }`}
            >
              <span
                className={`inline-flex h-14 w-14 items-center justify-center rounded-full ${
                  isDragging ? 'bg-primary text-on-primary' : 'bg-surface-variant text-primary'
                }`}
              >
                <Icon
                  name={isDragging ? 'file_download' : 'upload_file'}
                  className="text-[28px]"
                />
              </span>

              <div className="flex flex-col gap-gutter-xs">
                <p className="font-headline text-title-lg text-on-surface">
                  {isDragging ? 'Drop your PDF book here' : 'Drag and drop your PDF book'}
                </p>
                <p id="pdf-upload-hint" className="font-body text-body-md text-on-surface-variant">
                  Accepts <span className="font-semibold text-on-surface">.pdf</span> files up to{' '}
                  <span className="font-metric tabular-nums text-on-surface">
                    {formatFileSize(maxUploadBytes)}
                  </span>
                </p>
              </div>

              <Button variant="secondary" size="md" disabled={isUploading} onClick={openFilePicker}>
                <Icon name="folder_open" className="text-[18px]" />
                <span>{selectedFile ? 'Choose a different PDF' : 'Browse PDF files'}</span>
              </Button>
            </div>

            {selectedFile ? (
              <div className="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-md sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-gutter-md">
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-variant text-primary">
                    <Icon name="picture_as_pdf" className="text-[24px]" />
                  </span>
                  <div className="flex min-w-0 flex-col gap-gutter-xs">
                    <span className="truncate font-body text-title-md text-on-surface">
                      {selectedFile.name}
                    </span>
                    <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                      PDF document · {formatFileSize(selectedFile.size)}
                    </span>
                  </div>
                </div>

                {!isUploading ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearSelectedFile}
                    aria-label={`Remove selected file ${selectedFile.name}`}
                    className="self-end sm:self-center"
                  >
                    <Icon name="close" className="text-[18px]" />
                    <span>Remove</span>
                  </Button>
                ) : null}
              </div>
            ) : null}

            {/* Optional Metadata */}
            <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
              <Field id="book-title" label="Book title (optional)">
                <Input
                  id="book-title"
                  disabled={isUploading}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Auto-detected from PDF if left blank"
                />
              </Field>
              <Field id="book-author" label="Author (optional)">
                <Input
                  id="book-author"
                  disabled={isUploading}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Dr. David Klein"
                />
              </Field>
              <Field id="book-subject" label="Subject (optional)">
                <Input
                  id="book-subject"
                  disabled={isUploading}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Chemistry"
                />
              </Field>
            </div>

            {isUploading ? (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md"
              >
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-label-lg text-on-surface">
                    Uploading PDF to server...
                  </span>
                  <span className="font-metric text-label-lg tabular-nums text-primary">
                    {uploadProgress}%
                  </span>
                </div>
                <ProgressBar
                  value={uploadProgress}
                  label="PDF upload progress"
                  tone="primary"
                  height="md"
                />
              </div>
            ) : null}

            {selectionError || uploadError ? (
              <div
                role="alert"
                className="flex items-start gap-gutter-sm rounded-md border border-error/25 bg-error-container px-gutter-md py-gutter-sm font-body text-body-md text-on-error-container"
              >
                <Icon name="error" className="mt-0.5 shrink-0 text-[18px]" />
                <span>{selectionError ?? uploadError}</span>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={!selectedFile || isUploading}
              >
                <Icon name="cloud_upload" className="text-[18px]" />
                <span>{isUploading ? 'Uploading...' : 'Upload & process PDF'}</span>
              </Button>

              {isUploading ? (
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => uploadAbortRef.current?.abort()}
                >
                  <Icon name="close" className="text-[18px]" />
                  <span>Cancel upload</span>
                </Button>
              ) : null}
            </div>
          </form>
        </Card>

        <Card variant="tonal" padding="xl" as="aside" className="flex flex-col gap-gutter-md lg:col-span-4">
          <h2 className="font-headline text-headline-md text-on-surface">What happens next</h2>
          <ol className="flex flex-col gap-gutter-md font-body text-body-md text-on-surface-variant">
            <li className="flex items-start gap-gutter-sm">
              <Badge variant="numeric">1</Badge>
              <span>Saves the verified PDF file to server storage and creates a book record.</span>
            </li>
            <li className="flex items-start gap-gutter-sm">
              <Badge variant="numeric">2</Badge>
              <span>Extracts page text and detects chapters from bookmarks or headings.</span>
            </li>
            <li className="flex items-start gap-gutter-sm">
              <Badge variant="numeric">3</Badge>
              <span>Extracts summaries and concepts per chapter using OpenAI (or heuristic fallback if no key is set).</span>
            </li>
            <li className="flex items-start gap-gutter-sm">
              <Badge variant="numeric">4</Badge>
              <span>Chunks chapter text, generates OpenAI embeddings, and saves everything into PostgreSQL pgvector.</span>
            </li>
          </ol>
        </Card>
      </section>

      {/* Live Processing Progress */}
      {activeBook ? (
        <IngestionProgressCard
          book={activeBook}
          canManage
          showOpenButton
          isReprocessing={isReprocessing}
          onReprocess={() => void handleReprocessActive()}
        />
      ) : null}
    </div>
  )
}
