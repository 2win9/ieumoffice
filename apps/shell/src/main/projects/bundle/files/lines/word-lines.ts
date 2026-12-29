/** Paragraphs and table rows of a Word document (.docx) */
import type { OfficeFile } from '../ooxml'
import { storiesOf, WORD } from '../word'
import {
  around,
  attr,
  childOf,
  closeTag,
  escaped,
  firstInside,
  inside,
  numberAttr,
  openTag,
  openTagWith,
  prefixOf,
  rawOf,
  rawWithout,
  type Elem,
} from './xml-outline'
import type { Grid, LineRules } from './xml-rules'

/** What a control says of itself when its content is not made of lines: a choice, a date, data */
const FIXED_CONTROLS = new Set([
  'w:text',
  'w:date',
  'w:comboBox',
  'w:dropDownList',
  'w:picture',
  'w:dataBinding',
  'w15:dataBinding',
  'w:showingPlcHdr',
])

/** Everything a paragraph or row can have in it and still be nothing but text */
const PLAIN = new Set([
  'w:p',
  'w:r',
  'w:t',
  'w:tab',
  'w:ptab',
  'w:br',
  'w:cr',
  'w:sym',
  'w:noBreakHyphen',
  'w:softHyphen',
  'w:lastRenderedPageBreak',
  'w:proofErr',
  'w:hyperlink',
  'w:tc',
])
/** How something looks; what is in these is no content */
const LOOKS = new Set(['w:pPr', 'w:rPr', 'w:trPr', 'w:tcPr', 'w:tblPrEx'])

const CHANGES = ['w:rPrChange', 'w:pPrChange', 'w:trPrChange', 'w:tcPrChange', 'w:tblPrExChange']
const NOT_IN_COPIES = new Set([
  ...CHANGES,
  'w:ins',
  'w:del',
  'w:moveFrom',
  'w:moveTo',
  'w:cellIns',
  'w:cellDel',
  'w:cellMerge',
  'w:sectPr',
  'w:pageBreakBefore',
  // which part of the table style applies: Word works it out
  'w:cnfStyle',
  'w:tblHeader',
  'w:vMerge',
])
/** What makes a run look like a link */
const LINK_LOOK = new Set(['w:rStyle', 'w:color', 'w:u'])
/** Where the search for the runs of a paragraph ends */
const OWN = new Set(['w:pPr', 'w:rPr', 'w:p', 'mc:AlternateContent'])

const isOn = (xml: string, element: Elem) =>
  !/^(?:0|false|off)$/i.test(attr(xml, element, 'val') ?? '1')

const copyOf = (xml: string, properties: Elem) =>
  rawWithout(xml, properties, ({ name }) => NOT_IN_COPIES.has(name))

/** The look of the first text of a paragraph as `w:rPr`, '' for that of its style */
function textLook(xml: string, paragraph: Elem): string {
  let fields = 0
  const runs: { run: Elem; isLink: boolean }[] = []
  for (const element of inside(paragraph, OWN)) {
    if (element.name === 'w:fldChar') {
      const type = attr(xml, element, 'fldCharType')
      if (type === 'begin') fields++
      if (type === 'end') fields--
    }
    if (element.name !== 'w:r') continue
    const hasText = element.children.some(
      ({ name, opened, closes }) => name === 'w:t' && /\S/.test(xml.slice(opened, closes)),
    )
    const isLink = fields > 0 || element.parent?.name === 'w:hyperlink'
    if (hasText) runs.push({ run: element, isLink })
  }
  const first = runs.find(({ isLink }) => !isLink) ?? runs[0]
  if (first) {
    const look = childOf(first.run, 'w:rPr')
    if (!look) return ''
    if (!first.isLink) return copyOf(xml, look)
    return rawWithout(xml, look, ({ name }) => NOT_IN_COPIES.has(name) || LINK_LOOK.has(name))
  }
  // no text yet: what the empty run says, or the mark at the end, holds for what is typed
  const empty = childOf(paragraph, 'w:r')
  const look = childOf(empty, 'w:rPr') ?? childOf(childOf(paragraph, 'w:pPr'), 'w:rPr')
  return look ? copyOf(xml, look) : ''
}

