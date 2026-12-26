// @vitest-environment jsdom
/**
 * Cells copied from a table and pasted (studio-plugin/table-paste.mjs), from the copy event to the
 * choice in the 셀 붙이기 dialog, on the real engine: held against what Hancom Hangul 2024 leaves of
 * the same tables, and what the cells held against what was copied.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import init, { HwpDocument } from '@rhwp/core'
import {
  hancomCopyCells,
  hancomPasteCells,
  useStudioClipboard,
} from '../studio-plugin/hancom-keys.mjs'
import { ModalDialog } from './dialog-shell'
import HANGUL from './fixtures/hangul-table-paste.json'
import { type TableEditor, bridgeOf, tableEditor } from './table-editor'
import { address, linesOf, place, shown } from './table-fixture'

const require = createRequire(import.meta.url)

/** The studio's marks on what it copies (input-handler-keyboard.ts): the last one is current. */
let copies = 0
const mark = () => `<!--rhwp-studio-clipboard:copy-${copies}-->`

beforeAll(async () => {
  const wasm = join(dirname(require.resolve('@rhwp/core')), 'rhwp_bg.wasm')
  await init({ module_or_path: readFileSync(wasm) })
  // jsdom lays nothing out
  Element.prototype.checkVisibility = () => true
  useStudioClipboard({
    mark(_ih: unknown, html: string) {
      copies += 1
      return `${mark()}\n${html}`
    },
    isCurrent: (_ih: unknown, html: string) => html.includes(mark()),
    modelOf(html: string) {
      const at = html.indexOf('[data-hwpjson]')
      return at < 0 ? null : html.slice(html.indexOf('{', at), html.indexOf('-->', at))
    },
    unknownIn: () => [],
  })
})

afterEach(() => document.body.replaceChildren())

const fixture = (name: string) =>
  new HwpDocument(readFileSync(join(import.meta.dirname, 'fixtures', name)))

/** The tables of the first section's body, in order. */
function tablesOf(doc: HwpDocument) {
  const wasm = bridgeOf(doc)
  const found: { ppi: number; ci: number }[] = []
  for (let ppi = 0; ppi < wasm.getParagraphCount(0); ppi += 1) {
    for (let ci = 0; ci < 4; ci += 1) {
      try {
        wasm.getTableDimensions(0, ppi, ci)
        found.push({ ppi, ci })
      } catch {
        // no table there
      }
    }
  }
  return found
}

type Clipboard = Record<string, string>

function copy(editor: TableEditor, block: string): Clipboard {
  const [from, to = from] = block.split(':')
  editor.select(place(from), place(to))
  const data: Clipboard = {}
  const setData = (type: string, value: string) => (data[type] = value)
  if (hancomCopyCells(editor.ih, { preventDefault() {}, clipboardData: { setData } })) return data
  // a table inside a cell or a text box: the studio's own copy (input-handler-keyboard.ts onCopy)
  const { startRow, startCol, endRow, endCol } = editor.ih.cursor.getSelectedCellRange()!
  const { parentParaIndex, cellPath } = editor.pos
  const range = [startRow, startCol, endRow, endCol]
  editor.wasm.copyTableCellRangeByPath(0, parentParaIndex, cellPath, ...range)
  copies += 1
  return { 'text/html': `${mark()}\n${editor.wasm.getClipboardHtml()}` }
}

/** The same cells as another window of the editor has them: the engine there does not hold them. */
const fromElsewhere = (data: Clipboard): Clipboard => {
  copies += 1
  return data
}

const paste = (editor: TableEditor, data: Clipboard) =>
  hancomPasteCells(editor.ih, { clipboardData: { getData: (type: string) => data[type] ?? '' } })

const dialog = () => document.querySelector('.dialog-wrap')
const choice = (name: string) =>
  dialog()!.querySelector<HTMLInputElement>(`input[type="radio"][value="${name}"]`)!

