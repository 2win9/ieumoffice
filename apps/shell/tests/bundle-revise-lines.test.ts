/** Rows and paragraphs an AI asks for, in files of every kind that has tables */
import { describe, expect, it } from 'vitest'
import { revise } from '../src/main/projects/bundle/revise/revise'
import type { Change } from '../src/main/projects/bundle/revise/types'
import { viewOf } from '../src/main/projects/bundle/revise/view'
import { packZip } from './helpers/bundle-files'
import { hangul5, para } from './helpers/bundle-hangul5'
import { grid, together, type CellMade } from './helpers/bundle-hangul5-lines'
import { drawn, officeFile, textPara, wordPart, XML, xmlns } from './helpers/bundle-office'

/** The cells of a table: a text, or '+' and '|' before it for a cell merged with the ones below */
type Rows = string[][]

const ROWS: Rows = [
  ['항목', '금액'],
  ['+식사', '점심'],
  ['|', '저녁'],
  ['교통', ''],
]
const parts = (cell: string) => [/^[+|]/.exec(cell)?.[0] ?? '', cell.replace(/^[+|]/, '')] as const

function word(rows: Rows): Uint8Array {
  const cells = rows.map((row) =>
    row.map((cell) => {
      const [mark, text] = parts(cell)
      const merge = { '+': '<w:vMerge w:val="restart"/>', '|': '<w:vMerge/>' }[mark] ?? ''
      return `<w:tc><w:tcPr>${merge}</w:tcPr>${text ? textPara(text) : '<w:p/>'}</w:tc>`
    }),
  )
  const table = cells.map((row) => `<w:tr>${row.join('')}</w:tr>`).join('')
  return officeFile({
    'word/document.xml': wordPart('document', `<w:tbl>${table}</w:tbl>${textPara('끝')}`),
  })
}

