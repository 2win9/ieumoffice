/**
 * Changing a document an AI was asked to change: what it asks for, by the numbers of the
 * view it read, and what came of it in the file as it is by then.
 */
import type { AlignMark } from '@genoffice/project-store/align-marks'
import type { DocumentRefusal } from '@genoffice/project-store/bundle-api'
import type { TableSpot } from '../files/lines/types'
import type { ManualReason, PlaceWhere } from '../files/types'

export type Change =
  /** The whole new text of a paragraph or a cell; '' empties it */
  | { at: number; text: string }
  /** New paragraphs like the one at `after` */
  | { after: number; add: string[] }
  | { remove: number }
  /**
   * A new table row after the one this cell is in, like it. A merged cell that reaches further
   * down grows by it; the texts are for the other cells, in order, and all of them may be empty
   */
  | { rowAfter: number; cells: string[] }
  | { removeRow: number }
  /** Workbooks. A text that begins with `=` is a formula; null empties the cell */
  | { sheet: string; cell: string; value: string | number | null }
  | { sheet: string; rowsAfter: number; count: number }
  | { sheet: string; removeRows: [first: number, last: number] }

/** One line of the view. The numbers belong to the bytes of `DocumentView.hash` */
export interface ViewLine {
  at: number
  where: PlaceWhere
  /** '' for an empty table cell */
  text: string
  table?: TableSpot
  /** Why the app does not change it */
  fixed?: ManualReason
  /** Workbooks: the formula of the cell */
  formula?: string
}

export interface DocumentView {
  hash: string
  lines: ViewLine[]
}

/** As the person sees it: `was` is '' for an added line, `now` for a removed one */
export interface MadeChange {
  where: PlaceWhere
  before: string
  was: string
  now: string
  after: string
  /** For the yellow mark in the editor; a removed line has none */
  mark?: AlignMark
}

/** The person changed the place meanwhile, so theirs stays */
export interface LeftChange {
  where: PlaceWhere
  /** What is there now; '' when the paragraph is gone */
  now: string
  /** What the AI wanted there; '' for a line it wanted to remove */
  wanted: string
  /**
   * The change that puts it in after all, by the numbers of the file it was left in. Absent for
   * what has no place there, and when nobody can say which of several it is
   */
  take?: Change
}

export type Revised =
  | {
      status: 'ok'
      after: Uint8Array
      afterHash: string
      made: MadeChange[]
      left: LeftChange[]
      /** Paragraph hashes, so that what is kept for a paragraph finds it again */
      moved: { from: string; to: string }[]
    }
  /** Nothing to write: every change was left, or says what is there already */
  | { status: 'nothing'; left: LeftChange[] }
  | { status: 'refused'; why: DocumentRefusal | 'tracked' | 'hides' }
  /** `change`: its index. The AI is told and tries again */
  | { status: 'invalid'; why: { change: number; reason: string }[] }
  | { status: 'check-failed'; why: string }

export interface ReviseInput {
  /** Lowercase, without the dot */
  ext: string
  /** The bytes the numbers belong to */
  base: Uint8Array
  /** The file they go into: the same bytes, unless somebody changed it meanwhile */
  now: Uint8Array
  changes: readonly Change[]
}
