/**
 * The table tools: what the Table Design and Table Layout tabs show of the table picked, what they do
 * to it, and the dialogs they open. App hands `ribbon` to the ribbon and draws `dialogs`.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { TableBorderPreset } from '@genoffice/pptx-engine'
import type { TableStylePatch } from '../shared/ipc'
import type { ThemeColorPick } from '@genoffice/ui'
import type { ActionCtx } from './action-context'
import { CellMarginsDialog, SplitCellsDialog } from './components/TableDialogs'
import {
  canMerge,
  deleteLines,
  deleteTable,
  distributeLines,
  formatCells,
  insertLines,
  mergeCells,
  selectLines,
  setCellMargins,
  setLineSize,
  setTableSize,
  setTableStyle,
  sizesOf,
  splitCells,
  type CellMargins,
} from './table-commands'
import { cellMarginsOf, marginPresetOf, type MarginPreset } from './table-margins'
import { cellsOf, tableTarget, type Axis, type TableTarget } from './table-target'

/** What the border commands draw with. No color of its own: the text color of the theme. */
export interface TablePen {
  color: string | null
  /** the color of the theme it is, which the lines then follow */
  theme?: ThemeColorPick | undefined
  widthPt: number
  /** a:prstDash val; 'none' = no line */
  dash: string
}

/** What the two tabs need of all this */
export interface TableRibbon {
  /** the table and the cells picked; null without one */
  target: TableTarget | null
  slideIndex: number
  sizes: ReturnType<typeof sizesOf> | null
  /** the preset every cell picked has its margins by */
  margins: MarginPreset | null
  canMerge: boolean
  gridlines: boolean
  toggleGridlines: () => void
  lockRatio: boolean
  setLockRatio: (on: boolean) => void
  pen: TablePen
  setPen: (patch: Partial<TablePen>) => void
  /** what the two split buttons do again: the last color, the last command */
  shade: string
  shadeTheme: ThemeColorPick | undefined
  borders: TableBorderPreset
  setStyle: (patch: TableStylePatch) => void
  shadeCells: (color: string, theme?: ThemeColorPick) => void
  drawBorders: (preset: TableBorderPreset) => void
  select: (what: Axis | 'table') => void
  insert: (side: 'above' | 'below' | 'left' | 'right') => void
  remove: (what: Axis | 'table') => void
  merge: () => void
  openSplit: () => void
  /** `goOn`: the caret goes back into the cell typed in */
  setSize: (axis: Axis, emu: number, goOn: boolean) => void
  distribute: (axis: Axis) => void
  setTableSize: (side: 'w' | 'h', emu: number) => void
  setMargins: (margins: Partial<CellMargins> | null) => void
  openMargins: () => void
}

const GRIDLINES_KEY = 'ai-slides-table-gridlines'
const FIRST_SHADE = '#D6E4F0'

type Dialog =
  { kind: 'split' } | { kind: 'margins'; initial: Record<keyof CellMargins, number | null> }

export function useTableTools({
  ctxRef,
  view,
}: {
  ctxRef: { current: ActionCtx }
  /** what of the context the tabs are read from, as this render has it */
  view: Pick<ActionCtx, 'slide' | 'current' | 'selectedIds' | 'tableSelection' | 'editingCell'>
}): { ribbon: TableRibbon; dialogs: ReactNode } {
  const { slide, current, selectedIds, tableSelection, editingCell } = view
  const [pen, setPen] = useState<TablePen>({ color: null, widthPt: 1, dash: 'solid' })
  const [shade, setShade] = useState<{ color: string; theme?: ThemeColorPick | undefined }>({
    color: FIRST_SHADE,
  })
  const [borders, setBorders] = useState<TableBorderPreset>('all')
  const [lockRatio, setLockRatio] = useState(false)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  // on unless it was turned off, as in PowerPoint
  const [gridlines, setGridlines] = useState(() => localStorage.getItem(GRIDLINES_KEY) !== '0')
  const getCtx = () => ctxRef.current

  const read = useMemo(() => {
    const target = tableTarget({ slide, selectedIds, tableSelection, editingCell })
    if (!target || !slide) return { target: null, sizes: null, margins: null, canMerge: false }
    const picked = cellsOf(target)
    const cells = target.table.cells.filter((c) =>
      picked.some((at) => at.row === c.row && at.col === c.col),
    )
    return {
      target,
      sizes: sizesOf(target, slide.scale),
      margins: marginPresetOf(cells, slide.scale),
      canMerge: canMerge(target),
      cells,
    }
  }, [slide, selectedIds, tableSelection, editingCell])
  const none = !read.target
  useEffect(() => {
    if (none) setLockRatio(false)
  }, [none])

  const ribbon: TableRibbon = {
    target: read.target,
    slideIndex: current,
    sizes: read.sizes,
    margins: read.margins,
    canMerge: read.canMerge,
    gridlines,
    toggleGridlines: () => {
      localStorage.setItem(GRIDLINES_KEY, gridlines ? '0' : '1')
      setGridlines(!gridlines)
    },
    lockRatio,
    setLockRatio,
    pen,
    setPen: (patch) => setPen((was) => ({ ...was, ...patch })),
    shade: shade.color,
    shadeTheme: shade.theme,
    borders,
    setStyle: (patch) => void setTableStyle(getCtx, patch),
    shadeCells: (color, theme) => {
      if (color !== 'none') setShade({ color, theme })
      void formatCells(getCtx, theme ? { shadingScheme: theme } : { shadingColor: color })
    },
    drawBorders: (preset) => {
      setBorders(preset)
      void formatCells(getCtx, {
        borderPreset: preset,
        borderWidthPt: pen.widthPt,
        borderDash: pen.dash,
        ...(pen.theme ? { borderScheme: pen.theme } : pen.color ? { borderColor: pen.color } : {}),
        borderToggle: true,
      })
    },
    select: (what) => void selectLines(getCtx, what),
    insert: (side) => void insertLines(getCtx, side),
    remove: (what) => void (what === 'table' ? deleteTable(getCtx) : deleteLines(getCtx, what)),
    merge: () => void mergeCells(getCtx),
    openSplit: () => setDialog({ kind: 'split' }),
    setSize: (axis, emu, goOn) => void setLineSize(getCtx, axis, emu, goOn),
    distribute: (axis) => void distributeLines(getCtx, axis),
    setTableSize: (side, emu) => void setTableSize(getCtx, side, emu, lockRatio),
    setMargins: (margins) => void setCellMargins(getCtx, margins),
    openMargins: () =>
      setDialog({
        kind: 'margins',
        initial: cellMarginsOf(read.cells ?? [], slide?.scale ?? 1),
      }),
  }

  const close = () => setDialog(null)
  const dialogs =
    dialog?.kind === 'split' ? (
      <SplitCellsDialog
        onClose={close}
        onApply={(cols, rows) => {
          close()
          void splitCells(getCtx, cols, rows)
        }}
      />
    ) : dialog?.kind === 'margins' ? (
      <CellMarginsDialog
        initial={dialog.initial}
        onClose={close}
        onApply={(margins) => {
          close()
          void setCellMargins(getCtx, margins)
        }}
      />
    ) : null

  return { ribbon, dialogs }
}
