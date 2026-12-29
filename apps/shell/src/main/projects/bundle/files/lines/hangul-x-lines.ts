/** Paragraphs and table rows of a Hangul document in the zipped form (.hwpx) */
import { contentsOf, HANGUL_X } from '../hangul-x'
import type { Parts } from '../parts'
import type { PlaceArea } from '../types'
import {
  around,
  attr,
  childOf,
  closeTag,
  escaped,
  inside,
  isInside,
  numberAttr,
  openTag,
  openTagWith,
  prefixOf,
  rawOf,
  tagInPlace,
  type Elem,
} from './xml-outline'
import type { Grid, LineRules, PartPlan } from './xml-rules'

/** What is written beside the body, with the area its text is in; null: a memo, never changed */
const STORIES: Readonly<Record<string, PlaceArea | null>> = {
  header: 'header',
  footer: 'footer',
  footNote: 'footnote',
  endNote: 'endnote',
  hiddenComment: null,
  fieldBegin: null,
}
const STORY_NAMES = new Set(Object.keys(STORIES))

/** Everything a paragraph or row can have in it and still be nothing but text */
const PLAIN = new Set([
  'p',
  'run',
  't',
  'linesegarray',
  'lineseg',
  'tab',
  'lineBreak',
  'nbSpace',
  'fwSpace',
  'hyphen',
  'markpenBegin',
  'markpenEnd',
  'tc',
  'subList',
  'cellAddr',
  'cellSpan',
  'cellSz',
  'cellMargin',
])

/** The numbers Hangul gives a paragraph that nothing refers to */
const NO_ID = '2147483648'
const NEW_PARAGRAPH = { id: NO_ID, pageBreak: '0', columnBreak: '0', merged: '0', paraTcId: null }

const OWN = new Set(['p', 'ctrl'])

/** The run whose look the text of a paragraph has: the first one with text that is no field */
function textRun(xml: string, paragraph: Elem): Elem | undefined {
  let fields = 0
  const runs: { run: Elem; isField: boolean }[] = []
  for (const element of inside(paragraph, OWN)) {
    if (element.name === 'ctrl') {
      if (childOf(element, 'fieldBegin')) fields++
      if (childOf(element, 'fieldEnd')) fields--
    }
    const hasText =
      element.name === 't' && /[^\s<>]/.test(xml.slice(element.opened, element.closes))
    if (hasText && element.parent?.name === 'run') {
      runs.push({ run: element.parent, isField: fields > 0 })
    }
  }
  const found = runs.find(({ isField }) => !isField) ?? runs[0]
  return found?.run ?? childOf(paragraph, 'run')
}

function runLike(xml: string, run: Elem | undefined, prefix: string, text: string): string {
  const pieces = text
    .split(/([\t\n])/)
    .map((piece) => {
      if (piece === '\t') return `<${prefix}tab/>`
      return piece === '\n' ? `<${prefix}lineBreak/>` : escaped(piece)
    })
    .join('')
  const inner = text && `<${prefix}t>${pieces}</${prefix}t>`
  const tag = run ? openTagWith(xml, run, { charTcId: null }) : `<${prefix}run charPrIDRef="0">`
  return `${tag}${inner}</${prefix}run>`
}

/** Hangul works out the lines of a paragraph that has none stored */
function paragraphLike(xml: string, like: Elem, text: string): string {
  const prefix = prefixOf(xml, like)
  const id = attr(xml, like, 'id') === '0' ? '0' : NO_ID
  const tag = openTagWith(xml, like, { ...NEW_PARAGRAPH, id })
  return `${tag}${runLike(xml, textRun(xml, like), prefix, text)}${closeTag(xml, like)}`
}

function isPlain(xml: string, element: Elem): boolean {
  const breaks = (paragraph: Elem) =>
    ['pageBreak', 'columnBreak'].some((name) => numberAttr(xml, paragraph, name, 0) !== 0)
  if (element.name === 'p' && breaks(element)) return false
  for (const child of inside(element)) {
    if (!PLAIN.has(child.name) || (child.name === 'p' && breaks(child))) return false
  }
  return true
}