function slides(rows: Rows): Uint8Array {
  const cells = rows.map((row) =>
    row.map((cell) => {
      const [mark, text] = parts(cell)
      const merge = { '+': ' rowSpan="2"', '|': ' vMerge="1"' }[mark] ?? ''
      return `<a:tc${merge}><a:txBody><a:bodyPr/>${text ? drawn(text) : '<a:p/>'}</a:txBody></a:tc>`
    }),
  )
  const table = cells.map((row) => `<a:tr h="1">${row.join('')}</a:tr>`).join('')
  return officeFile(
    {
      'ppt/presentation.xml': `${XML}<p:presentation${xmlns('p', 'r')}><p:sldIdLst><p:sldId id="256" r:id="r0"/></p:sldIdLst></p:presentation>`,
      'ppt/slides/slide1.xml': `${XML}<p:sld${xmlns('p', 'a')}><p:cSld><p:spTree><p:graphicFrame><p:xfrm><a:ext cx="1" cy="4"/></p:xfrm><a:graphic><a:graphicData uri="urn:t"><a:tbl>${table}</a:tbl></a:graphicData></a:graphic></p:graphicFrame><p:sp><p:txBody>${drawn('끝')}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
    },
    { 'ppt/presentation.xml': [['r0', 'slide', 'slides/slide1.xml']] },
  )
}

function hangul(rows: Rows): Uint8Array {
  const paragraph = (inside: string) =>
    `<hp:p id="0"><hp:run charPrIDRef="0">${inside}</hp:run></hp:p>`
  const table = rows.map((row, at) => {
    const cells = row.map((cell, column) => {
      const [mark, text] = parts(cell)
      if (mark === '|') return ''
      return `<hp:tc name="" header="0"><hp:subList id="">${paragraph(text && `<hp:t>${text}</hp:t>`)}</hp:subList><hp:cellAddr colAddr="${column}" rowAddr="${at}"/><hp:cellSpan colSpan="1" rowSpan="${mark ? 2 : 1}"/><hp:cellSz width="1" height="${mark ? 2 : 1}"/></hp:tc>`
    })
    return `<hp:tr>${cells.join('')}</hp:tr>`
  })
  const body =
    paragraph(`<hp:tbl rowCnt="${rows.length}"><hp:sz height="4"/>${table.join('')}</hp:tbl>`) +
    paragraph('<hp:t>끝</hp:t>')
  return packZip([
    { name: 'mimetype', data: 'application/hwp+zip', stored: true },
    { name: 'Contents/header.xml', data: '<hh:head xmlns:hh="urn:h"/>' },
    {
      name: 'Contents/section0.xml',
      data: `<hs:sec xmlns:hp="urn:p" xmlns:hs="urn:s">${body}</hs:sec>`,
    },
  ])
}

function binary(rows: Rows): Uint8Array {
  const table = rows.map((row) =>
    Object.fromEntries(
      row.flatMap((cell, column): [number, CellMade][] => {
        const [mark, text] = parts(cell)
        return mark === '|' ? [] : [[column, [text, { rows: mark ? 2 : 1 }]]]
      }),
    ),
  )
  return hangul5(together([para([grid(table)]), para('끝')]))
}

const FILES: [string, (rows: Rows) => Uint8Array][] = [
  ['docx', word],
  ['pptx', slides],
  ['hwpx', hangul],
  ['hwp', binary],
]

/** `row:column text` for every cell there is to see */
async function cellsOf(ext: string, bytes: Uint8Array): Promise<string[]> {
  const view = await viewOf(ext, bytes)
  if ('refused' in view) throw new Error(view.refused)
  return view.lines.flatMap(({ table, text }) =>
    table ? [`${table.row}:${table.column} ${text}`.trim()] : [],
  )
}

describe.each(FILES)('a table of a .%s file', (ext, file) => {
  // 1 항목 2 금액 3 식사 4 점심 5 저녁 6 교통 7 (empty)
  const change = async (changes: Change[], now = file(ROWS)) => {
    const result = await revise({ ext, base: file(ROWS), now, changes })
    if (result.status !== 'ok') throw new Error(JSON.stringify({ ...result, after: null }))
    return { ...result, cells: await cellsOf(ext, result.after) }
  }

  it('takes blank rows, for somebody to write in', async () => {
    const { cells, made } = await change([
      { rowAfter: 6, cells: [] },
      { rowAfter: 6, cells: ['', ' '] },
      { rowAfter: 6, cells: [''] },
    ])
    expect(cells.slice(-7)).toEqual(['4:2', '5:1', '5:2', '6:1', '6:2', '7:1', '7:2'])
    expect(made).toHaveLength(3)
    const first = await change([{ rowAfter: 2, cells: ['', ''] }, { removeRow: 6 }])
    expect(first.cells).toEqual([
      '1:1 항목',
      '1:2 금액',
      '2:1',
      '2:2',
      '3:1 식사',
      '3:2 점심',
      '4:2 저녁',
    ])
    // the person put a row in front meanwhile
    const later = await change([{ rowAfter: 6, cells: [] }], file([['새', '줄'], ...ROWS]))
    expect(later.cells.slice(-3)).toEqual(['5:2', '6:1', '6:2'])
  })

  it('has rows come and go beside merged cells', async () => {
    const { cells, made } = await change([
      { rowAfter: 4, cells: ['간식'] },
      { rowAfter: 4, cells: [] },
      { removeRow: 5 },
      { rowAfter: 5, cells: ['숙박', '1박'] },
    ])
    expect(cells).toEqual([
      '1:1 항목',
      '1:2 금액',
      '2:1 식사',
      '2:2 점심',
      '3:2 간식',
      '4:2',
      '5:1 숙박',
      '5:2 1박',
      '6:1 교통',
      '6:2',
    ])
    expect(made.map(({ now }) => now)).toEqual(['간식', '', '숙박 | 1박', ''])
  })

  it('says why the first row of a merged cell stays', async () => {
    const base = file(ROWS)
    const result = await revise({
      ext,
      base,
      now: base,
      changes: [{ removeRow: 4 }, { rowAfter: 4, cells: ['가', '나'] }],
    })
    if (result.status !== 'invalid') throw new Error(result.status)
    expect(result.why.map(({ change: n, reason }) => [n, reason.slice(0, 30)])).toEqual([
      [0, 'A merged cell that begins in t'],
      [1, 'There are more cells than the '],
    ])
  })
})

it('a blank row of a Markdown table', async () => {
  const base = Buffer.from('| 항목 | 금액 |\n|---|---|\n| 식사 | 10 |\n\n끝\n')
  const result = await revise({
    ext: 'md',
    base,
    now: base,
    changes: [
      { rowAfter: 3, cells: [] },
      { rowAfter: 1, cells: ['', ''] },
    ],
  })
  if (result.status !== 'ok') throw new Error(JSON.stringify(result))
  expect(Buffer.from(result.after).toString()).toBe(
    '| 항목 | 금액 |\n|---|---|\n|  |  |\n| 식사 | 10 |\n|  |  |\n\n끝\n',
  )
})
