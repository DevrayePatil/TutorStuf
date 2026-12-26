export interface ChapterSectionItem {
  id: string
  title: string
  pageNumber: number
  pageIndex: number
  level: 1 | 2 | 3
}

const PAGE_MARKER_RE = /^<!--\s*page:\s*(\d+)\s*-->$/i
const MD_HEADING_RE = /^(#{1,4})\s+(.+?)\s*#*$/
const BOLD_HEADING_RE = /^\*\*([^*]{3,110})\*\*$/
const NUMBERED_SECTION_RE = /^(\d+(?:\.\d+)+)\s+([A-Z][A-Za-z0-9 ,:&'"()-]{2,80})$/
const HTML_TAG_RE = /<[^>]+>/g
const REPRINT_FOOTER_RE = /^reprint\s+\d{4}/i
const PURE_NUMBER_RE = /^\d+$/

function stripHeadingFormatting(raw: string): string {
  return raw
    .replace(HTML_TAG_RE, '')
    .replace(/(\*\*|__|_|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function isRunningHeaderOrNoise(line: string, title: string): boolean {
  if (!title || title.length < 3 || title.length > 100) return true
  if (REPRINT_FOOTER_RE.test(title) || PURE_NUMBER_RE.test(title)) return true
  if (/^_?<u>/i.test(line.trim())) return true
  if (title.includes('|') && title.length < 50) return true
  if (/[.!?]$/.test(title) && title.split(' ').length > 10) return true
  return false
}

/**
 * Extracts navigable section headings from chapter Markdown, tracking which
 * reader page index each section appears on.
 */
export function extractChapterSections(
  raw: string,
  fallbackStartPage: number,
): ChapterSectionItem[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  if (!normalized.trim()) return []

  const sections: ChapterSectionItem[] = []
  const seenKeys = new Set<string>()
  const pageBlocks: Array<{ pageNumber: number; body: string }> = []

  const matches = [...normalized.matchAll(/^<!--\s*page:\s*(\d+)\s*-->$/gim)]
  if (matches.length === 0) {
    pageBlocks.push({ pageNumber: fallbackStartPage, body: normalized })
  } else {
    const leading = normalized.slice(0, matches[0].index ?? 0).trim()
    if (leading) {
      pageBlocks.push({ pageNumber: fallbackStartPage, body: leading })
    }
    for (let i = 0; i < matches.length; i += 1) {
      const m = matches[i]
      const pageNumber = Number(m[1])
      const start = (m.index ?? 0) + m[0].length
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length
      const body = normalized.slice(start, end).trim()
      if (body) {
        pageBlocks.push({ pageNumber, body })
      }
    }
  }

  for (let pageIndex = 0; pageIndex < pageBlocks.length; pageIndex += 1) {
    const { pageNumber, body } = pageBlocks[pageIndex]
    const lines = body.split('\n')
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line || PAGE_MARKER_RE.test(line)) continue

      let title = ''
      let level: 1 | 2 | 3 = 2

      const headingMatch = line.match(MD_HEADING_RE)
      if (headingMatch) {
        title = stripHeadingFormatting(headingMatch[2])
        const hLen = headingMatch[1].length
        level = hLen <= 1 ? 1 : hLen === 2 ? 2 : 3
      } else {
        const boldMatch = line.match(BOLD_HEADING_RE)
        if (boldMatch) {
          title = stripHeadingFormatting(boldMatch[1])
          level = 2
        } else {
          const numberedMatch = line.match(NUMBERED_SECTION_RE)
          if (numberedMatch) {
            title = stripHeadingFormatting(`${numberedMatch[1]} ${numberedMatch[2]}`)
            level = 2
          }
        }
      }

      if (!title || isRunningHeaderOrNoise(line, title)) continue

      const dedupeKey = title.toLowerCase()
      if (seenKeys.has(dedupeKey)) continue
      seenKeys.add(dedupeKey)

      sections.push({
        id: `sec-${pageIndex}-${sections.length}`,
        title,
        pageNumber,
        pageIndex,
        level,
      })

      if (sections.length >= 24) {
        return sections
      }
    }
  }

  return sections
}
