export type BookStatus =
  | 'pending'
  | 'extracting'
  | 'chaptering'
  | 'formatting'
  | 'analyzing'
  | 'chunking'
  | 'embedding'
  | 'saving'
  | 'ready'
  | 'failed'

export interface BookEvent {
  id: string
  sequence: number
  stage: string
  message: string
  progress_percent: number
  created_at: string
}

export interface Concept {
  id: string
  order_index: number
  title: string
  explanation: string
  key_points: string[]
  examples: string[]
  difficulty: string
  page_ref: number | null
}

export interface ChapterSummary {
  id: string
  chapter_number: number
  title: string
  summary: string
  start_page: number
  end_page: number
  concept_count: number
}

export interface BookArtifact {
  id: string
  artifact_type: 'raw_text' | 'parser_json' | 'parser_markdown' | 'ai_markdown' | string
  parser_name: string
  model_name: string | null
  content_type: string
  size_bytes: number
  sha256: string
  status: string
  error_message: string | null
  metadata_json: Record<string, unknown>
  created_at: string
}

export interface BookAsset {
  id: string
  asset_type: string
  page_number: number
  caption: string | null
  bbox: Record<string, number> | null
  mime_type: string
  size_bytes: number
  url: string
  created_at: string
}

export interface ChapterDetail extends ChapterSummary {
  book_id: string
  content: string
  raw_content: string
  parser_markdown: string
  formatted_markdown: string | null
  formatting_status: string
  formatting_notes: Array<{ issue_type?: string; description?: string; page_number?: number | null }>
  concepts: Concept[]
}

export interface BookSummary {
  id: string
  file_id: string
  original_filename: string
  size_bytes: number
  title: string
  author: string | null
  subject: string | null
  page_count: number
  status: BookStatus
  progress_percent: number
  status_message: string
  sub_progress_label?: string | null
  sub_progress_percent?: number | null
  sub_progress_current?: number | null
  sub_progress_total?: number | null
  chapter_count: number
  concept_count: number
  chunk_count: number
  parser_name: string
  formatting_enabled: boolean
  formatting_tokens: number
  formatting_cost_usd: number | null
  error_message: string | null
  created_at: string
  updated_at: string
}

export interface BookDetail extends BookSummary {
  chapters: ChapterSummary[]
  events: BookEvent[]
}

export interface BookChunkSearchResult {
  chunk_id: string
  chapter_id: string
  chapter_number: number
  chapter_title: string
  page_number: number
  content: string
  similarity: number
}

export interface TutorMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface TutorRequest {
  question: string
  chapter_id?: string | null
  history?: TutorMessage[]
}

export interface TutorSource {
  chapter_id: string
  chapter_number: number
  chapter_title: string
  page_number: number
  excerpt: string
  similarity: number | null
}

export interface TutorResponse {
  answer: string
  sources: TutorSource[]
  retrieval_mode: 'chunks' | 'chapter_text'
}

export interface TutorMessageRecord {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources: TutorSource[]
  retrieval_mode: 'chunks' | 'chapter_text' | null
  created_at: string
}

export interface AssessmentQuestion {
  id: string
  question: string
  options: string[]
  correct_index: number
  explanation: string
  difficulty: 'intro' | 'intermediate' | 'advanced' | string
  page_ref: number | null
}

export interface ChapterAssessmentRequest {
  question_count?: number
}

export interface AssessmentAttempt {
  id: string
  assessment_id: string
  score: number
  total_questions: number
  score_percent: number
  answers: Record<string, number>
  completed_at: string
}

export interface ChapterAssessmentResponse {
  id: string
  book_id: string
  chapter_id: string
  chapter_number: number
  chapter_title: string
  questions: AssessmentQuestion[]
  created_at: string
  latest_attempt: AssessmentAttempt | null
}

export interface CompletedAssessmentItem {
  attempt_id: string
  assessment_id: string
  book_id: string
  book_title: string
  book_subject: string | null
  chapter_id: string
  chapter_number: number
  chapter_title: string
  score: number
  total_questions: number
  score_percent: number
  completed_at: string
}

export const BOOK_STATUS_LABELS: Record<BookStatus, string> = {
  pending: 'Queued',
  extracting: 'Extracting PDF',
  chaptering: 'Detecting chapters',
  formatting: 'Formatting Markdown',
  analyzing: 'Extracting concepts',
  chunking: 'Chunking text',
  embedding: 'Generating embeddings',
  saving: 'Saving to database',
  ready: 'Ready',
  failed: 'Failed',
}

export function isTerminalBookStatus(status: BookStatus): boolean {
  return status === 'ready' || status === 'failed'
}

export function getBookStatusBadgeVariant(
  status: BookStatus,
): 'success' | 'warning' | 'error' | 'neutral' {
  if (status === 'ready') return 'success'
  if (status === 'failed') return 'error'
  if (status === 'pending') return 'neutral'
  return 'warning'
}

export function formatEventTime(isoDate: string): string {
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}