/** Pastes by the dialog; false when it does not offer the choice. */
function pasteAs(editor: TableEditor, data: Clipboard, name: string) {
  expect(paste(editor, data)).toBe(true)
  if (choice(name).disabled) return false
  choice(name).click()
  dialog()!.querySelector<HTMLElement>('.dialog-btn-primary')!.click()
  expect(dialog()).toBeNull()
  return true
}

const onTable = (doc: HwpDocument, table: number) =>
  tableEditor(doc, tablesOf(doc)[table], { ModalDialog })

describe('the table Hangul leaves', () => {
  type Wanted = [grid: string, widths: string, lines: string, texts: string]
  it.each(HANGUL.cases as [string, string, string, string, null | Wanted][])(
    '%s: table %s pasted at %s, %s',
    (name, source, target, as, wanted) => {
      const doc = fixture(`${name}.hwp`)
      const [[from, block], [to, cell]] = [source, target].map((one) => one.split(' '))
      const data = copy(onTable(doc, Number(from)), block)
      const editor = onTable(doc, Number(to))
      editor.go(...place(cell))
      const before = doc.exportHwp()
      expect(pasteAs(editor, data, as)).toBe(wanted !== null)
      if (!wanted) {
        expect(Buffer.compare(doc.exportHwp(), before)).toBe(0)
        return
      }
      const [grid, widths, lines, texts] = wanted
      const cells = editor.cells()
      expect(cells.map(address).join(' ')).toBe(grid)
      expect(cells.map(({ cellIdx }) => linesOf(editor, cellIdx)).join(' ')).toBe(lines)
      expect(cells.map(({ cellIdx }) => editor.textIn(cellIdx).replace(/\n/g, '/')).join('|')).toBe(
        texts,
      )
      widths.split(' ').forEach((width, i) => {
        const off = cells[i].width - Number(width)
        // a cell stretched over more columns keeps the width it had in Hangul's file
        if (cells[i].colSpan === 1 || off < 0)
          expect(Math.abs(off), address(cells[i])).toBeLessThan(13)
      })
      // the caret stays in its cell, and the file opens as it was left
      const { row, col } = cells[editor.pos.cellIndex as number]
      if (as === 'overwrite' || as === 'content') expect([row, col]).toEqual(place(cell))
      const again = editor.reopened()
      expect(again.grid()).toBe(editor.grid())
      again
        .rows()
        .forEach((height, i) => expect(Math.abs(height - editor.rows()[i])).toBeLessThan(80))
      expect(editor.undoCount).toBe(1)
      editor.undo()
      expect(Buffer.compare(doc.exportHwp(), before)).toBe(0)
    },
  )
})

/**
 * Two tables: one with a narrow bold line, blank paragraphs, a picture, a table, a note, an
 * equation, a style, a bullet, a field and letters of another size waiting in an empty cell, and a
 * plain one with where it is in every cell.
 */
const contents = () => {
  const doc = fixture('table-paste-contents.hwp')
  return { doc, from: onTable(doc, 0), to: onTable(doc, 1) }
}

/** All a cell holds: its paragraphs with their styles, shapes and letters, and what stands in them. */
function held(editor: TableEditor, row: number, col: number) {
  editor.go(row, col)
  const { parentParaIndex: ppi, cellIndex } = editor.pos as { [key: string]: number }
  const path = editor.pos.cellPath as { controlIndex: number; cellParaIndex: number }[]
  const [above, last] = [path.slice(0, -1), path[path.length - 1]]
  const html = editor.wasm.exportControlHtml(
    0,
    ppi,
    last.controlIndex,
    above.length > 0 ? JSON.stringify(above) : '',
  )
  const cells = [
    ...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('td'),
  ].filter((td) => !td.parentElement!.closest('td'))
  const paragraphs = editor.wasm.getCellParagraphCountByPath(0, ppi, path)
  return {
    paragraphs: Array.from({ length: paragraphs }, (_, cellParaIndex) => {
      const at = [...above, { ...last, cellParaIndex }]
      const length = editor.wasm.getCellParagraphLengthByPath(0, ppi, at)
      return {
        text: editor.wasm.getTextInCellByPath(0, ppi, at, 0, length),
        caretPlaces: editor.wasm.getCellParagraphLengthByPath(0, ppi, at, true),
        style: editor.wasm.getCellStyleAtByPath(0, ppi, at).id,
        shape: editor.wasm.getCellParaPropertiesAtByPath(0, ppi, at).paraShapeId,
        letters: editor.wasm.getCellCharPropertiesAtByPath(0, ppi, at, 0).charShapeId,
        runs: editor.wasm.getCharShapeRunsInCellByPath(0, ppi, at, 0, length),
      }
    }),
    objects: cells[cellIndex].innerHTML,
  }
}

