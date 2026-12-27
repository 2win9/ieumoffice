/**
 * 표 만들기 (studio-plugin/table-create.mjs) on the real engine: where the table goes in the text and
 * how large and what it is, held against the files Hancom Hangul 2024 made in the same documents.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import init, { HwpDocument } from '@rhwp/core'
import { createTableAt, fittingWidths } from '../studio-plugin/table-create.mjs'
import { type Bridge, type Step, bridgeOf } from './table-editor'

const require = createRequire(import.meta.url)

beforeAll(async () => {
  const wasm = join(dirname(require.resolve('@rhwp/core')), 'rhwp_bg.wasm')
  await init({ module_or_path: readFileSync(wasm) })
})

const blank = readFileSync(join(import.meta.dirname, '../src/renderer/assets/blank.hwp'))

/** A paragraph of the text, or of a cell of a one-cell table: its place as the caret has it. */
interface Text {
  wasm: Bridge
  at(para: number, charOffset: number): Record<string, unknown>
  /** The paragraphs as they read, a table as "[table]". */
  read(): string[]
}

const hasTable = (dimensions: () => unknown) => {
  try {
    dimensions()
    return true
  } catch {
    return false
  }
}
const CONTROLS = [0, 1, 2, 3, 4]

function bodyWith(lines: string[]): Text {
  const wasm = bridgeOf(new HwpDocument(blank))
  lines.forEach((line, i) => {
    if (i > 0) wasm.splitParagraph(0, i - 1, lines[i - 1].length)
    if (line) wasm.insertText(0, i, 0, line)
  })
  return {
    wasm,
    at: (paragraphIndex, charOffset) => ({ sectionIndex: 0, paragraphIndex, charOffset }),
    read: () =>
      Array.from({ length: wasm.getParagraphCount(0) }, (_, para) => {
        const table = CONTROLS.some((ci) => hasTable(() => wasm.getTableDimensions(0, para, ci)))
        return (table ? '[table]' : '') + wasm.getTextRange(0, para, 0, 99)
      }),
  }
}

function cellWith(lines: string[]): Text {
  const wasm = bridgeOf(new HwpDocument(blank))
  const caret = createTableAt(
    wasm,
    { sectionIndex: 0, paragraphIndex: 0, charOffset: 0 },
    plain(1, 1),
  )
  const { parentParaIndex: ppi, controlIndex } = caret as Record<string, number>
  const steps = (cellParaIndex: number): Step[] => [{ controlIndex, cellIndex: 0, cellParaIndex }]
  lines.forEach((line, i) => {
    if (i > 0) wasm.splitParagraphInCellByPath(0, ppi, steps(i - 1), lines[i - 1].length)
    if (line) wasm.insertTextInCellByPath(0, ppi, steps(i), 0, line)
  })
  return {
    wasm,
    at: (cellParaIndex, charOffset) => ({
      sectionIndex: 0,
      paragraphIndex: 0,
      charOffset,
      parentParaIndex: ppi,
      controlIndex,
      cellIndex: 0,
      cellParaIndex,
      cellPath: steps(cellParaIndex),
    }),
    read: () =>
      Array.from({ length: wasm.getCellParagraphCountByPath(0, ppi, steps(0)) }, (_, para) => {
        const table = CONTROLS.some((ci) =>
          hasTable(() =>
            wasm.getTableDimensionsByPath(0, ppi, [
              ...steps(para),
              { controlIndex: ci, cellIndex: 0, cellParaIndex: 0 },
            ]),
          ),
        )
        return (table ? '[table]' : '') + wasm.getTextInCellByPath(0, ppi, steps(para), 0, 99)
      }),
  }
}

/** A4 upright with margins of 30 mm: what 단에 맞춤 comes to in blank.hwp. */
const COLUMN = 41954
const plain = (rows: number, cols: number) => ({ rows, cols, width: COLUMN })

/** The new table's properties, those of its first cell and the caret in it. */
function make(text: Text, para: number, offset: number, spec: Record<string, unknown> = {}) {
  const { wasm } = text
  const pos = text.at(para, offset)
  const { column } = fittingWidths(wasm, pos, null)
  const caret = createTableAt(wasm, pos, { rows: 3, cols: 3, width: column, ...spec })
  const { parentParaIndex: ppi, cellPath } = caret as { parentParaIndex: number; cellPath: Step[] }
  return {
    caret,
    table: wasm.getTablePropertiesByPath(0, ppi, cellPath),
    cell: wasm.getCellPropertiesByPath(0, ppi, cellPath, 0),
    text: wasm.getCellCharPropertiesAtByPath(0, ppi, cellPath, 0),
    shape: wasm.getCellParaPropertiesAtByPath(0, ppi, cellPath),
  }
}