interface Area {
  cell: Elem
  row: number
  column: number
  rows: number
}

const areaOf = (xml: string, cell: Elem): Area => ({
  cell,
  row: numberAttr(xml, childOf(cell, 'cellAddr'), 'rowAddr', 0),
  column: numberAttr(xml, childOf(cell, 'cellAddr'), 'colAddr', 0),
  rows: numberAttr(xml, childOf(cell, 'cellSpan'), 'rowSpan', 1),
})

const cellsOf = (row: Elem) => row.children.filter(({ name }) => name === 'tc')

function gridOf(xml: string, table: Elem): Grid {
  const rows = table.children.filter(({ name }) => name === 'tr')
  const seen: Area[][] = rows.map(() => [])
  rows.forEach((row, n) => {
    for (const cell of cellsOf(row)) {
      const area = areaOf(xml, cell)
      for (let at = n; at < Math.min(rows.length, n + area.rows); at++) seen[at]!.push(area)
    }
  })
  return {
    table,
    rows: rows.map((row, n) => ({
      row,
      cells: seen[n]!.sort((a, b) => a.column - b.column).map(({ cell }, at) => ({
        cell,
        column: at + 1,
        isCovered: !isInside(cell, row),
      })),
    })),
  }
}

/** How high a row is: as high as the highest cell that is in it alone */
function heightOf(xml: string, row: Elem): number {
  const own = cellsOf(row).filter((cell) => areaOf(xml, cell).rows === 1)
  return Math.max(0, ...own.map((cell) => numberAttr(xml, childOf(cell, 'cellSz'), 'height', 0)))
}

function settleTable({ xml, part, edits }: PartPlan, { grid, rows }: PartPlan['tables'][number]) {
  const { table } = grid
  const set = (element: Elem | undefined, values: Readonly<Record<string, number>>) => {
    if (!element || Object.keys(values).every((name) => attr(xml, element, name) === undefined)) {
      return
    }
    const now = Object.entries(values).map(([name, value]) => [name, String(value)])
    const tag = tagInPlace(xml, element, Object.fromEntries(now))
    edits.splice({ part, start: element.start, end: element.opened }, tag)
  }

  const places = new Map(rows.flatMap((one, at) => ('row' in one ? [[one.row, at] as const] : [])))
  grid.rows.forEach(({ row }, was) => {
    const now = places.get(row)
    if (now === undefined || now === was) return
    for (const cell of cellsOf(row)) set(childOf(cell, 'cellAddr'), { rowAddr: now })
  })
  if (rows.length !== grid.rows.length) set(table, { rowCnt: rows.length })

  const total = (all: readonly Elem[]) => all.reduce((sum, row) => sum + heightOf(xml, row), 0)
  const grown =
    total(rows.map((one) => ('row' in one ? one.row : one.like))) -
    total(grid.rows.map(({ row }) => row))
  const size = childOf(table, 'sz')
  if (grown !== 0) set(size, { height: numberAttr(xml, size, 'height', 0) + grown })

  /** where the last row made like (or being) one of the first `count` rows is */
  const endOf = (count: number) => {
    const first = new Set(grid.rows.slice(0, count).map(({ row }) => row))
    return rows.filter((one) => first.has('row' in one ? one.row : one.like)).length
  }
  const zones = childOf(table, 'cellzoneList')
  for (const zone of zones?.children ?? []) {
    const from = endOf(numberAttr(xml, zone, 'startRowAddr', 0))
    const to = endOf(numberAttr(xml, zone, 'endRowAddr', 0) + 1) - 1
    if (to < from) edits.splice({ part, start: zone.start, end: zone.end }, '')
    else set(zone, { startRowAddr: from, endRowAddr: to })
  }

  // the lines stored for the paragraphs around the table have its old height
  let holder = around(table, new Set(['p']))
  while (holder) {
    const lines = childOf(holder, 'linesegarray')
    if (lines) edits.drop({ part, start: lines.start, end: lines.end })
    holder = around(holder, new Set(['p']))
  }
}

