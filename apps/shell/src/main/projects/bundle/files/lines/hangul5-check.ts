/**
 * Whether the records of a binary Hangul file (.hwp) agree with one another: what counts
 * paragraphs, characters, cells and rows says as many as there are.
 */
import {
  LIST_HEADER,
  PARA_CHAR_SHAPE,
  PARA_HEADER,
  PARA_LINE_SEG,
  PARA_RANGE_TAG,
  PARA_TEXT,
  TABLE,
  treeOf,
  type RecordNode,
  type RecordStream,
} from '../hangul5-file'
import { CELL_ROW, listsOf } from '../hangul5-text'
import { childOf, COUNT_FLAG, LINES_AT, RANGES_AT, SHAPES_AT } from '../hangul5-write'

/** What a paragraph counts: where, the record, and the size of one entry in it */
const COUNTED = [
  [SHAPES_AT, PARA_CHAR_SHAPE, 8],
  [RANGES_AT, PARA_RANGE_TAG, 12],
  [LINES_AT, PARA_LINE_SEG, 36],
] as const

const sizeOf = (node: RecordNode | undefined) => (node ? node.end - node.body : 0)

function isParagraphOff(data: Buffer, node: RecordNode): boolean {
  const length = (data.readUInt32LE(node.body) & ~COUNT_FLAG) >>> 0
  // an empty paragraph has its end counted and no text
  if (length !== (sizeOf(childOf(node, PARA_TEXT)) / 2 || 1)) return true
  return COUNTED.some(
    ([at, tag, size]) => data.readUInt16LE(node.body + at) !== sizeOf(childOf(node, tag)) / size,
  )
}

function isTableOff(data: Buffer, control: RecordNode, table: RecordNode): boolean {
  const count = data.readUInt16LE(table.body + 4)
  const sizes = Array.from({ length: count }, (_, row) =>
    data.readUInt16LE(table.body + 18 + row * 2),
  )
  const cells = control.children
    .slice(control.children.indexOf(table) + 1)
    .filter(({ tag }) => tag === LIST_HEADER)
    .map(({ body }) => data.readUInt16LE(body + CELL_ROW))
  return (
    sizes.some((size, row) => cells.filter((at) => at === row).length !== size) ||
    sizes.reduce((sum, size) => sum + size, 0) !== cells.length
  )
}

/** How many paragraphs, lists and tables of a section do not hold what they say */
export function faultsIn({ data, records }: RecordStream): number {
  let faults = 0
  const visit = (nodes: readonly RecordNode[]): void => {
    for (const { head, paragraphs } of listsOf(nodes)) {
      const marks = paragraphs.map(({ body }) => (data.readUInt32LE(body) & COUNT_FLAG) !== 0)
      if (head && data.readUInt16LE(head.body) !== paragraphs.length) faults++
      if (marks.some((mark, n) => mark !== (n === marks.length - 1))) faults++
    }
    for (const node of nodes) {
      if (node.tag === PARA_HEADER && isParagraphOff(data, node)) faults++
      const table = childOf(node, TABLE)
      if (table && isTableOff(data, node, table)) faults++
      visit(node.children)
    }
  }
  visit(treeOf(records))
  return faults
}
