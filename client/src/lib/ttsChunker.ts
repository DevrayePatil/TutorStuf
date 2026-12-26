const HTML_COMMENT_RE = /<!--.*?-->/gs
const FENCED_CODE_RE = /```.*?```/gs
const IMAGE_RE = /!\[([^\]]*)\]\([^)]+\)/g
const LINK_RE = /\[([^\]]+)\]\([^)]+\)/g
const INLINE_CODE_RE = /`([^`]+)`/g
const HTML_TAG_RE = /<[^>]+>/g
const TABLE_SEP_RE = /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/gm
const HR_RE = /^\s*(?:[-*_]\s*){3,}$/gm
const HEADING_PREFIX_RE = /^\s{0,3}#{1,6}\s+/gm
const BLOCKQUOTE_PREFIX_RE = /^\s{0,3}>\s?/gm
const LIST_PREFIX_RE = /^\s*(?:[-*+]|\d+\.)\s+/gm
const EMPHASIS_RE = /(\*\*|__|\*|_|~~)/g
const MULTISPACE_RE = /[ \t]+/g
const SENTENCE_SPLIT_RE = /(?<=[.!?])\s+/

export function cleanTextForSpeechClient(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const stripped = normalized
    .replace(HTML_COMMENT_RE, ' ')
    .replace(FENCED_CODE_RE, '\n')
    .replace(IMAGE_RE, (_m, alt: string) => (alt.trim() ? ` ${alt.trim()}. ` : ' '))
    .replace(LINK_RE, '$1')
    .replace(INLINE_CODE_RE, '$1')
    .replace(HTML_TAG_RE, ' ')
    .replace(TABLE_SEP_RE, '')
    .replace(HR_RE, '')
    .replace(HEADING_PREFIX_RE, '')
    .replace(BLOCKQUOTE_PREFIX_RE, '')
    .replace(LIST_PREFIX_RE, '')
    .replace(/\|/g, ', ')
    .replace(EMPHASIS_RE, '')

  return stripped
    .split('\n')
    .map((line) => line.replace(MULTISPACE_RE, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim()
}

/**
 * Splits text into speakable chunks with a short first chunk so playback starts
 * within a few seconds instead of waiting for an entire textbook page.
 */
export function splitTextIntoSpeechChunks(
  raw: string,
  options: { firstChunkMaxChars?: number; chunkMaxChars?: number; maxTotalChars?: number } = {},
): string[] {
  const firstMax = options.firstChunkMaxChars ?? 160
  const maxChars = options.chunkMaxChars ?? 360
  const maxTotal = options.maxTotalChars ?? 12_000

  const cleaned = cleanTextForSpeechClient(raw).slice(0, maxTotal).trim()
  if (!cleaned) return []

  const sentences: string[] = []
  for (const paragraph of cleaned.split('\n')) {
    const trimmed = paragraph.trim()
    if (!trimmed) continue
    for (const sentence of trimmed.split(SENTENCE_SPLIT_RE)) {
      const s = sentence.trim()
      if (s) sentences.push(s)
    }
  }

  const chunks: string[] = []
  let current = ''

  const currentLimit = () => (chunks.length === 0 ? firstMax : maxChars)

  const flush = () => {
    if (current.trim()) {
      chunks.push(current.trim())
      current = ''
    }
  }

  for (const sentence of sentences) {
    const limit = currentLimit()
    if (sentence.length <= limit) {
      const candidate = current ? `${current} ${sentence}` : sentence
      if (candidate.length <= limit) {
        current = candidate
      } else {
        flush()
        current = sentence
      }
      continue
    }

    flush()
    const words = sentence.split(/\s+/)
    let part = ''
    for (const word of words) {
      if (!word) continue
      const wordLimit = currentLimit()
      if (word.length > wordLimit) {
        if (part) {
          chunks.push(part)
          part = ''
        }
        for (let i = 0; i < word.length; i += wordLimit) {
          chunks.push(word.slice(i, i + wordLimit))
        }
        continue
      }
      const candidate = part ? `${part} ${word}` : word
      if (candidate.length <= wordLimit) {
        part = candidate
      } else {
        chunks.push(part)
        part = word
      }
    }
    if (part) {
      chunks.push(part)
    }
  }

  flush()
  return chunks
}
