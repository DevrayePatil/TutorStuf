export interface DomWord {
  node: Text
  start: number
  end: number
  raw: string
  norm: string
}

export interface TimedWord {
  raw: string
  norm: string
  startRatio: number
  endRatio: number
}

export interface ChunkAlignment {
  timings: TimedWord[]
  mappedWords: Array<DomWord | null>
  firstMatched: DomWord | null
  lastMatched: DomWord | null
  nextCursor: number
}

interface HighlightLike {
  clear(): void
  add(range: Range): void
}

interface CssHighlightRegistryLike {
  set(name: string, highlight: HighlightLike): void
  delete(name: string): void
}

type HighlightConstructor = new (...ranges: Range[]) => HighlightLike

const HIGHLIGHT_WORD_KEY = 'tts-active-word'
const HIGHLIGHT_CHUNK_KEY = 'tts-active-chunk'
const NON_SPEAKABLE_TAGS = new Set(['PRE', 'BUTTON', 'SCRIPT', 'STYLE', 'SVG', 'SELECT'])

function getHighlightApi(): {
  registry: CssHighlightRegistryLike
  HighlightCtor: HighlightConstructor
} | null {
  if (typeof window === 'undefined' || typeof CSS === 'undefined') return null
  const cssWithHighlights = CSS as typeof CSS & { highlights?: CssHighlightRegistryLike }
  const highlightCtor = (globalThis as typeof globalThis & { Highlight?: HighlightConstructor })
    .Highlight
  if (!cssWithHighlights.highlights || !highlightCtor) return null
  return { registry: cssWithHighlights.highlights, HighlightCtor: highlightCtor }
}

