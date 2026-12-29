/**
 * Changes a document as an AI asked for it, in memory and without a document engine: texts
 * and lines, never the look of them. What a person did to the file since the AI read it stays
 * as it is; a change that would touch it is told as left.
 */
import { createHash } from 'node:crypto'
import { LineRefused } from '../files/lines/types'
import { owned } from '../rewrite'
import { madeBy } from './made'
import { leftOf, placeSteps } from './place'
import { CANNOT_WRITE, REFUSALS, stepsOf, type Step } from './steps'
import type { LeftChange, Revised, ReviseInput } from './types'
import { openDocument, type OpenDocument } from './view'
import { lineSteps, NotProven, writeSteps, type Written } from './write'

/** After so many changes a file does not take, the file is what is wrong */
const MOST_TRIES = 60

interface Refused {
  step: Step
  /** For the AI */
  reason: string
}

/** Writes the steps a file takes, and finds out which ones it does not */
class Writing {
  readonly refused: Refused[] = []
  /** Steps that could be written only together with the words beside them */
  private readonly whole = new Set<Step>()

  constructor(
    private readonly document: OpenDocument,
    public steps: readonly Step[],
  ) {}

  write(): Written | null {
    for (let tries = 0; this.steps.length > 0; tries++) {
      try {
        return writeSteps(this.document, this.steps, this.whole)
      } catch (error) {
        if (error instanceof NotProven || tries >= MOST_TRIES) throw error
        this.give(this.failing(error))
      }
    }
    return null
  }

  private give({ step, reason }: Refused): void {
    if (step.kind === 'text' && !this.whole.has(step)) {
      this.whole.add(step)
      return
    }
    this.refused.push({ step, reason })
    this.steps = this.steps.filter((other) => other !== step)
  }

  /** A format names a line it cannot add or remove, but no text it cannot write */
  private failing(error: unknown): Refused {
    if (error instanceof LineRefused) {
      const step = lineSteps(this.steps)[error.edit]
      if (step) return { step, reason: REFUSALS[error.why] }
    }
    // the shortest beginning that cannot be written ends with it
    let [fits, fails] = [0, this.steps.length]
    while (fails - fits > 1) {
      const middle = (fits + fails) >> 1
      try {
        writeSteps(this.document, this.steps.slice(0, middle), this.whole)
        fits = middle
      } catch (other) {
        if (other instanceof NotProven) throw other
        fails = middle
      }
    }
    return { step: this.steps[fails - 1]!, reason: CANNOT_WRITE }
  }
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

export async function revise({ ext, base, now, changes }: ReviseInput): Promise<Revised> {
  const was = await openDocument(ext, base)
  if ('refused' in was) return { status: 'refused', why: was.refused }
  const isSame = Buffer.compare(base, now) === 0
  const document = isSame ? was : await openDocument(ext, now)
  if ('refused' in document) return { status: 'refused', why: document.refused }

  const { steps, wrong } = stepsOf(was, changes)
  if (wrong.length > 0) return { status: 'invalid', why: wrong }
  try {
    const placed = isSame ? { steps, left: [] } : placeSteps(was, document, steps)
    const writing = new Writing(document, placed.steps)
    const written = writing.write()
    const { refused } = writing
    if (isSame && refused.length > 0) {
      const why = refused.map(({ step: { change }, reason }) => ({ change, reason }))
      return { status: 'invalid', why: why.sort((a, b) => a.change - b.change) }
    }
    // the AI is not there any more to ask for something else
    const left: LeftChange[] = [
      ...placed.left,
      ...refused.map(({ step }) => leftOf(document, step, step.line)),
    ]
    if (!written) return { status: 'nothing', left }
    const after = owned(written.bytes)
    return {
      status: 'ok',
      after,
      afterHash: sha256(after),
      ...madeBy(document, writing.steps, written),
      left,
    }
  } catch (error) {
    return { status: 'check-failed', why: error instanceof Error ? error.message : String(error) }
  }
}
