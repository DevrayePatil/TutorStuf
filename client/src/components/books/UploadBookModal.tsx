import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent } from 'react'
import { ApiError, apiRequest } from '../../lib/api'
import { uploadBookWithProgress } from '../../lib/booksApi'
import type { BookDetail } from '../../types/books'
import {
  MAX_PDF_UPLOAD_BYTES,
  formatFileSize,
  isPdfBrowserFile,
} from '../../types/files'
import { Badge, Button, Field, Icon, Input, ProgressBar } from '../ui'

function validatePdfSelection(file: File, maxBytes: number): string | null {
  if (!isPdfBrowserFile(file)) {
    return 'Please select a valid PDF file (.pdf). Other document formats are not accepted.'
  }
  if (file.size === 0) {
    return 'The selected PDF file is empty. Please choose a different file.'
  }
  if (file.size > maxBytes) {
    return `This file is ${formatFileSize(file.size)}, which exceeds the ${formatFileSize(maxBytes)} upload limit.`
  }
  return null
}

export interface UploadBookModalProps {
  open: boolean
  onClose: () => void
  onUploaded: (book: BookDetail) => void
}

export function UploadBookModal({
  open,
  onClose,
  onUploaded,
}: UploadBookModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [subject, setSubject] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [selectionError, setSelectionError] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [maxUploadBytes, setMaxUploadBytes] = useState(MAX_PDF_UPLOAD_BYTES)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploadAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!open) return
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
  }, [open])

  useEffect(() => {
    if (!open) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isUploading) {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, isUploading, onClose])

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort()
    }
  }, [])

  if (!open) return null

  function handleCandidateFile(file: File | undefined) {
    if (!file) return
    setUploadError(null)
    const validationError = validatePdfSelection(file, maxUploadBytes)
    if (validationError) {
      setSelectionError(validationError)
      setSelectedFile(null)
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

  function resetAndClose() {
    if (isUploading) return
    setSelectedFile(null)
    setTitle('')
    setAuthor('')
    setSubject('')
    setSelectionError(null)
    setUploadError(null)
    setUploadProgress(0)
    onClose()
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
      setSelectedFile(null)
      setTitle('')
      setAuthor('')
      setSubject('')
      setUploadProgress(0)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
      onUploaded(created)
      onClose()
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-gutter-sm backdrop-blur-[2px] sm:p-gutter-lg"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isUploading) resetAndClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-book-modal-title"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-2xl"
      >
        <header className="flex items-start justify-between gap-gutter-sm border-b border-surface-container bg-surface-container-low px-gutter-lg py-gutter-md">
          <div className="flex min-w-0 items-start gap-gutter-sm">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
              <Icon name="upload_file" className="text-[20px]" />
            </span>
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <h2
                  id="upload-book-modal-title"
                  className="font-headline text-title-lg text-on-surface"
                >
                  Upload PDF book
                </h2>
                <Badge variant="warning" icon="admin_panel_settings">
                  Admin
                </Badge>
              </div>
              <p className="font-body text-body-md text-on-surface-variant">
                Title and author are auto-detected from the PDF if left blank.
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            disabled={isUploading}
            aria-label="Close upload modal"
            onClick={resetAndClose}
          >
            <Icon name="close" className="text-[18px]" />
          </Button>
        </header>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-gutter-md overflow-y-auto px-gutter-lg py-gutter-lg">
          <input
            ref={fileInputRef}
            id="modal-pdf-book-input"
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleInputChange}
            disabled={isUploading}
            className="sr-only"
          />

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-gutter-sm rounded-xl border-2 border-dashed px-gutter-lg py-gutter-xl text-center transition-colors duration-[120ms] ease-out ${
              isDragging
                ? 'border-primary bg-surface-variant/50'
                : 'border-outline-variant bg-surface-container-low hover:border-primary/60'
            }`}
          >
            <span
              className={`inline-flex h-12 w-12 items-center justify-center rounded-full ${
                isDragging ? 'bg-primary text-on-primary' : 'bg-surface-variant text-primary'
              }`}
            >
              <Icon
                name={isDragging ? 'file_download' : 'upload_file'}
                className="text-[24px]"
              />
            </span>
            <div className="flex flex-col gap-0.5">
              <p className="font-headline text-title-md text-on-surface">
                {isDragging ? 'Drop your PDF book here' : 'Drag and drop your PDF book'}
              </p>
              <p className="font-body text-label-sm text-on-surface-variant">
                Accepts <span className="font-semibold text-on-surface">.pdf</span> files up to{' '}
                <span className="font-metric tabular-nums text-on-surface">
                  {formatFileSize(maxUploadBytes)}
                </span>
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="folder_open" className="text-[16px]" />
              <span>{selectedFile ? 'Choose a different PDF' : 'Browse PDF files'}</span>
            </Button>
          </div>

          {selectedFile ? (
            <div className="flex items-center justify-between gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-sm">
              <div className="flex min-w-0 items-center gap-gutter-sm">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-variant text-primary">
                  <Icon name="picture_as_pdf" className="text-[20px]" />
                </span>
                <div className="flex min-w-0 flex-col">
                  <span className="truncate font-body text-body-md font-semibold text-on-surface">
                    {selectedFile.name}
                  </span>
                  <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                    {formatFileSize(selectedFile.size)}
                  </span>
                </div>
              </div>

              {!isUploading ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearSelectedFile}
                  aria-label={`Remove selected file ${selectedFile.name}`}
                >
                  <Icon name="close" className="text-[16px]" />
                </Button>
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
            <Field id="modal-book-title" label="Book title (optional)">
              <Input
                id="modal-book-title"
                disabled={isUploading}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Auto-detected from PDF"
              />
            </Field>
            <Field id="modal-book-author" label="Author (optional)">
              <Input
                id="modal-book-author"
                disabled={isUploading}
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Optional"
              />
            </Field>
            <Field id="modal-book-subject" label="Subject (optional)">
              <Input
                id="modal-book-subject"
                disabled={isUploading}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Optional"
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

          <footer className="flex flex-wrap items-center justify-end gap-gutter-sm border-t border-surface-container pt-gutter-md">
            {isUploading ? (
              <Button
                variant="secondary"
                size="md"
                onClick={() => uploadAbortRef.current?.abort()}
              >
                Cancel upload
              </Button>
            ) : (
              <Button variant="ghost" size="md" onClick={resetAndClose}>
                Cancel
              </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={!selectedFile || isUploading}
            >
              <Icon name="cloud_upload" className="text-[18px]" />
              <span>{isUploading ? 'Uploading...' : 'Upload & process PDF'}</span>
            </Button>
          </footer>
        </form>
      </div>
    </div>
  )
}