describe('what the cells hold', () => {
  const ROWS = 4
  const block = 'A1:C4'
  const source = (from: TableEditor) =>
    from
      .cells()
      .filter((cell) => cell.row < ROWS)
      .map((cell) => held(from, cell.row, cell.col))

  it.each(['down', 'overwrite', 'content'])('goes along whole: %s', (as) => {
    const { from, to } = contents()
    const wanted = source(from)
    // the picture, the table, the note and the equation tell themselves
    expect(wanted.map(({ objects }) => /<img|<table|<!--/.test(objects))).toContain(true)
    const data = copy(from, block)
    to.go(0, 0)
    expect(pasteAs(to, data, as)).toBe(true)
    const first = as === 'down' ? 1 : 0
    // over the table a merged cell goes to one, and the next to the cell beside that
    const targets = to.cells().filter((cell) => cell.row >= first && cell.row < first + ROWS)
    const taken = as === 'down' ? targets : targets.filter((cell) => cell.col < 3).slice(0, 11)
    expect(taken.map((cell) => held(to, cell.row, cell.col))).toEqual(wanted)
  })

  it('goes into a cell as a table among its letters, at its own widths', () => {
    const { doc, from, to } = contents()
    const wanted = source(from)
    const widths = from.cells().filter((cell) => cell.row < ROWS)
    const data = copy(from, block)
    to.go(1, 1)
    expect(pasteAs(to, data, 'nested')).toBe(true)
    const { parentParaIndex: ppi, cellIndex, cellPath } = to.pos as any
    expect(to.textIn(cellIndex)).toBe('b2')
    const inner = tableEditor(doc, { ppi, ci: 0, above: cellPath })
    expect(inner.cells().map(address).join(' ')).toBe('A1 B1 C1 A2 B2 C2 A3 B3 C3 A4:B4 C4')
    expect(inner.cells().map(({ width }) => width)).toEqual(widths.map(({ width }) => width))
    expect(inner.cells().map((cell) => held(inner, cell.row, cell.col))).toEqual(wanted)
    expect(to.wasm.getTablePropertiesByPath(0, ppi, inner.pos.cellPath)).toMatchObject({
      treatAsChar: false,
      outerLeft: 141,
      outerRight: 141,
      outerTop: 141,
      outerBottom: 141,
    })
  })

  it('is what was copied, however often, and whatever became of those cells', () => {
    const { from, to } = contents()
    const wanted = held(from, 1, 0)
    const data = copy(from, 'A2:A3')
    from.select([0, 0], [4, 2])
    from.ih.clearSelectedCellBlock()
    for (const col of [0, 1, 2]) {
      to.go(0, col)
      expect(pasteAs(to, data, 'overwrite')).toBe(true)
      expect(held(to, 0, col)).toEqual(wanted)
    }
  })

  it('comes from another window with its letters, blank paragraphs, pictures and tables', () => {
    const { from, to } = contents()
    const data = fromElsewhere(copy(from, block))
    to.go(0, 0)
    expect(pasteAs(to, data, 'overwrite')).toBe(true)
    const [bold, blank, picture] = [0, 1, 2].map((col) => held(to, 0, col))
    const [ppi, ci] = [to.pos.parentParaIndex, to.pos.controlIndex]
    expect(bold.paragraphs).toHaveLength(1)
    expect(to.wasm.getCellParaPropertiesAt(0, ppi, ci, 0, 0).alignment).toBe('center')
    expect(to.wasm.getCellCharPropertiesAt(0, ppi, ci, 0, 0, 0)).toMatchObject({
      bold: true,
      fontSize: 1200,
    })
    expect(blank.paragraphs.map(({ text }) => text)).toEqual(['첫 문단', '', '셋째 문단'])
    expect(picture.objects).toContain('<img')
    expect(held(to, 1, 0).objects).toContain('<table')
  })

  it('comes from Hangul with the spacing and width of its letters', () => {
    const { to } = contents()
    const html = readFileSync(
      join(import.meta.dirname, 'fixtures/hangul-copied-cells.html'),
      'utf8',
    )
    to.go(1, 1)
    expect(pasteAs(to, { 'text/html': html }, 'down')).toBe(true)
    // two cells across the five columns, each as wide as it was
    const made = to.cells().filter((cell) => cell.row === 2)
    expect(made.map(({ width }) => width)).toEqual([13984, 27966])
    const at = [0, to.pos.parentParaIndex, to.pos.controlIndex]
    const letters = to.wasm.getCellCharPropertiesAt(...at, made[0].cellIdx, 0, 0)
    expect(letters).toMatchObject({ bold: true, fontSize: 1200 })
    expect([letters.ratios[0], letters.spacings[0]]).toEqual([85, -10])
    expect(to.wasm.getCellParaPropertiesAt(...at, made[0].cellIdx, 0)).toMatchObject({
      alignment: 'center',
    })
    expect(to.textIn(made[1].cellIdx)).toBe('첫 문단\n\n셋째 문단')
  })
})

