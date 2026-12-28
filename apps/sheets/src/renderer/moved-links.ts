/** Links of cells that go elsewhere (wide-edits.ts): the file keeps them by cell. */
import { hyperlinkEditAt, recordHyperlinkEdit } from './edit-journal'
import type { CellSpan } from './formula-runs'
import { lostCells, movingCells, type CellMove } from './moved-cells'
import type { LazyWorkbookState } from './univer-state'

export interface CellLink {
  readonly row: number
  readonly column: number
  readonly target: string
}

type LinkState = Pick<LazyWorkbookState, 'hyperlinkTargets' | 'editJournal'>

/** The links in some ranges, with what the session made of them. */
export function linksIn(
  { hyperlinkTargets, editJournal }: LinkState,
  sheetId: string,
  areas: readonly CellSpan[],
): CellLink[] {
  const keys = new Set([
    ...(hyperlinkTargets.get(sheetId)?.keys() ?? []),
    ...(editJournal.hyperlinks.get(sheetId)?.keys() ?? []),
  ])
  return [...keys].flatMap((key) => {
    const [row = 0, column = 0] = key.split(':').map(Number)
    const inside = areas.some(
      ({ startRow, endRow, startColumn, endColumn }) =>
        row >= startRow && row <= endRow && column >= startColumn && column <= endColumn,
    )
    if (!inside) return []
    const edited = hyperlinkEditAt(editJournal, sheetId, row, column)
    const target = edited === undefined ? hyperlinkTargets.get(sheetId)?.get(key) : edited
    return target ? [{ row, column, target }] : []
  })
}

function setLink(
  { hyperlinkTargets, editJournal }: LinkState,
  sheetId: string,
  { row, column }: Pick<CellLink, 'row' | 'column'>,
  target: string | null,
): void {
  const key = `${row}:${column}`
  if ((hyperlinkTargets.get(sheetId)?.get(key) ?? null) === target) {
    editJournal.hyperlinks.get(sheetId)?.delete(key)
  } else recordHyperlinkEdit(editJournal, sheetId, row, column, target)
}

/** Gives the cells of some ranges these links and no others. */
export function putLinks(
  state: LinkState,
  sheetId: string,
  areas: readonly CellSpan[],
  links: readonly CellLink[],
): void {
  for (const link of linksIn(state, sheetId, areas)) setLink(state, sheetId, link, null)
  for (const link of links) setLink(state, sheetId, link, link.target)
}

/** Links go with their cells, and the ones they come to have none left. */
export function moveLinks(state: LinkState, move: CellMove, fromId: string, toId: string): void {
  const lost = lostCells(move)
  const moving = linksIn(state, fromId, [movingCells(move)])
  putLinks(state, fromId, [movingCells(move)], [])
  if (lost) putLinks(state, toId, [lost], [])
  for (const { row, column, target } of moving) {
    setLink(state, toId, { row: row + move.down, column: column + move.right }, target)
  }
}