export const HANGUL_X_LINES: LineRules<Parts> = {
  format: HANGUL_X,
  stories: (file) =>
    contentsOf(file)
      .filter(({ root }) => root === 'sec')
      .map(({ name }) => ({ part: name, where: { area: 'body' } })),
  style: 'local',
  paragraph: 'p',
  table: 'tbl',
  row: 'tr',
  cell: 'tc',
  boxes: new Set(['drawText', 'caption', ...STORY_NAMES]),
  apart: new Set(['tbl', 'drawText', 'caption', ...STORY_NAMES]),
  ways: new Set(['case', 'default']),
  objects: new Set([
    'ctrl',
    'pic',
    'rect',
    'ellipse',
    'arc',
    'polygon',
    'curve',
    'line',
    'connectLine',
    'container',
    'ole',
    'chart',
    'video',
    'textart',
    'equation',
    'compose',
    'dutmal',
    'btn',
    'checkBtn',
    'radioBtn',
    'comboBox',
    'listBox',
    'edit',
    'scrollBar',
  ]),
  others: [
    'subList',
    'switch',
    'fieldEnd',
    'linesegarray',
    'cellAddr',
    'cellSpan',
    'cellSz',
    'cellzoneList',
    'cellzone',
    'sz',
  ],

  placeOf(element, story) {
    const holder = around(element, STORY_NAMES)
    if (!holder) return { area: element.name === 'tc' ? 'table' : story.area }
    const area = STORIES[holder.name]
    return area ? { area } : null
  },
  gridOf,
  isMerged(xml, { rows }, row) {
    const { cells, row: line } = rows[row]!
    // a table that counts its rows in another way is left as it is
    if (cellsOf(line).some((cell) => areaOf(xml, cell).row !== row)) return true
    return cells.some(({ cell }) => areaOf(xml, cell).rows > 1)
  },
  fieldMarks(xml, elements) {
    const endOf = (element: Elem) => attr(xml, element, 'beginIDRef') ?? ''
    // a field left without its end holds nothing
    const ended = new Set(elements.filter(({ name }) => name === 'fieldEnd').map(endOf))
    return (element) => {
      if (element.name === 'fieldEnd') return { ends: endOf(element) }
      const id = element.name === 'fieldBegin' ? (attr(xml, element, 'id') ?? '') : null
      return id !== null && ended.has(id) ? { begins: id } : null
    }
  },

  isPlain,
  paragraphsLike: (xml, like, texts) => ({
    xml: texts.map((text) => paragraphLike(xml, like, text)).join(''),
    drops: [],
  }),
  filled(xml, paragraph, text) {
    const runs = paragraph.children.filter(({ name }) => name === 'run')
    if (!runs.every((run) => isPlain(xml, run))) return null
    const run = runLike(xml, runs[0], prefixOf(xml, paragraph), text)
    return `${openTag(xml, paragraph)}${run}${closeTag(xml, paragraph)}`
  },
  rowLike(xml, like, cells, at) {
    const made = cellsOf(like).map((cell, n) => {
      const inner = cell.children.map((child) => {
        if (child.name === 'cellAddr') {
          return (
            tagInPlace(xml, child, { rowAddr: String(at) }) + xml.slice(child.opened, child.end)
          )
        }
        if (child.name !== 'subList') return rawOf(xml, child)
        const first = childOf(child, 'p')
        const paragraph = first ? paragraphLike(xml, first, cells[n] ?? '') : ''
        return `${openTag(xml, child)}${paragraph}${closeTag(xml, child)}`
      })
      // the name of a cell is that of a field, and a header row is repeated on every page
      const tag = openTagWith(xml, cell, { name: '', header: '0' })
      return `${tag}${inner.join('')}${closeTag(xml, cell)}`
    })
    return `${openTag(xml, like)}${made.join('')}${closeTag(xml, like)}`
  },
  settle: (plan) => plan.tables.forEach((table) => settleTable(plan, table)),
}