describe('where cells are pasted', () => {
  /** An editor with the caret in the body instead. */
  const inBody = (editor: TableEditor, paragraphIndex: number, charOffset = 0) => {
    const { ih } = editor
    const getPosition = () => ({ sectionIndex: 0, paragraphIndex, charOffset })
    return { ...ih, cursor: { ...ih.cursor, getPosition } }
  }
  const into = (ih: unknown, data: Clipboard) =>
    hancomPasteCells(ih, { clipboardData: { getData: (type: string) => data[type] ?? '' } })

  it('makes a table of its own in the body, which stands as a new one does', () => {
    const { doc, from, to } = contents()
    const { wasm } = from
    const { parentParaIndex, controlIndex } = from.pos as Record<string, number>
    // over the text, at a place on the paper: the cells do not take that along
    wasm.setTableProperties(0, parentParaIndex, controlIndex, {
      textWrap: 'InFrontOfText',
      horzRelTo: 'Paper',
      horzOffset: 5000,
      vertRelTo: 'Paper',
      vertOffset: 9000,
    })
    const wanted = held(from, 1, 1)
    const data = copy(from, 'B1:C2')
    const before = wasm.getParagraphCount(0)
    // between the two tables
    expect(into(inBody(to, 2), data)).toBe(true)
    const pasted = tableEditor(doc, { ppi: 2 })
    expect(pasted.cells().map(address).join(' ')).toBe('A1 B1 A2 B2')
    expect(held(pasted, 1, 0)).toEqual(wanted)
    expect(wasm.getTableProperties(0, 2, 0)).toMatchObject({
      textWrap: 'TopAndBottom',
      horzRelTo: 'Column',
      horzOffset: 0,
      vertRelTo: 'Para',
      vertOffset: 0,
      outerLeft: 141,
      outerBottom: 141,
    })
    // one paragraph for the table, no empty one, and the caret after it
    expect(wasm.getParagraphCount(0)).toBe(before + 1)
    expect(to.pos).toEqual({ sectionIndex: 0, paragraphIndex: 3, charOffset: 0 })
    expect(wasm.getTextRange(0, 3, 0, 9)).toBe('사이 글')
  })

  it('leaves the body to the studio when the engine does not hold the cells', () => {
    const { from, to } = contents()
    expect(into(inBody(to, 2), fromElsewhere(copy(from, 'A1:B1')))).toBe(false)
  })

  it('asks for a single cell and for a whole table copied as one too', () => {
    const { from, to } = contents()
    to.go(1, 1)
    expect(pasteAs(to, copy(from, 'A5'), 'down')).toBe(true)
    expect(to.texts()[2]).toEqual(Array(5).fill('다섯A'))
    // as the studio copies a selected table
    const { parentParaIndex, controlIndex } = from.pos as Record<string, number>
    from.wasm.copyControl(0, parentParaIndex, controlIndex)
    copies += 1
    const html = `${mark()}${from.wasm.exportControlHtml(0, parentParaIndex, controlIndex)}`
    to.go(0, 0)
    expect(pasteAs(to, { 'text/html': html }, 'content')).toBe(true)
    expect(to.texts()[0].slice(0, 3)).toEqual(['좁은 글자 abc', '첫 문단\n\n셋째 문단', ''])
  })

  it('puts contents alone into the cells of a block, but not into those taken out of it', () => {
    const { from, to } = contents()
    const wanted = [held(from, 1, 1), held(from, 2, 0)]
    const lines = shown(to)
    const over = (block: string) => {
      const data = copy(from, block)
      to.select([1, 1], [2, 2], ['2,2'])
      expect(paste(to, data)).toBe(true)
      expect(dialog()).toBeNull()
    }
    // one cell goes into each of the block's
    over('B2')
    for (const [row, col] of [
      [1, 1],
      [1, 2],
      [2, 1],
    ])
      expect(held(to, row, col)).toEqual(wanted[0])
    expect(held(to, 2, 2).paragraphs[0].text).toBe('c3')
    // more go in from its first cell on
    over('A3:B4')
    expect(held(to, 1, 1)).toEqual(wanted[1])
    expect(to.texts()[2][1]).toBe('합친 셀')
    expect(shown(to)).toEqual(lines)
  })
})