/** A run with this text; tabs and line breaks are elements */
function runOf(w: string, look: string, text: string): string {
  const pieces = text.split(/([\t\n])/).map((piece) => {
    if (piece === '\t') return `<${w}tab/>`
    if (piece === '\n') return `<${w}br/>`
    return piece && `<${w}t xml:space="preserve">${escaped(piece)}</${w}t>`
  })
  return `<${w}r>${look}${pieces.join('')}</${w}r>`
}

function paragraphLike(xml: string, like: Elem | undefined, w: string, text: string, sect = '') {
  if (!like) return `<${w}p>${text && runOf(w, '', text)}</${w}p>`
  const look = textLook(xml, like)
  const properties = childOf(like, 'w:pPr')
  // without text the mark at the end keeps the look for what is typed there later
  const mark = text || !look ? '' : look
  const drops = (child: Elem) =>
    NOT_IN_COPIES.has(child.name) ||
    (mark !== '' && child.name === 'w:rPr') ||
    // one large letter beside the lines, not a frame of lines
    (child.name === 'w:framePr' && attr(xml, child, 'dropCap') !== undefined)
  let looks = properties ? rawWithout(xml, properties, drops) : ''
  if (mark || sect) {
    const end = /<\/[^<>]*>$/.exec(looks)?.[0]
    const begun = end ? looks.slice(0, -end.length) : `<${w}pPr>`
    looks = `${begun}${mark}${sect}</${w}pPr>`
  }
  const tag = openTag(xml, like, (name, was) => (name.startsWith('xmlns') ? was : null))
  return `${tag}${looks}${text && runOf(w, look, text)}${closeTag(xml, like)}`
}

/** Only the mark of where the document was left last begins and ends in it */
function hasOwnBookmarks(xml: string, element: Elem, marks: readonly Elem[]): boolean {
  const ids = (name: string) =>
    marks.filter((mark) => mark.name === name).map((mark) => attr(xml, mark, 'id'))
  const begun = marks.filter(({ name }) => name === 'w:bookmarkStart')
  return (
    begun.every((mark) => attr(xml, mark, 'name') === '_GoBack') &&
    ids('w:bookmarkStart').sort().join() === ids('w:bookmarkEnd').sort().join()
  )
}

function isPlain(xml: string, element: Elem): boolean {
  const marks: Elem[] = []
  for (const child of inside(element, LOOKS)) {
    const { name } = child
    if (name === 'w:pPr') {
      const page = childOf(child, 'w:pageBreakBefore')
      if (childOf(child, 'w:sectPr') || (page && isOn(xml, page))) return false
    } else if (name === 'w:br') {
      if (/^(?:page|column)$/.test(attr(xml, child, 'type') ?? '')) return false
    } else if (name === 'w:bookmarkStart' || name === 'w:bookmarkEnd') marks.push(child)
    else if (!PLAIN.has(name) && !LOOKS.has(name)) return false
  }
  return hasOwnBookmarks(xml, element, marks)
}

const continues = (xml: string, cell: Elem) => {
  const merge = childOf(cell, 'w:vMerge')
  return merge !== undefined && attr(xml, merge, 'val') !== 'restart'
}

/** Children of an element, also those inside of controls */
function own(element: Elem, name: string): Elem[] {
  return element.children.flatMap((child) => {
    if (child.name === name) return [child]
    return /^w:(?:sdt|sdtContent|customXml)$/.test(child.name) ? own(child, name) : []
  })
}

function gridOf(xml: string, table: Elem): Grid {
  const rows = own(table, 'w:tr').map((row) => ({
    row,
    cells: own(row, 'w:tc').map((cell, n) => ({
      cell,
      column: n + 1,
      isCovered: continues(xml, cell),
    })),
  }))
  return { table, rows }
}

/** The cells of a row by the column of the grid they begin at */
function byColumn(xml: string, { rows }: Grid, at: number): Map<number, Elem> {
  const out = new Map<number, Elem>()
  const line = rows[at]
  if (!line) return out
  let column = numberAttr(xml, childOf(line.row, 'w:gridBefore'), 'val', 0)
  for (const { cell } of line.cells) {
    out.set(column, cell)
    column += numberAttr(xml, childOf(cell, 'w:gridSpan'), 'val', 1)
  }
  return out
}

