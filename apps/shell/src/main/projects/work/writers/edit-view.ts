import type { PlaceArea } from '../../bundle/files/types'
import { FIXED } from '../../bundle/revise/steps'
import type { ViewLine } from '../../bundle/revise/types'
import { oneLine } from '../blocks'

/**
 * A document as the AI that changes it reads it: numbered lines under headings for slides,
 * sheets and tables, a part at a time, or only the lines around some words.
 */

/** Characters of one answer; a longer line is given whole (tunable) */
const PART_CHARS = 24_000
/** Lines shown before and after one that was looked for */
const AROUND = 2
/** Lines a search names by their numbers */
const HITS_NAMED = 50

const AREAS: Partial<Record<PlaceArea, string>> = {
  header: 'Header',
  footer: 'Footer',
  footnote: 'Footnotes',
  endnote: 'Endnotes',
  textbox: 'Text box',
  comment: 'Memos',
  notes: 'Speaker notes',
  master: 'Design behind the slides',
  chart: 'Chart',
  'sheet-header': 'Header and footer',
}
const BODY = 'Text'

function headingOf({ where: { area, slide, sheet }, table }: ViewLine): string {
  const parts = [
    slide !== undefined && `Slide ${slide}`,
    sheet !== undefined && `Sheet "${oneLine(sheet)}"`,
    AREAS[area],
    table && `Table ${table.n}`,
  ]
  return parts.filter(Boolean).join(', ') || BODY
}

/** `note`: what became of the line in this work */
function lineText({ at, where, table, text, fixed, formula }: ViewLine, note?: string): string {
  const spot = table ? `r${table.row}c${table.column}: ` : where.cell ? `${where.cell}: ` : ''
  const isMemo = where.area === 'comment'
  const marks = [
    formula && `formula: ${formula}`,
    fixed && `fixed: ${isMemo ? 'a memo' : (FIXED[fixed] ?? 'only shown')}`,
    note,
  ].filter(Boolean)
  // no text of the document can stand where a number of the app does
  const shown = text.replace(/\r\n?|\n/g, '\n  | ')
  return `${at}| ${spot}${shown}${marks.map((mark) => ` [${mark}]`).join('')}`
}

export interface ReadPart {
  /** Counted from 1 */
  from?: number | undefined
  to?: number | undefined
  /** Words of the document; only the lines around them are given */
  find?: string | undefined
}

const plain = (text: string): string => oneLine(text.normalize('NFC')).toLowerCase()

/** The lines that hold the words as they stand, or else all of them in any order */
function linesWith(lines: readonly ViewLine[], find: string): ViewLine[] {
  const wanted = plain(find)
  const words = wanted.split(' ')
  const texts = lines.map(({ text, formula }) => plain(`${text} ${formula ?? ''}`))
  const together = lines.filter((_line, n) => texts[n]!.includes(wanted))
  if (together.length > 0) return together
  return lines.filter((_line, n) => words.every((word) => texts[n]!.includes(word)))
}

/** As many of the lines as fit into one answer; `next`: the first one that did not */
function partOf(
  lines: readonly ViewLine[],
  notes: ReadonlyMap<number, string>,
): { text: string; next: number | null } {
  const out: string[] = []
  let heading = BODY
  let last = 0
  let size = 0
  for (const line of lines) {
    const own = headingOf(line)
    const text = [
      ...(last > 0 && line.at > last + 1 ? ['...'] : []),
      ...(own === heading ? [] : [`## ${own}`]),
      lineText(line, notes.get(line.at)),
    ].join('\n')
    if (out.length > 0 && size + text.length > PART_CHARS) {
      return { text: out.join('\n'), next: line.at }
    }
    out.push(text)
    size += text.length + 1
    heading = own
    last = line.at
  }
  return { text: out.join('\n'), next: null }
}

/** The answer to a call that reads; `problem` when it names nothing to read */
export function readLines(
  all: readonly ViewLine[],
  { from = 1, to = all.length, find }: ReadPart,
  notes: ReadonlyMap<number, string>,
): { text: string } | { problem: string } {
  if (all.length === 0) return { text: 'The document holds no text the app can change.' }
  const lines = all.slice(Math.max(from, 1) - 1, Math.max(to, 0))
  if (lines.length === 0) {
    return { problem: `There are no such lines: they are numbered from 1 to ${all.length}.` }
  }
  if (!find || !plain(find)) {
    const { text, next } = partOf(lines, notes)
    const last = next === null ? lines.at(-1)!.at : next - 1
    const isEnd = next === null && last === all.length
    const rest = isEnd ? 'This is the end.' : `Go on with {"from": ${last + 1}}.`
    return { text: `${text}\n(Lines ${lines[0]!.at}-${last} of ${all.length}. ${rest})` }
  }
  const hits = linesWith(lines, find)
  if (hits.length === 0) {
    return {
      text: `No line holds "${oneLine(find)}". Try one shorter word, or read the document.`,
    }
  }
  const near = new Set(
    hits.flatMap(({ at }) => Array.from({ length: 2 * AROUND + 1 }, (_, n) => at - AROUND + n)),
  )
  const { text, next } = partOf(
    lines.filter(({ at }) => near.has(at)),
    notes,
  )
  const rest =
    next === null ? '' : ` Go on with ${JSON.stringify({ find: oneLine(find), from: next })}.`
  const named = hits.slice(0, HITS_NAMED).map(({ at }) => at)
  const more = hits.length > named.length ? ` and ${hits.length - named.length} more` : ''
  return { text: `${text}\n(Lines that hold it: ${named.join(', ')}${more}.${rest})` }
}
