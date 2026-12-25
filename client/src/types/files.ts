export interface UploadedFile {
  id: string
  original_filename: string
  content_type: string
  size_bytes: number
  created_at: string
}

/** Matches server default MAX_UPLOAD_SIZE_BYTES (50 MB). */
export const MAX_PDF_UPLOAD_BYTES = 50 * 1024 * 1024

export function isPdfFile(file: Pick<UploadedFile, 'original_filename' | 'content_type'>): boolean {
  return (
    file.content_type === 'application/pdf' ||
    file.original_filename.toLowerCase().endsWith('.pdf')
  )
}

export function isPdfBrowserFile(file: File): boolean {
  const lowerName = file.name.toLowerCase()
  const mime = file.type.toLowerCase()
  const hasPdfExtension = lowerName.endsWith('.pdf')
  const hasValidMime = mime === '' || mime === 'application/pdf' || mime === 'application/octet-stream'
  return hasPdfExtension && hasValidMime
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`
  const mb = kb / 1024
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`
}

export function formatUploadedDate(isoDate: string): string {
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function getFileKindLabel(file: Pick<UploadedFile, 'original_filename' | 'content_type'>): string {
  if (isPdfFile(file)) return 'PDF'
  const dotIdx = file.original_filename.lastIndexOf('.')
  if (dotIdx !== -1 && dotIdx < file.original_filename.length - 1) {
    return file.original_filename.slice(dotIdx + 1).toUpperCase()
  }
  return 'FILE'
}
