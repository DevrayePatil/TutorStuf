import { Fragment } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '../ui'

export interface MarkdownViewProps {
  content: string
  onPageClick?: (pageNumber: number) => void
  compact?: boolean
}

type Block =
  | { type: 'page'; pageNumber: number }
  | { type: 'note'; label: string }
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'hr' }
  | { type: 'code'; language: string; code: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'table'; headers: string[]; alignments: Array<'left' | 'center' | 'right'>; rows: string[][] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[]; start: number }
  | { type: 'paragraph'; text: string }

const PAGE_MARKER_RE = /^<!--\s*page:\s*(\d+)\s*-->$/i
const HTML_COMMENT_RE = /^<!--\s*(.*?)\s*-->$/
const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/
const HR_RE = /^(-{3,}|\*{3,}|_{3,})$/
const FENCE_RE = /^(`{3,}|~{3,})\s*([a-zA-Z0-9_+-]*)\s*$/
const UL_ITEM_RE = /^\s*[-*+]\s+(.*)$/
const OL_ITEM_RE = /^\s*(\d+)[.)]\s+(.*)$/
const TABLE_SEP_RE = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/

const INLINE_TOKEN_SOURCE =
  '(`[^`\\n]+`|\\*\\*\\*[^*\\n]+\\*\\*\\*|\\*\\*[^*\\n]+\\*\\*|__[^_\\n]+__|\\*[^*\\n]+\\*|_[^_\\n]+_|<u>[\\s\\S]*?<\\/u>|<b>[\\s\\S]*?<\\/b>|<strong>[\\s\\S]*?<\\/strong>|<i>[\\s\\S]*?<\\/i>|<em>[\\s\\S]*?<\\/em>|<sub>[\\s\\S]*?<\\/sub>|<sup>[\\s\\S]*?<\\/sup>|\\[[^\\]]+\\]\\([^)\\s]+\\))'

function isSafeHref(url: string): boolean {
  const trimmed = url.trim().toLowerCase()
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:')
  )
}

function renderInline(text: string, keyPrefix: string, depth = 0): ReactNode[] {
  if (depth > 4) return [text]
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let tokenIndex = 0

  // Create a local RegExp per call so recursive calls never share lastIndex.
  const tokenRe = new RegExp(INLINE_TOKEN_SOURCE, 'gi')
  let match: RegExpExecArray | null = tokenRe.exec(text)

  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }

    const token = match[0]
    const lower = token.toLowerCase()
    const key = `${keyPrefix}-${tokenIndex++}`

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-surface-container px-1.5 py-0.5 font-metric text-[0.875em] text-primary"
        >
          {token.slice(1, -1)}
        </code>,
      )
    } else if (token.startsWith('***') && token.endsWith('***')) {
      nodes.push(
        <strong key={key} className="font-semibold text-on-surface">
          <em>{renderInline(token.slice(3, -3), key, depth + 1)}</em>
        </strong>,
      )
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      nodes.push(
        <strong key={key} className="font-semibold text-on-surface">
          {renderInline(token.slice(2, -2), key, depth + 1)}
        </strong>,
      )
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(token.slice(1, -1), key, depth + 1)}
        </em>,
      )
    } else if (lower.startsWith('<u>') && lower.endsWith('</u>')) {
      nodes.push(
        <u key={key} className="underline decoration-outline-variant underline-offset-2">
          {renderInline(token.slice(3, -4), key, depth + 1)}
        </u>,
      )
    } else if (
      (lower.startsWith('<b>') && lower.endsWith('</b>')) ||
      (lower.startsWith('<strong>') && lower.endsWith('</strong>'))
    ) {
      const inner = lower.startsWith('<b>') ? token.slice(3, -4) : token.slice(8, -9)
      nodes.push(
        <strong key={key} className="font-semibold text-on-surface">
          {renderInline(inner, key, depth + 1)}
        </strong>,
      )
    } else if (
      (lower.startsWith('<i>') && lower.endsWith('</i>')) ||
      (lower.startsWith('<em>') && lower.endsWith('</em>'))
    ) {
      const inner = lower.startsWith('<i>') ? token.slice(3, -4) : token.slice(4, -5)
      nodes.push(
        <em key={key} className="italic">
          {renderInline(inner, key, depth + 1)}
        </em>,
      )
    } else if (lower.startsWith('<sub>') && lower.endsWith('</sub>')) {
      nodes.push(<sub key={key}>{renderInline(token.slice(5, -6), key, depth + 1)}</sub>)
    } else if (lower.startsWith('<sup>') && lower.endsWith('</sup>')) {
      nodes.push(<sup key={key}>{renderInline(token.slice(5, -6), key, depth + 1)}</sup>)
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
      if (linkMatch && isSafeHref(linkMatch[2])) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
          >
            {renderInline(linkMatch[1], key, depth + 1)}
          </a>,
        )
      } else {
        nodes.push(token)
      }
    } else {
      nodes.push(token)
    }

    lastIndex = match.index + token.length
    match = tokenRe.exec(text)
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }

  return nodes
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((cell) => cell.trim())
}

