/** Hyperlinks of cells that are cut, pushed or deleted by a wide move. */
import { describe, expect, it } from 'vitest'

import { createEditJournal, toSaveHyperlinkEdits } from '../src/renderer/edit-journal'
import type { CellMove } from '../src/renderer/moved-cells'
import { linksIn, moveLinks, putLinks } from '../src/renderer/moved-links'

const span = (startRow: number, endRow: number, startColumn: number, endColumn = startColumn) => ({
  ...{ startRow, endRow, startColumn, endColumn },
})

/** The file has links in A2, C1 and (on the other sheet) A1. */
function book() {
  return {
    editJournal: createEditJournal(),
    hyperlinkTargets: new Map([
      [
        's1',
        new Map([
          ['1:0', 'https://a.example/'],
          ['0:2', 'https://c.example/'],
        ]),
      ],
      ['s2', new Map([['0:0', 'https://other.example/']])],
    ]),
  }
}

const cut: CellMove = {
  kind: 'cut',
  range: span(0, 2, 0),
  down: 0,
  right: 2,
  fromSheet: 'One',
  toSheet: 'One',
}

describe('moved links', () => {
  it('list the links of some ranges with what the session made of them', () => {
    const state = book()
    state.editJournal.hyperlinks.set(
      's1',
      new Map([
        ['1:0', null],
        ['2:0', 'https://new.example/'],
      ]),
    )
    expect(linksIn(state, 's1', [span(0, 9, 0)])).toEqual([
      { row: 2, column: 0, target: 'https://new.example/' },
    ])
  })

  it('go with cut cells and leave none where they arrive', () => {
    const state = book()
    moveLinks(state, cut, 's1', 's1')
    expect(toSaveHyperlinkEdits(state.editJournal)).toEqual(
      expect.arrayContaining([
        { sheetId: 's1', row: 1, column: 0, target: null },
        { sheetId: 's1', row: 1, column: 2, target: 'https://a.example/' },
        { sheetId: 's1', row: 0, column: 2, target: null },
      ]),
    )
    expect(toSaveHyperlinkEdits(state.editJournal)).toHaveLength(3)
  })

  it('go to another sheet', () => {
    const state = book()
    moveLinks(state, { ...cut, right: 0, toSheet: 'Two' }, 's1', 's2')
    expect(linksIn(state, 's1', [span(0, 2, 0)])).toEqual([])
    expect(linksIn(state, 's2', [span(0, 2, 0)])).toEqual([
      { row: 1, column: 0, target: 'https://a.example/' },
    ])
  })

  it('are no edit when put back as the file has them', () => {
    const state = book()
    const had = linksIn(state, 's1', [span(0, 2, 0, 2)])
    moveLinks(state, cut, 's1', 's1')
    putLinks(state, 's1', [span(0, 2, 0, 2)], had)
    expect(toSaveHyperlinkEdits(state.editJournal)).toEqual([])
  })
})