describe('the dialog', () => {
  const key = (name: string, init: KeyboardEventInit = {}) =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }),
    )
  const alt = (letter: string) => key('ㅁ', { altKey: true, code: `Key${letter}` })
  const chosen = () =>
    dialog()!.querySelector<HTMLInputElement>('input[type="radio"]:checked')!.value

  it('opens on 덮어쓰기, goes by the letters of Hangul and pastes with Enter', () => {
    const { from, to } = contents()
    const data = copy(from, 'A5:B5')
    to.go(1, 1)
    paste(to, data)
    expect(dialog()!.querySelector('.dialog-title')!.textContent).toBe('Paste Cells')
    expect(chosen()).toBe('overwrite')
    for (const [letter, name] of [
      ['T', 'up'],
      ['L', 'left'],
      ['R', 'right'],
      ['C', 'content'],
      ['N', 'nested'],
      ['O', 'overwrite'],
      ['B', 'down'],
    ]) {
      alt(letter)
      expect(chosen(), letter).toBe(name)
    }
    key('Enter')
    expect(dialog()).toBeNull()
    expect([...new Set(to.texts()[2])]).toEqual(['다섯A', '다섯B'])
    expect(to.undoCount).toBe(1)
    paste(to, data)
    key('Escape')
    expect(to.undoCount).toBe(1)
  })

  it('offers only the sides no merged cell lies across', () => {
    const doc = fixture('table-structure.hwp')
    const data = copy(onTable(doc, 1), 'A1:B1')
    const editor = onTable(doc, 0)
    // E2:E3 lies across the line under it, C3:D4 across the one on its right
    editor.go(...place('C2'))
    paste(editor, data)
    const sides = ['up', 'down', 'left', 'right'].filter((side) => !choice(side).disabled)
    expect(sides).toEqual(['up', 'left'])
  })

  it('takes the text alone of cells copied elsewhere, wherever there is a cell', () => {
    const { to } = contents()
    const html = '<table><tr><td>1</td><td><b>2</b></td></tr></table>'
    to.go(4, 3)
    paste(to, { 'text/html': html })
    expect(choice('content')).toBeNull()
    choice('overwrite').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    // a double click takes the one it is on
    expect(dialog()).toBeNull()
    expect(to.texts()[4]).toEqual(['a5', 'b5', 'c5', '1', '2'])
  })
})

