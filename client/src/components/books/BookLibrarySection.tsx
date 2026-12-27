import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Badge, Button, Card, Icon, Skeleton, Tabs } from '../ui'
import type { TabOption } from '../ui'
import {
  downloadAuthorizedFile,
  openAuthorizedFileInNewTab,
  useAuthorizedBlobUrl,
} from '../../lib/authFiles'
import { getFileContentUrl } from '../../lib/filesApi'
import {
  formatFileSize,
  formatUploadedDate,
  getFileKindLabel,
  isPdfFile,
} from '../../types/files'
import type { UploadedFile } from '../../types/files'

type FileFilter = 'pdf' | 'all'

export interface BookLibrarySectionProps {
  files: UploadedFile[]
  isLoading: boolean
  error: string | null
  canManage: boolean
  heading?: string
  description?: string
  previewFile: UploadedFile | null
  onPreviewChange: (file: UploadedFile | null) => void
  onRetry: () => void
  onDelete?: (file: UploadedFile) => Promise<void>
  emptyAction?: ReactNode
}

export function BookLibrarySection({
  files,
  isLoading,
  error,
  canManage,
  heading = 'Library books',
  description = 'Preview PDFs inline, open them in a new tab, or download a copy.',
  previewFile,
  onPreviewChange,
  onRetry,
  onDelete,
  emptyAction,
}: BookLibrarySectionProps) {
  const [fileFilter, setFileFilter] = useState<FileFilter>('pdf')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const previewUrl = previewFile ? getFileContentUrl(previewFile.id, true) : null
  const preview = useAuthorizedBlobUrl(previewUrl)

  const pdfFiles = useMemo(() => files.filter(isPdfFile), [files])
  const hasOtherFiles = files.length > pdfFiles.length

  const visibleFiles = useMemo(
    () => (fileFilter === 'all' ? files : pdfFiles),
    [fileFilter, files, pdfFiles],
  )

  const filterOptions: TabOption<FileFilter>[] = useMemo(
    () => [
      { id: 'pdf', label: `PDF books (${pdfFiles.length})` },
      { id: 'all', label: `All files (${files.length})` },
    ],
    [pdfFiles.length, files.length],
  )

  async function handleConfirmDelete(file: UploadedFile) {
    if (!onDelete) return
    setDeletingId(file.id)
    try {
      await onDelete(file)
      setConfirmDeleteId(null)
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Inline PDF Preview */}
      {previewFile ? (
        <Card
          as="section"
          aria-labelledby="pdf-preview-heading"
          padding="none"
          variant="highlight"
          className="overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-md">
            <div className="flex min-w-0 items-center gap-gutter-sm">
              <Icon name="picture_as_pdf" className="text-[20px] text-primary" />
              <h2
                id="pdf-preview-heading"
                className="truncate font-headline text-title-lg text-on-surface"
              >
                {previewFile.original_filename}
              </h2>
            </div>

            <div className="flex items-center gap-gutter-sm">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setActionError(null)
                  void openAuthorizedFileInNewTab(getFileContentUrl(previewFile.id, true)).catch(
                    () => setActionError('Could not open file in a new tab.'),
                  )
                }}
              >
                <Icon name="open_in_new" className="text-[16px]" />
                <span>Open in new tab</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onPreviewChange(null)}
                aria-label="Close PDF preview"
              >
                <Icon name="close" className="text-[18px]" />
                <span>Close</span>
              </Button>
            </div>
          </div>

          {preview.isLoading ? (
            <div className="flex h-[32rem] w-full items-center justify-center bg-surface-container-lowest font-body text-body-md text-on-surface-variant">
              Loading PDF preview...
            </div>
          ) : preview.error || !preview.blobUrl ? (
            <div className="flex h-[32rem] w-full items-center justify-center bg-surface-container-lowest p-gutter-lg font-body text-body-md text-error">
              {preview.error ?? 'Unable to load PDF preview.'}
            </div>
          ) : (
            <iframe
              title={`Preview of ${previewFile.original_filename}`}
              src={preview.blobUrl}
              className="h-[32rem] w-full bg-surface-container-lowest"
            />
          )}
        </Card>
      ) : null}

      {/* Uploaded Books List */}
      <section aria-labelledby="uploaded-books-heading" className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-md sm:flex-row sm:items-center">
          <div>
            <h2 id="uploaded-books-heading" className="font-headline text-headline-md text-on-surface">
              {heading}
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">{description}</p>
          </div>

          {hasOtherFiles ? (
            <Tabs
              ariaLabel="Filter uploaded files"
              variant="pills"
              options={filterOptions}
              value={fileFilter}
              onChange={setFileFilter}
            />
          ) : null}
        </div>

        {error || actionError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-md border border-error/25 bg-error-container px-gutter-md py-gutter-sm font-body text-body-md text-on-error-container"
          >
            <div className="flex items-center gap-gutter-sm">
              <Icon name="error" className="shrink-0 text-[18px]" />
              <span>{error ?? actionError}</span>
            </div>
            {error ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Retry
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setActionError(null)}>
                Dismiss
              </Button>
            )}
          </div>
        ) : null}

        {isLoading ? (
          <ul
            aria-busy="true"
            aria-label="Loading library books"
            className="grid grid-cols-1 gap-gutter-md md:grid-cols-2"
          >
            {[0, 1, 2, 3].map((idx) => (
              <li key={idx}>
                <Card padding="lg" className="flex h-full flex-col justify-between gap-gutter-md">
                  <div className="flex items-start gap-gutter-md">
                    <Skeleton className="h-11 w-11 shrink-0 rounded-md" />
                    <div className="flex flex-1 flex-col gap-gutter-xs">
                      <Skeleton className="h-5 w-3/4" />
                      <Skeleton className="h-3.5 w-1/2" />
                    </div>
                  </div>
                  <div className="flex gap-gutter-xs border-t border-surface-container pt-gutter-sm">
                    <Skeleton className="h-8 w-24 rounded-md" />
                    <Skeleton className="h-8 w-28 rounded-md" />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        ) : visibleFiles.length === 0 ? (
          <Card
            variant="tonal"
            padding="xl"
            as="div"
            className="flex flex-col items-center gap-gutter-sm text-center"
          >
            <Icon name="menu_book" className="text-[32px] text-on-surface-variant" />
            <h3 className="font-headline text-title-lg text-on-surface">
              No PDF books available yet
            </h3>
            <p className="max-w-md font-body text-body-md text-on-surface-variant">
              {canManage
                ? 'Upload a PDF book to make it available for preview and download across the library.'
                : 'Your administrator has not uploaded any PDF books yet. Check back soon.'}
            </p>
            {emptyAction}
          </Card>
        ) : (
          <ul className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
            {visibleFiles.map((file) => {
              const isPdf = isPdfFile(file)
              const isConfirming = confirmDeleteId === file.id
              const isDeleting = deletingId === file.id
              const isPreviewing = previewFile?.id === file.id

              return (
                <li key={file.id}>
                  <Card
                    padding="lg"
                    variant={isPreviewing ? 'highlight' : 'elevated'}
                    className="flex h-full flex-col justify-between gap-gutter-md"
                  >
                    <div className="flex items-start gap-gutter-md">
                      <span
                        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md ${
                          isPdf
                            ? 'bg-surface-variant text-primary'
                            : 'bg-surface-container-low text-on-surface-variant'
                        }`}
                      >
                        <Icon
                          name={isPdf ? 'picture_as_pdf' : 'description'}
                          className="text-[24px]"
                        />
                      </span>

                      <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                        <div className="flex items-start justify-between gap-gutter-sm">
                          <h3 className="break-words font-headline text-title-md text-on-surface">
                            {file.original_filename}
                          </h3>
                          <Badge variant={isPdf ? 'success' : 'neutral'} className="shrink-0">
                            {getFileKindLabel(file)}
                          </Badge>
                        </div>
                        <p className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                          {formatFileSize(file.size_bytes)} · Uploaded {formatUploadedDate(file.created_at)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-surface-container pt-gutter-sm">
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        {isPdf ? (
                          <Button
                            variant={isPreviewing ? 'soft' : 'secondary'}
                            size="sm"
                            aria-pressed={isPreviewing}
                            onClick={() => onPreviewChange(isPreviewing ? null : file)}
                          >
                            <Icon name="visibility" className="text-[16px]" />
                            <span>{isPreviewing ? 'Hide preview' : 'Preview'}</span>
                          </Button>
                        ) : null}

                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setActionError(null)
                            void downloadAuthorizedFile(
                              getFileContentUrl(file.id, false),
                              file.original_filename,
                            ).catch(() => setActionError(`Could not download "${file.original_filename}".`))
                          }}
                        >
                          <Icon name="download" className="text-[16px]" />
                          <span>Download</span>
                        </Button>
                      </div>

                      {canManage && onDelete ? (
                        isConfirming ? (
                          <div className="flex items-center gap-gutter-xs">
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </Button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleConfirmDelete(file)}
                              className="inline-flex cursor-pointer items-center gap-gutter-xs rounded-md bg-error px-gutter-md py-gutter-xs font-body text-label-sm font-semibold text-on-error transition-opacity duration-[120ms] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              <Icon name="delete" className="text-[16px]" />
                              <span>{isDeleting ? 'Deleting...' : 'Confirm delete'}</span>
                            </button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete ${file.original_filename}`}
                            onClick={() => setConfirmDeleteId(file.id)}
                            className="text-on-surface-variant hover:text-error"
                          >
                            <Icon name="delete" className="text-[18px]" />
                            <span>Delete</span>
                          </Button>
                        )
                      ) : null}
                    </div>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