function parseTableAlignments(separatorLine: string): Array<'left' | 'center' | 'right'> {
  return splitTableRow(separatorLine).map((cell) => {
    const startsColon = cell.startsWith(':')
    const endsColon = cell.endsWith(':')
    if (startsColon && endsColon) return 'center'
    if (endsColon) return 'right'
    return 'left'
  })
}

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    const pageMatch = trimmed.match(PAGE_MARKER_RE)
    if (pageMatch) {
      blocks.push({ type: 'page', pageNumber: Number(pageMatch[1]) })
      i += 1
      continue
    }

    const commentMatch = trimmed.match(HTML_COMMENT_RE)
    if (commentMatch) {
      const noteText = commentMatch[1].replace(/[-_]+/g, ' ').trim()
      if (noteText) {
        blocks.push({ type: 'note', label: noteText })
      }
      i += 1
      continue
    }

    const fenceMatch = trimmed.match(FENCE_RE)
    if (fenceMatch) {
      const fence = fenceMatch[1]
      const language = fenceMatch[2]
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith(fence)) {
        codeLines.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push({ type: 'code', language, code: codeLines.join('\n') })
      continue
    }

    const headingMatch = trimmed.match(HEADING_RE)
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6,
        text: headingMatch[2],
      })
      i += 1
      continue
    }

    if (HR_RE.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i += 1
      continue
    }

    // GFM table (header line + separator line)
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      TABLE_SEP_RE.test(lines[i + 1].trim())
    ) {
      const headers = splitTableRow(line)
      const alignments = parseTableAlignments(lines[i + 1])
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]))
        i += 1
      }
      blocks.push({ type: 'table', headers, alignments, rows })
      continue
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i += 1
      }
      blocks.push({ type: 'blockquote', lines: quoteLines })
      continue
    }

    if (UL_ITEM_RE.test(line)) {
      const items: string[] = []
      while (i < lines.length) {
        const itemMatch = lines[i].match(UL_ITEM_RE)
        if (!itemMatch) break
        items.push(itemMatch[1].trim())
        i += 1
      }
      blocks.push({ type: 'ul', items })
      continue
    }

    const olStartMatch = line.match(OL_ITEM_RE)
    if (olStartMatch) {
      const start = Number(olStartMatch[1])
      const items: string[] = []
      while (i < lines.length) {
        const itemMatch = lines[i].match(OL_ITEM_RE)
        if (!itemMatch) break
        items.push(itemMatch[2].trim())
        i += 1
      }
      blocks.push({ type: 'ol', items, start })
      continue
    }

    // Paragraph: collect contiguous plain lines until blank or next block starter
    const paragraphLines: string[] = []
    while (i < lines.length) {
      const current = lines[i]
      const currentTrimmed = current.trim()
      if (!currentTrimmed) break
      if (
        paragraphLines.length > 0 &&
        (PAGE_MARKER_RE.test(currentTrimmed) ||
          HTML_COMMENT_RE.test(currentTrimmed) ||
          HEADING_RE.test(currentTrimmed) ||
          FENCE_RE.test(currentTrimmed) ||
          HR_RE.test(currentTrimmed) ||
          currentTrimmed.startsWith('>') ||
          UL_ITEM_RE.test(current) ||
          OL_ITEM_RE.test(current))
      ) {
        break
      }
      paragraphLines.push(currentTrimmed)
      i += 1
    }
    blocks.push({ type: 'paragraph', text: paragraphLines.join(' ') })
  }

  return blocks
}

const HEADING_CLASSES: Record<1 | 2 | 3 | 4 | 5 | 6, string> = {
  1: 'mt-gutter-lg first:mt-0 border-b border-surface-container pb-gutter-xs font-headline text-headline-md text-on-surface',
  2: 'mt-gutter-lg first:mt-0 font-headline text-title-lg text-on-surface',
  3: 'mt-gutter-md first:mt-0 font-headline text-title-md text-primary',
  4: 'mt-gutter-md first:mt-0 font-body text-title-md font-semibold text-on-surface',
  5: 'mt-gutter-sm first:mt-0 font-body text-label-lg font-semibold text-on-surface-variant',
  6: 'mt-gutter-sm first:mt-0 font-body text-label-sm font-semibold uppercase tracking-wide text-on-surface-variant',
}

const ALIGN_CLASS: Record<'left' | 'center' | 'right', string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
}