describe('emptying cells', () => {
  it('takes out everything they hold and leaves the last paragraph, as Hangul does', () => {
    const { from } = contents()
    const shapes = from.cells().map(({ row, col }) => {
      const { paragraphs } = held(from, row, col)
      return paragraphs[paragraphs.length - 1].shape
    })
    from.select([0, 0], [4, 2])
    from.press('ctrl+e')
    from.cells().forEach(({ row, col }, i) => {
      const { paragraphs, objects } = held(from, row, col)
      expect(paragraphs, address(from.cells()[i])).toHaveLength(1)
      expect(paragraphs[0]).toMatchObject({ text: '', caretPlaces: 0, shape: shapes[i] })
      expect(objects.trim()).toBe('')
    })
    expect(from.undoCount).toBe(1)
    // nothing is left to take out, so there is no step to undo
    from.press('ctrl+e')
    expect(from.undoCount).toBe(1)
  })

  it('takes a picture out that the text runs around', () => {
    const { doc, from } = contents()
    const { cellIdx } = from.cells().find(({ row, col }) => row === 0 && col === 2)!
    from.go(0, 2)
    const [ppi, path] = [from.pos.parentParaIndex as number, JSON.stringify(from.pos.cellPath)]
    const around = JSON.stringify({ treatAsChar: false, textWrap: 'Square' })
    doc.setCellPicturePropertiesByPath(0, ppi, path, 0, around)
    from.select([0, 2], [0, 2])
    from.press('ctrl+e')
    expect(from.textIn(cellIdx)).toBe('')
    expect(() => doc.getCellPicturePropertiesByPath(0, ppi, path, 0)).toThrow()
  })
})

describe('a table inside a cell or a text box', () => {
  const NESTED = [
    [
      'in a cell',
      'nested-form.hwp',
      { ppi: 2, ci: 0, above: [{ controlIndex: 0, cellIndex: 9, cellParaIndex: 11 }] },
    ],
    [
      'two cells down',
      'nested-depth2.hwp',
      {
        ppi: 1,
        ci: 0,
        above: [0, 1].map(() => ({ controlIndex: 0, cellIndex: 0, cellParaIndex: 0 })),
      },
    ],
    [
      'in a text box',
      'textbox-table.hwp',
      {
        ppi: 0,
        ci: 0,
        above: [{ controlIndex: 2, cellIndex: 0, cellParaIndex: 0 }],
        isTextBox: true,
      },
    ],
  ] as const

  it.each(NESTED)('takes the cells as one in the body does: %s', (_, name, where) => {
    const doc = fixture(name)
    const editor = tableEditor(doc, where as any, { ModalDialog })
    const before = editor.texts()
    const grid = editor.grid()
    const wanted = [held(editor, 0, 0), held(editor, 0, 1)]
    const data = copy(editor, 'A1:B1')
    // a row of its own under the first
    editor.go(0, 0)
    expect(pasteAs(editor, data, 'down')).toBe(true)
    expect(editor.texts()).toEqual([before[0], before[0], ...before.slice(1)])
    expect([held(editor, 1, 0), held(editor, 1, 1)]).toEqual(wanted)
    expect(shownAgain(editor)).toEqual(editor.texts())
    editor.undo()
    expect([editor.grid(), editor.texts()]).toEqual([grid, before])
    // over the last cell, then as a table in it
    editor.go(1, 1)
    expect(pasteAs(editor, data, 'content')).toBe(true)
    expect(editor.texts()[1][1]).toBe(before[0][0])
    expect(pasteAs(editor, data, 'nested')).toBe(true)
    const { cellPath } = editor.pos as { cellPath: any[] }
    const inner = tableEditor(doc, { ppi: where.ppi, ci: 0, above: cellPath })
    expect(inner.texts()).toEqual([before[0].slice(0, 2)])
    editor.undo()
    editor.undo()
    expect([editor.grid(), editor.texts()]).toEqual([grid, before])
  })

  /** The texts of the same table once the file is opened again. */
  const shownAgain = (editor: TableEditor) => editor.reopened().texts()
})