function normalizeWord(token: string): string {
  return token.toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function wordWeight(token: string, norm: string): number {
  const base = Math.max(1.5, norm.length || 1)
  if (/[.!?]["')]*$/.test(token)) return base + 6
  if (/[,;:]["')]*$/.test(token)) return base + 3
  if (/[-—–]$/.test(token)) return base + 1.5
  return base
}

export function buildChunkWordTimings(chunkText: string): TimedWord[] {
  const matches = [...chunkText.matchAll(/\S+/g)]
  if (matches.length === 0) return []

  const rawWords = matches.map((m) => m[0])
  const norms = rawWords.map(normalizeWord)
  const weights = rawWords.map((w, i) => wordWeight(w, norms[i]))
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1

  let cumulative = 0
  return rawWords.map((raw, i) => {
    const startRatio = cumulative / totalWeight
    cumulative += weights[i]
    const endRatio = cumulative / totalWeight
    return {
      raw,
      norm: norms[i],
      startRatio,
      endRatio,
    }
  })
}

export function collectSpeakableWords(root: HTMLElement): DomWord[] {
  const words: DomWord[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      let el = node.parentElement
      while (el && el !== root) {
        if (NON_SPEAKABLE_TAGS.has(el.tagName)) {
          return NodeFilter.FILTER_REJECT
        }
        if (el.dataset.ttsIgnore === 'true') {
          return NodeFilter.FILTER_REJECT
        }
        el = el.parentElement
      }
      return NodeFilter.FILTER_ACCEPT
    },
  })

  let current = walker.nextNode()
  while (current !== null) {
    const textNode = current as Text
    const value = textNode.nodeValue ?? ''
    for (const match of value.matchAll(/\S+/g)) {
      const start = match.index ?? 0
      const raw = match[0]
      const end = start + raw.length
      const norm = normalizeWord(raw)
      if (!norm) continue
      words.push({ node: textNode, start, end, raw, norm })
    }
    current = walker.nextNode()
  }

  return words
}

export function alignChunkToDomWords(
  chunkText: string,
  domWords: DomWord[],
  startCursor: number,
): ChunkAlignment {
  const timings = buildChunkWordTimings(chunkText)
  const mappedWords: Array<DomWord | null> = []
  let cursor = startCursor
  let firstMatched: DomWord | null = null
  let lastMatched: DomWord | null = null

  for (const timed of timings) {
    if (!timed.norm) {
      mappedWords.push(null)
      continue
    }

    const searchLimit = Math.min(domWords.length, cursor + 16)
    let matchedIdx = -1

    for (let i = cursor; i < searchLimit; i += 1) {
      if (domWords[i].norm === timed.norm) {
        matchedIdx = i
        break
      }
    }

    // Fallback: partial prefix/contains match for hyphenated/joined words.
    if (matchedIdx === -1) {
      for (let i = cursor; i < Math.min(domWords.length, cursor + 8); i += 1) {
        const candidate = domWords[i].norm
        if (
          candidate.length >= 2 &&
          timed.norm.length >= 2 &&
          (candidate.includes(timed.norm) || timed.norm.includes(candidate))
        ) {
          matchedIdx = i
          break
        }
      }
    }

    if (matchedIdx !== -1) {
      const found = domWords[matchedIdx]
      mappedWords.push(found)
      if (!firstMatched) firstMatched = found
      lastMatched = found
      cursor = matchedIdx + 1
    } else {
      mappedWords.push(null)
    }
  }

  return {
    timings,
    mappedWords,
    firstMatched,
    lastMatched,
    nextCursor: cursor,
  }
}

export function findActiveWordIndex(timings: TimedWord[], progress: number): number {
  if (timings.length === 0) return -1
  const clamped = Math.min(1, Math.max(0, progress))
  for (let i = 0; i < timings.length; i += 1) {
    if (clamped <= timings[i].endRatio) {
      return i
    }
  }
  return timings.length - 1
}

function makeWordRange(word: DomWord): Range | null {
  try {
    const range = document.createRange()
    range.setStart(word.node, word.start)
    range.setEnd(word.node, word.end)
    return range
  } catch {
    return null
  }
}

function makeChunkRange(startWord: DomWord, endWord: DomWord): Range | null {
  try {
    const range = document.createRange()
    range.setStart(startWord.node, startWord.start)
    range.setEnd(endWord.node, endWord.end)
    return range
  } catch {
    return null
  }
}

function ensureRangeVisible(range: Range, scrollContainer: HTMLElement | null): void {
  const rect = range.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return

  if (scrollContainer && scrollContainer.scrollHeight > scrollContainer.clientHeight) {
    const containerRect = scrollContainer.getBoundingClientRect()
    const margin = 64
    if (rect.top < containerRect.top + margin) {
      scrollContainer.scrollBy({
        top: rect.top - containerRect.top - margin,
        behavior: 'smooth',
      })
    } else if (rect.bottom > containerRect.bottom - margin) {
      scrollContainer.scrollBy({
        top: rect.bottom - containerRect.bottom + margin,
        behavior: 'smooth',
      })
    }
    return
  }

  const margin = 96
  if (rect.top < margin || rect.bottom > window.innerHeight - margin) {
    window.scrollBy({
      top: rect.top - window.innerHeight * 0.35,
      behavior: 'smooth',
    })
  }
}

export function applySpeechHighlights(
  activeWord: DomWord | null,
  chunkStart: DomWord | null,
  chunkEnd: DomWord | null,
  scrollContainer: HTMLElement | null = null,
): void {
  const api = getHighlightApi()
  if (!api) return

  if (chunkStart && chunkEnd) {
    const chunkRange = makeChunkRange(chunkStart, chunkEnd)
    if (chunkRange) {
      api.registry.set(HIGHLIGHT_CHUNK_KEY, new api.HighlightCtor(chunkRange))
    }
  } else {
    api.registry.delete(HIGHLIGHT_CHUNK_KEY)
  }

  if (activeWord) {
    const wordRange = makeWordRange(activeWord)
    if (wordRange) {
      api.registry.set(HIGHLIGHT_WORD_KEY, new api.HighlightCtor(wordRange))
      ensureRangeVisible(wordRange, scrollContainer)
    }
  } else {
    api.registry.delete(HIGHLIGHT_WORD_KEY)
  }
}

export function clearSpeechHighlights(): void {
  const api = getHighlightApi()
  if (!api) return
  api.registry.delete(HIGHLIGHT_WORD_KEY)
  api.registry.delete(HIGHLIGHT_CHUNK_KEY)
}
