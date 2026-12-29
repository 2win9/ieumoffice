/**
 * Rows of a table of a binary Hangul file (.hwp) put in and taken out. What the table
 * counts follows as Hangul 2024 writes it when a row is put in below another: the cells of
 * each row, the addresses, the stretches of cells with one border, the height.
 */
import { packedRecord, TABLE, type RecordNode } from '../hangul5-file'
import { CELL_ROW, type CellRecord } from '../hangul5-text'
import { childOf } from '../hangul5-write'
import { holdsObjects, type SectionEdit } from './hangul5-records'
import { LineRefused, type LineRefusal } from './types'

/** Where the control of a table has its height */
const TABLE_HEIGHT = 20
/** The record of a table: its rows, and how many cells begin in each */
const ROW_COUNT = 4
const ROW_SIZES = 18
/** The header of a cell */
const CELL_FLAGS = 6
const CELL_ROW_SPAN = 14
const CELL_HEIGHT = 20
const CELL_FIXED_END = 34
/** Up to here a cell has no name, and nothing else that is its own */
const CELL_WIDTH_END = 38
const CELL_END = 47
/** a cell of the heading that is repeated on every page */
const IS_HEADING = 4
/** the cell someone was last in */
const IS_ACTIVE = 0x400
/** first row, first column, last row, last column, border */
const ZONE_SIZE = 10

interface Row {
  cells: CellRecord[]
  height: number
}

/** A row of the table as it is to be: one it had, or one like it */
interface NewRow {
  origin: number
  texts?: readonly string[]
}

export class TableEdit {
  private readonly rows: Row[] = []
  /** whether the records of the table say what its cells do */
  private isRegular = true
  private readonly removed = new Map<number, number>()
  private readonly added = new Map<number, (readonly string[])[]>()
  private readonly record: RecordNode | undefined

  /** `cells`: all of the table, in the order they are written */
  constructor(
    private readonly section: SectionEdit,
    private readonly control: RecordNode,
    cells: readonly CellRecord[],
  ) {
    const { data } = section.stream
    this.record = childOf(control, TABLE)
    let last = -1
    for (const cell of cells) {
      const { body, end } = cell.head
      if (end - body < CELL_FIXED_END || cell.paragraphs.length === 0) {
        this.isRegular = false
        break
      }
      const at = data.readUInt16LE(body + CELL_ROW)
      if (at !== last) this.rows[at] = { cells: [], height: 0 }
      if (at < last) this.isRegular = false
      last = at
      const row = this.rows[at]!
      row.cells.push(cell)
      row.height = Math.max(row.height, data.readUInt32LE(body + CELL_HEIGHT))
    }
    this.isRegular &&= this.countsMatch()
  }

  private countsMatch(): boolean {
    const { data } = this.section.stream
    const { record, control, rows } = this
    if (!record || control.end - control.body < TABLE_HEIGHT + 4) return false
    const count =
      record.end - record.body >= ROW_SIZES ? data.readUInt16LE(record.body + ROW_COUNT) : 0
    if (count !== rows.length || record.end - record.body < ROW_SIZES + count * 2) return false
    for (let row = 0; row < count; row++) {
      const size = data.readUInt16LE(record.body + ROW_SIZES + row * 2)
      if (size === 0 || size !== rows[row]?.cells.length) return false
    }
    return true
  }

  private rowOf(cell: CellRecord): number {
    return this.rows.findIndex((row) => row?.cells.includes(cell))
  }

  private refusal(row: number): LineRefusal | null {
    if (!this.isRegular) return 'unsupported'
    const { data } = this.section.stream
    const reaches = this.rows.some(({ cells }, from) =>
      cells.some(({ head }) => {
        const span = data.readUInt16LE(head.body + CELL_ROW_SPAN)
        return span > 1 && from <= row && row < from + span
      }),
    )
    return reaches ? 'merged-cells' : null
  }

  add(edit: number, cell: CellRecord, texts: readonly string[]): void {
    const row = this.rowOf(cell)
    const why = this.refusal(row)
    if (why) throw new LineRefused(edit, why)
    if (texts.length > this.rows[row]!.cells.length) throw new LineRefused(edit, 'too-many-cells')
    const there = this.added.get(row)
    if (there) there.push(texts)
    else this.added.set(row, [texts])
  }

  remove(edit: number, cell: CellRecord): void {
    const row = this.rowOf(cell)
    const why = this.refusal(row)
    if (why) throw new LineRefused(edit, why)
    const { stream } = this.section
    const objects = this.rows[row]!.cells.some(({ paragraphs }) =>
      paragraphs.some((paragraph) => holdsObjects(stream, paragraph)),
    )
    if (objects) throw new LineRefused(edit, 'holds-objects')
    this.removed.set(row, edit)
  }