export const WORD_LINES: LineRules<OfficeFile> = {
  format: WORD,
  stories: (file) =>
    storiesOf(file)
      .filter(([, area]) => area !== 'comment' && area !== 'other')
      .map(([part, area]) => ({ part, where: { area } })),
  paragraph: 'w:p',
  table: 'w:tbl',
  row: 'w:tr',
  cell: 'w:tc',
  boxes: new Set(['w:txbxContent']),
  apart: new Set(['w:txbxContent', 'w:footnote', 'w:endnote']),
  ways: new Set(['mc:Choice', 'mc:Fallback']),
  objects: new Set([
    'w:drawing',
    'w:pict',
    'w:object',
    'm:oMath',
    'w:fldChar',
    'w:fldSimple',
    'w:sdt',
    'w:footnoteReference',
    'w:endnoteReference',
  ]),
  others: [
    'mc:AlternateContent',
    'w:sdtContent',
    'w:customXml',
    'w:vMerge',
    'w:gridSpan',
    'w:gridBefore',
    ...FIXED_CONTROLS,
  ],

  placeOf: (element, story) =>
    story.area === 'body' && element.name === 'w:tc' ? { area: 'table' } : story,
  gridOf,
  isMerged(xml, grid, row) {
    const cells = byColumn(xml, grid, row)
    if ([...cells.values()].some((cell) => continues(xml, cell))) return true
    const below = byColumn(xml, grid, row + 1)
    return [...cells].some(([column, cell]) => {
      const under = below.get(column)
      return childOf(cell, 'w:vMerge') && under && continues(xml, under)
    })
  },
  fieldMarks: (xml) => (element) => {
    if (element.name !== 'w:fldChar') return null
    const type = attr(xml, element, 'fldCharType')
    if (type === 'begin') return { begins: '' }
    return type === 'end' ? { ends: '' } : null
  },
  isShut(element) {
    let control = around(element, new Set(['w:sdt']))
    while (control) {
      if (control.children.some(({ name }) => FIXED_CONTROLS.has(name))) return true
      control = around(control, new Set(['w:sdt']))
    }
    return false
  },

  isPlain,
  paragraphsLike(xml, like, texts) {
    const w = prefixOf(xml, like)
    // a section ends with its last paragraph, so the last of the new ones takes that on
    const section = childOf(childOf(like, 'w:pPr'), 'w:sectPr')
    const made = texts.map((text, n) =>
      paragraphLike(
        xml,
        like,
        w,
        text,
        section && n === texts.length - 1 ? rawOf(xml, section) : '',
      ),
    )
    return { xml: made.join(''), drops: section ? [section] : [] }
  },
  filled(xml, paragraph, text) {
    const w = prefixOf(xml, paragraph)
    const runs = paragraph.children.filter(({ name }) => name === 'w:r')
    if (!runs.every((run) => isPlain(xml, run))) return null
    const properties = childOf(paragraph, 'w:pPr')
    const others = paragraph.children.filter((one) => one !== properties && !runs.includes(one))
    return [
      openTag(xml, paragraph),
      properties ? rawOf(xml, properties) : '',
      text && runOf(w, textLook(xml, paragraph), text),
      ...others.map((one) => rawOf(xml, one)),
      closeTag(xml, paragraph),
    ].join('')
  },
  rowLike(xml, like, cells) {
    const w = prefixOf(xml, like)
    const looks = like.children
      .filter(({ name }) => name === 'w:tblPrEx' || name === 'w:trPr')
      .map((one) => copyOf(xml, one))
    const made = like.children
      .filter(({ name }) => name === 'w:tc')
      .map((cell, n) => {
        const properties = childOf(cell, 'w:tcPr')
        const look = properties ? copyOf(xml, properties) : ''
        const first = firstInside(cell, 'w:p', 'w:tbl')
        return `${openTagWith(xml, cell, { id: null })}${look}${paragraphLike(xml, first, w, cells[n] ?? '')}${closeTag(xml, cell)}`
      })
    const tag = openTag(xml, like, (name, was) => (name.startsWith('xmlns') ? was : null))
    return `${tag}${looks.join('')}${made.join('')}${closeTag(xml, like)}`
  },
}