describe('a new table', () => {
  it.each([
    ['alone in an empty document', [''], [0, 0], ['[table]', '']],
    [
      'in the middle of a line',
      ['앞', '가나다라', '뒤'],
      [1, 2],
      ['앞', '가나', '[table]', '다라', '뒤'],
    ],
    [
      'at the end of a line',
      ['앞', '가나다라', '뒤'],
      [1, 4],
      ['앞', '가나다라', '[table]', '', '뒤'],
    ],
    [
      'at the start of a line',
      ['앞', '가나다라', '뒤'],
      [1, 0],
      ['앞', '', '[table]', '가나다라', '뒤'],
    ],
    ['at the very start', ['가나다라', '뒤'], [0, 0], ['', '[table]', '가나다라', '뒤']],
    ['on an empty line', ['앞', '', '뒤'], [1, 0], ['앞', '[table]', '뒤']],
  ] as [string, string[], [number, number], string[]][])(
    'has a paragraph of its own %s, in the body and in a cell',
    (_, lines, [para, offset], wanted) => {
      for (const text of [bodyWith(lines), cellWith(lines)]) {
        const { caret } = make(text, para, offset)
        expect(text.read()).toEqual(wanted)
        expect(caret).toMatchObject({ charOffset: 0 })
        const path = (caret as { cellPath: Step[] }).cellPath
        expect(path.at(-1)).toMatchObject({ cellIndex: 0, cellParaIndex: 0 })
      }
    },
  )

  it('is as wide as the column and as tall as one line to a row, and may break over pages', () => {
    const { table, cell } = make(bodyWith(['앞', '가나', '뒤']), 1, 1)
    expect(table).toMatchObject({
      treatAsChar: false,
      pageBreak: 2,
      repeatHeader: true,
      horzRelTo: 'Column',
      outerLeft: 283,
      outerTop: 283,
      paddingLeft: 510,
      paddingTop: 141,
      tableHeight: 3846,
    })
    expect(cell.width).toBe(Math.floor(COLUMN / 3))
    expect(cell.borderLeft).toEqual({ type: 1, width: 1, color: '#000000' })
  })

  it('is as wide as the cell it goes into, less that cell’s margins', () => {
    const { cell } = make(cellWith(['앞', '', '뒤']), 1, 0)
    expect(cell.width).toBe(13456)
  })

  it('fits the paragraph when asked, or has the width and the height typed', () => {
    const text = bodyWith(['앞', '가나', '뒤'])
    text.wasm.applyParaFormat(0, 1, { marginLeft: 1000 })
    const margin = text.wasm.getParaPropertiesAt(0, 1).marginLeftPx * (7200 / 96)
    expect(margin).toBeGreaterThan(400)
    const { column, paragraph } = fittingWidths(text.wasm, text.at(1, 1), null)
    expect(column).toBe(COLUMN)
    expect(Math.abs(COLUMN - margin - paragraph)).toBeLessThan(1)
    expect(make(text, 1, 1, { fitsParagraph: true, width: paragraph }).table.horzRelTo).toBe('Para')

    // 100 × 60 mm in 3 × 3
    const typed = make(bodyWith(['가나']), 0, 1, { width: 28346, height: 17007 })
    expect(typed.cell).toMatchObject({ width: 9448, height: 5669 })
    expect(typed.table.tableHeight).toBe(17007)
  })

  it('is treated as a character when asked', () => {
    for (const text of [bodyWith(['앞', '', '뒤']), cellWith(['앞', '', '뒤'])]) {
      expect(make(text, 1, 0, { treatAsChar: true }).table.treatAsChar).toBe(true)
      expect(text.read()).toEqual(['앞', '[table]', '뒤'])
    }
  })

  it('has plain text and thin lines whatever is around it', () => {
    const text = bodyWith(['앞', '제목', '뒤'])
    const { wasm } = text
    wasm.applyCharFormat(0, 1, 0, 2, { fontSize: 2000, bold: true })
    wasm.applyParaFormat(0, 1, { alignment: 'center' })
    const heading = wasm.getCharPropertiesAt(0, 1, 0)
    expect(heading).toMatchObject({ fontSize: 2000, bold: true })
    const made = make(text, 1, 2)
    expect(made.text).toMatchObject({ fontSize: 1000, bold: false })
    expect(made.shape.alignment).toBe('justify')
    // the heading keeps its look, and the line after the table goes on in it
    expect(wasm.getCharPropertiesAt(0, 1, 0)).toMatchObject({ fontSize: 2000, bold: true })
    expect(wasm.getParaPropertiesAt(0, 1).alignment).toBe('center')

    // a document whose first four-sided border is thick
    const { ppi, ci } = { ppi: 2, ci: 0 }
    const thick = { type: 1, width: 9, color: '#c00000' }
    for (let i = 0; i < 9; i += 1) {
      wasm.setCellProperties(0, ppi, ci, i, {
        borderLeft: thick,
        borderRight: thick,
        borderTop: thick,
        borderBottom: thick,
      })
    }
    const saved = bridgeOf(new HwpDocument(wasm.doc.exportHwp()))
    const { cell } = make({ ...text, wasm: saved }, 0, 0)
    expect(cell.borderTop).toEqual({ type: 1, width: 1, color: '#000000' })
  })

  it('is there in the saved file, laid out the same', () => {
    const text = bodyWith(['앞', '가나다라', '뒤'])
    const { caret } = make(text, 1, 2, { rows: 2, cols: 4 })
    const { parentParaIndex: ppi, controlIndex: ci } = caret as Record<string, number>
    const saved = bridgeOf(new HwpDocument(text.wasm.doc.exportHwp()))
    expect(saved.getTableDimensions(0, ppi, ci)).toMatchObject({ rowCount: 2, colCount: 4 })
    const boxes = [text.wasm, saved].map((wasm) => wasm.getTableCellBboxes(0, ppi, ci))
    boxes[1].forEach((box: Record<string, number>, i: number) => {
      expect(Math.abs(box.y - boxes[0][i].y)).toBeLessThan(0.6)
      expect(Math.abs(box.w - boxes[0][i].w)).toBeLessThan(0.6)
    })
  })
})
