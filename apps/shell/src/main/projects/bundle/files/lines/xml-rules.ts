/** What Word, Hangul (.hwpx) and PowerPoint files do each in their own way when lines change */
import type { PartEdits, Parts, TextFormat } from '../parts'
import type { PlaceWhere } from '../types'
import type { LineRefusal } from './types'
import type { Elem } from './xml-outline'

/** A part whose lines can change */
export interface Story {
  part: string
  where: PlaceWhere
}

/** A cell of a table */
export interface GridCell {
  cell: Elem
  /** counted from 1 among the cells seen in its row, the ones reaching in from above included */
  column: number
  /** a cell beside or above lies over it: nobody sees what is in it */
  isCovered: boolean
}

/** The rows of a table with their cells */
export interface Grid {
  table: Elem
  rows: { row: Elem; cells: GridCell[] }[]
}

/** The rows of a table after the change: old ones, and new ones made like an old one */
export type RowAfter = { row: Elem } | { like: Elem; cells: readonly string[] }

export interface FieldMark {
  begins?: string
  ends?: string
}

/** What changes in one part */
export interface PartPlan {
  part: string
  xml: string
  outline: readonly Elem[]
  /** how many new paragraphs come after these */
  added: ReadonlyMap<Elem, number>
  /** the paragraphs that go, with the line edit that says so */
  removed: ReadonlyMap<Elem, number>
  tables: { grid: Grid; rows: RowAfter[] }[]
  edits: PartEdits
  /** whether an element is the second way to write the same content, for older programs */
  isRepeat(element: Elem): boolean
  refuse(edit: number, why: LineRefusal): never
}

export interface LineRules<File extends Parts = Parts> {
  format: TextFormat<File>
  /** in the order they are read */
  stories(file: File): Story[]
  style?: 'local'
  paragraph: string
  table: string
  row: string
  cell: string
  /** elements with paragraphs of their own that are in no cell of the table around them */
  boxes: ReadonlySet<string>
  /** elements a field that begins outside of them does not reach into */
  apart: ReadonlySet<string>
  /** the ways to write one content, each inside the element that holds them all */
  ways: ReadonlySet<string>
  /** a cell with one of these is not empty, also when there is no text in it */
  objects: ReadonlySet<string>
  /** what else the functions here look for in the outline */
  others: readonly string[]

  /** Where a paragraph or cell is; null when lines of its kind are not changed */
  placeOf(element: Elem, story: PlaceWhere): PlaceWhere | null
  gridOf(xml: string, table: Elem): Grid
  /** Whether a cell reaches over this row and another one */
  isMerged(xml: string, grid: Grid, row: number): boolean
  /** Tells of each element of the outline whether a field begins or ends with it, and which */
  fieldMarks?(xml: string, elements: readonly Elem[]): (element: Elem) => FieldMark | null
  /** Whether it stands in a control whose content is not made of lines */
  isShut?(element: Elem): boolean

  // the elements from here on are those of `detailsOf`

  /** Whether there is nothing in a paragraph or row but text and its look */
  isPlain(xml: string, element: Elem): boolean
  /** Paragraphs like this one; `drops` are the parts of it that move into them */
  paragraphsLike(xml: string, like: Elem, texts: readonly string[]): { xml: string; drops: Elem[] }
  /** A paragraph without text, with this one in it; null when its runs hold something else */
  filled(xml: string, paragraph: Elem, text: string): string | null
  /** `at`: which row of the table it will be, from 0. `ids`: for ones that nothing else may have */
  rowLike(xml: string, like: Elem, cells: readonly string[], at: number, ids: Set<string>): string
  /** Brings what the part counts in line with its lines */
  settle?(plan: PartPlan): void
}