export function MarkdownView({
  content,
  onPageClick,
  compact = false,
}: MarkdownViewProps) {
  const blocks = parseBlocks(content)
  const gapClass = compact ? 'gap-gutter-sm' : 'gap-gutter-md'
  const bodyTextClass = compact ? 'text-body-md leading-relaxed' : 'text-body-lg leading-7'

  return (
    <div className={`flex flex-col ${gapClass} font-body text-on-surface`}>
      {blocks.map((block, index) => {
        const key = `${block.type}-${index}`

        switch (block.type) {
          case 'page':
            return (
              <div
                key={key}
                data-tts-ignore="true"
                className="my-gutter-xs flex items-center gap-gutter-sm first:mt-0"
              >
                <span className="h-px flex-1 bg-surface-container-highest" />
                {onPageClick ? (
                  <button
                    type="button"
                    onClick={() => onPageClick(block.pageNumber)}
                    className="inline-flex cursor-pointer items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface-container-low px-gutter-md py-0.5 font-metric text-label-sm tabular-nums text-primary transition-colors duration-[120ms] hover:bg-surface-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Icon name="menu_book" className="text-[13px]" />
                    <span>Page {block.pageNumber}</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface-container-low px-gutter-md py-0.5 font-metric text-label-sm tabular-nums text-on-surface-variant">
                    Page {block.pageNumber}
                  </span>
                )}
                <span className="h-px flex-1 bg-surface-container-highest" />
              </div>
            )

          case 'note':
            return (
              <div
                key={key}
                data-tts-ignore="true"
                className="inline-flex w-fit items-center gap-gutter-xs rounded-md bg-secondary-container/40 px-gutter-sm py-gutter-xs font-body text-label-sm text-on-secondary-container"
              >
                <Icon name="info" className="text-[14px]" />
                <span>{block.label}</span>
              </div>
            )

          case 'heading': {
            const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
            return (
              <Tag key={key} className={HEADING_CLASSES[block.level]}>
                {renderInline(block.text, key)}
              </Tag>
            )
          }

          case 'hr':
            return <hr key={key} className="my-gutter-xs border-surface-container-highest" />

          case 'code':
            return (
              <div
                key={key}
                className="overflow-hidden rounded-lg border border-outline-variant bg-surface-container-low"
              >
                {block.language ? (
                  <div className="border-b border-surface-container px-gutter-md py-gutter-xs font-metric text-label-sm text-on-surface-variant">
                    {block.language}
                  </div>
                ) : null}
                <pre className="overflow-x-auto p-gutter-md font-metric text-body-md leading-relaxed text-on-surface">
                  <code>{block.code}</code>
                </pre>
              </div>
            )

          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="rounded-r-lg border-l-4 border-primary bg-surface-container-low px-gutter-md py-gutter-sm text-on-surface-variant"
              >
                {block.lines.map((line, lineIdx) => (
                  <Fragment key={`${key}-${lineIdx}`}>
                    {lineIdx > 0 ? <br /> : null}
                    {renderInline(line, `${key}-${lineIdx}`)}
                  </Fragment>
                ))}
              </blockquote>
            )

          case 'table':
            return (
              <div
                key={key}
                className="overflow-x-auto rounded-lg border border-outline-variant bg-surface-container-lowest"
              >
                <table className="w-full border-collapse text-left font-body text-body-md">
                  <thead className="bg-surface-container-low">
                    <tr>
                      {block.headers.map((header, colIdx) => (
                        <th
                          key={`${key}-h-${colIdx}`}
                          className={`border-b border-outline-variant px-gutter-md py-gutter-sm font-semibold text-on-surface ${
                            ALIGN_CLASS[block.alignments[colIdx] ?? 'left']
                          }`}
                        >
                          {renderInline(header, `${key}-h-${colIdx}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rowIdx) => (
                      <tr
                        key={`${key}-r-${rowIdx}`}
                        className="border-b border-surface-container last:border-b-0 odd:bg-surface-container-lowest even:bg-surface-container-low/40"
                      >
                        {block.headers.map((_, colIdx) => (
                          <td
                            key={`${key}-r-${rowIdx}-c-${colIdx}`}
                            className={`px-gutter-md py-gutter-sm text-on-surface ${
                              ALIGN_CLASS[block.alignments[colIdx] ?? 'left']
                            }`}
                          >
                            {renderInline(row[colIdx] ?? '', `${key}-r-${rowIdx}-c-${colIdx}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )

          case 'ul':
            return (
              <ul
                key={key}
                className={`list-disc space-y-1.5 pl-gutter-lg ${bodyTextClass} text-on-surface`}
              >
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-${itemIdx}`}>{renderInline(item, `${key}-${itemIdx}`)}</li>
                ))}
              </ul>
            )

          case 'ol':
            return (
              <ol
                key={key}
                start={block.start}
                className={`list-decimal space-y-1.5 pl-gutter-lg ${bodyTextClass} text-on-surface`}
              >
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-${itemIdx}`}>{renderInline(item, `${key}-${itemIdx}`)}</li>
                ))}
              </ol>
            )

          case 'paragraph':
            return (
              <p key={key} className={`text-pretty ${bodyTextClass} text-on-surface`}>
                {renderInline(block.text, key)}
              </p>
            )
        }
      })}
    </div>
  )
}
