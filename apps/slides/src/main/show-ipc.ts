/** The show's own settings in the file (Set Up Show, custom shows), and the ink a show leaves on its slides. */
import { ipcMain } from 'electron'
import { readCustomShows, readShowSetup } from '@genoffice/pptx-engine'
import type { TxnRequest, TxnResult } from '@genoffice/pptx-ops'
import { EMU_PER_PX_96 } from '@genoffice/pptx-render'
import type {
  AddInkOp,
  AddInkToSlidesOp,
  DeckShowSetup,
  InkPartOp,
  InkStrokeOp,
  ReplaceInkOp,
  StoredCustomShow,
} from '../shared/ipc'
import { markMetaDirty, rebuildSlide, sessions, type Session } from './session-state'

type OpInput = TxnRequest['ops'][number]
type Txn = (session: Session, req: TxnRequest) => TxnResult | null

const pngBytes = (base64: string): Uint8Array => new Uint8Array(Buffer.from(base64, 'base64'))

/** Editor px of a slide `fitWidthPx` wide, as the file's EMU */
const emuOf = (session: Session, fitWidthPx: number) => {
  const scale = fitWidthPx / (session.opened.deck.size.cx / EMU_PER_PX_96)
  return (px: number) => Math.round((px / scale) * EMU_PER_PX_96)
}

export function registerShowIpc(sessionTxn: Txn): void {
  ipcMain.handle('slides:get-show-setup', (e): DeckShowSetup | null => {
    const session = sessions.get(e.sender.id)
    if (!session) return null
    const { penColor, laserColor, mediaControls, ...rest } = readShowSetup(session.opened)
    return {
      ...rest,
      penColor: penColor ?? null,
      laserColor: laserColor ?? null,
      mediaControls: mediaControls ?? true,
    }
  })

  ipcMain.handle('slides:set-show-setup', (e, setup: DeckShowSetup): boolean => {
    const session = sessions.get(e.sender.id)
    if (!session || !sessionTxn(session, { ops: [{ op: 'setShowSetup', setup }] })) return false
    markMetaDirty(session)
    return true
  })

  ipcMain.handle('slides:get-custom-shows', (e): StoredCustomShow[] => {
    const session = sessions.get(e.sender.id)
    return session ? readCustomShows(session.opened) : []
  })

  ipcMain.handle('slides:set-custom-shows', (e, shows: StoredCustomShow[]): boolean => {
    const session = sessions.get(e.sender.id)
    if (!session || !sessionTxn(session, { ops: [{ op: 'setCustomShows', shows }] })) return false
    markMetaDirty(session)
    return true
  })

  // A show's ink: an ink object a tool for each slide drawn on, all in one undo step
  const inkPart = (
    session: Session,
    slide: number,
    fitWidthPx: number,
    ink: InkPartOp,
  ): OpInput => {
    const toEmu = emuOf(session, fitWidthPx)
    return {
      op: 'addInk',
      target: { slide },
      strokes: ink.strokes.map((s) => ({ ...s, points: s.points.map(toEmu) })),
      picture: pngBytes(ink.base64),
    }
  }

  ipcMain.handle('slides:add-ink-to-slides', (e, op: AddInkToSlidesOp) => {
    const session = sessions.get(e.sender.id)
    if (!session) return null
    const { slides } = session.opened.deck
    const ops = op.slides
      .filter((s) => slides[s.slideIndex] && s.ink.strokes.length)
      .map((s) => inkPart(session, s.slideIndex, op.fitWidthPx, s.ink))
    if (!ops.length || !sessionTxn(session, { ops })) return null
    session.fitWidthPx = op.fitWidthPx
    return slides.map((_, i) => rebuildSlide(session, i))
  })

  // An eraser that takes part of a stroke: the ink it touched gives way to what is left of it
  const inkPicture = (
    session: Session,
    slide: number,
    fitWidthPx: number,
    ink: Omit<AddInkOp, 'slideIndex' | 'fitWidthPx'>,
    seq: number,
  ): OpInput => {
    const toEmu = emuOf(session, fitWidthPx)
    return {
      op: 'addPicture',
      target: { slide },
      bytes: pngBytes(ink.base64),
      ext: 'png',
      offset: {
        x: toEmu(ink.xPx),
        y: toEmu(ink.yPx),
        cx: Math.max(1, toEmu(ink.wPx)),
        cy: Math.max(1, toEmu(ink.hPx)),
      },
      name: `aislides-ink ${Date.now().toString(36)}${seq.toString(36)}`,
      descr: ink.payload,
    }
  }
  const inkStroke = (
    session: Session,
    slide: number,
    fitWidthPx: number,
    { base64, points, ...ink }: InkStrokeOp,
  ): OpInput => ({
    op: 'addInk',
    target: { slide },
    ...ink,
    points: points.map(emuOf(session, fitWidthPx)),
    picture: pngBytes(base64),
  })

  ipcMain.handle('slides:replace-ink', (e, op: ReplaceInkOp) => {
    const session = sessions.get(e.sender.id)
    const { slideIndex, fitWidthPx } = op
    if (!session?.opened.deck.slides[slideIndex] || !op.remove.length) return null
    const r = sessionTxn(session, {
      ops: [
        ...op.remove.map((el) => ({ op: 'deleteElement', target: { slide: slideIndex, el } })),
        ...op.add.map((ink, i) => inkPicture(session, slideIndex, fitWidthPx, ink, i)),
        ...(op.strokes ?? []).map((ink) => inkStroke(session, slideIndex, fitWidthPx, ink)),
      ],
    })
    if (!r) return null
    session.fitWidthPx = fitWidthPx
    return rebuildSlide(session, slideIndex)
  })
}