  /** All cells of the row a cell is in */
  cellsBeside(cell: CellRecord): readonly CellRecord[] {
    return this.rows[this.rowOf(cell)]!.cells
  }

  /** The units of the rows that go, from one number up to another */
  removedUnits(): { from: number; to: number }[] {
    return [...this.removed.keys()].map((row) => {
      const { cells } = this.rows[row]!
      return { from: cells[0]!.units.from, to: cells.at(-1)!.units.to }
    })
  }

  finish(): void {
    const { section, control, record, removed } = this
    const rows = this.rows.flatMap((_, origin): NewRow[] => [
      ...(removed.has(origin) ? [] : [{ origin }]),
      ...(this.added.get(origin) ?? []).map((texts) => ({ origin, texts })),
    ])
    if (rows.length === 0) throw new LineRefused(Math.max(...removed.values()), 'last-row')
    let height = section.content(control).readUInt32LE(TABLE_HEIGHT)
    for (const row of removed.keys()) {
      const { cells, height: own } = this.rows[row]!
      section.drop(cells[0]!.head.index, this.endOfRow(row))
      height -= own
    }
    rows.forEach(({ origin, texts }, address) => {
      const { cells, height: own } = this.rows[origin]!
      if (texts) {
        const bytes = cells.map((cell, n) => this.cellLike(cell, address, texts[n] ?? ''))
        const { level } = cells[0]!.head
        section.insert(this.endOfRow(origin), level, true, Buffer.concat(bytes))
        height += own
      } else if (address !== origin) {
        for (const { head } of cells) section.content(head).writeUInt16LE(address, CELL_ROW)
      }
    })
    section.content(control).writeUInt32LE(Math.max(0, height), TABLE_HEIGHT)
    section.replace(record!, this.counted(section.content(record!), rows))
    section.forgetLinesAround(record!)
  }

  private endOfRow(row: number): number {
    return this.section.endOf(this.rows[row]!.cells.at(-1)!.paragraphs.at(-1)!)
  }

  /** A cell that looks like another one: its size, margins, border and protection */
  private cellLike({ head, paragraphs }: CellRecord, address: number, text: string): Buffer {
    const { data } = this.section.stream
    const own = Buffer.from(data.subarray(head.body, Math.min(head.end, head.body + CELL_END)))
    own.writeUInt16LE(1, 0)
    own.writeUInt16LE(own.readUInt16LE(CELL_FLAGS) & ~(IS_HEADING | IS_ACTIVE), CELL_FLAGS)
    own.writeUInt16LE(address, CELL_ROW)
    if (own.length > CELL_WIDTH_END) own.fill(0, CELL_WIDTH_END)
    const paragraph = this.section.paragraphLike(paragraphs[0]!, text, { isLast: true })
    return Buffer.concat([packedRecord(head, own), paragraph])
  }

  /** The record of the table with these rows */
  private counted(was: Buffer, rows: readonly NewRow[]): Buffer {
    const afterSizes = ROW_SIZES + this.rows.length * 2
    const head = Buffer.from(was.subarray(0, ROW_SIZES))
    head.writeUInt16LE(rows.length, ROW_COUNT)
    const sizes = Buffer.alloc(rows.length * 2)
    rows.forEach(({ origin }, n) => {
      sizes.writeUInt16LE(this.rows[origin]!.cells.length, n * 2)
    })
    // the border of the table, and the number of its zones, which older files do not have
    const zonesAt = afterSizes + 4
    if (was.length < zonesAt) return Buffer.concat([head, sizes, was.subarray(afterSizes)])
    const count = was.readUInt16LE(afterSizes + 2)
    const zonesEnd = Math.min(was.length, zonesAt + count * ZONE_SIZE)
    const zones: Buffer[] = []
    for (let at = zonesAt; at + ZONE_SIZE <= zonesEnd; at += ZONE_SIZE) {
      const zone = this.movedZone(was.subarray(at, at + ZONE_SIZE), rows)
      if (zone) zones.push(zone)
    }
    const counts = Buffer.from(was.subarray(afterSizes, zonesAt))
    counts.writeUInt16LE(zones.length, 2)
    return Buffer.concat([head, sizes, counts, ...zones, was.subarray(zonesEnd)])
  }

  /** A new row is in a zone between two rows of it, not after its last one */
  private movedZone(was: Buffer, rows: readonly NewRow[]): Buffer | null {
    const [first, last] = [was.readUInt16LE(0), was.readUInt16LE(4)]
    const inside = rows.flatMap(({ origin, texts }, address) => {
      const isBefore = origin < last || this.removed.has(origin)
      return first <= origin && origin <= last && (!texts || isBefore) ? [address] : []
    })
    if (inside.length === 0) return null
    const zone = Buffer.from(was)
    zone.writeUInt16LE(inside[0]!, 0)
    zone.writeUInt16LE(inside.at(-1)!, 4)
    return zone
  }
}
