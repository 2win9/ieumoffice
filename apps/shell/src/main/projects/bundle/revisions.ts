import type { ProjectId } from '@genoffice/project-store'
import type { DocumentRefusal, TakeLeftResult } from '@genoffice/project-store/bundle-api'
import type { CannotChange, WaitsForDocument } from '@genoffice/project-store/work-api'
import type { AlignerDeps } from './aligner'
import { hasChanged, type StoredLeft, type StoredRun } from './copy-records'
import { hashOfBytes, readWithHash, type CopyStore } from './copies'
import type { DocumentWriter, Replaced } from './document-write'
import { extOf } from './documents'
import { bundlePath } from './file'
import { followKept } from './kept-places'
import type { AlignMarks } from './marks'
import type { Reviser } from './revise/reviser'
import type { Change, LeftChange, Revised } from './revise/types'
import { isRevisable } from './revise/view'
import { judged, pathOnDisk, reaching, standing, type StandingAsk } from './standing'
import type { BundleDocument } from './types'

/**
 * Puts what an AI was asked to change into a document of a project, after the person started
 * that work. Whatever was found out before, all of it is looked at again right before the
 * write: whose document it is, whether it hides or tracks something, who has it open, and what
 * the person wrote into it since the AI read it.
 */

export interface RevisionDeps extends AlignerDeps {
  reviser: Reviser
}

export interface RevisionParts {
  copies: CopyStore
  writer: DocumentWriter
  marks: AlignMarks
}

export interface LandAsk {
  projectId: ProjectId
  /** Canonical folder of the project */
  root: string
  relPath: string
  /** The bytes the numbers of the changes belong to */
  base: Uint8Array
  changes: readonly Change[]
  /** What the person reads above the changed places */
  summary: string
}

export interface FileRead {
  hash: string
  bytes: Uint8Array
}

/** Nothing was written, but for `done` */
export type Landed =
  | {
      status: 'done'
      run: string
      made: number
      left: number
      /** The file right before and as it was written; absent when that was before a restart */
      read?: { before: FileRead; after: FileRead }
      /** An open tab still shows the text of before */
      reopen?: 'stuck'
    }
  /** `left`: more than 0 when the person changed every place meanwhile */
  | { status: 'nothing'; left: number }
  /** To be asked again once the document is free */
  | { status: 'wait'; for: WaitsForDocument }
  | { status: 'refused'; why: CannotChange }
  | {
      status: 'failed'
      /**
       * `unsure`: the app was gone while it wrote, and the document was edited since. The run is
       * among the changes, and has to be confirmed before this can be put in again
       */
      why: 'no-copy' | 'write-failed' | 'check-failed' | 'unsure'
    }

type Answer<T> = { answer: T }
type Written = {
  run: StoredRun
  hash: string
  read: { before: FileRead; after: FileRead }
}

/** A document that is saved again and again is one another program works on */
const TRIES = 3
const NOTHING_SHARED = { shared: [], kept: [], linked: [] }

const refusedFor = (why: TakeRefusal): Answer<TakeLeftResult> => ({
  answer: { status: 'refused', why },
})
type TakeRefusal = Extract<TakeLeftResult, { status: 'refused' }>['why']

/** Names the bytes and what was to be changed in them */
async function keyOf(base: Uint8Array, changes: readonly Change[]): Promise<string> {
  const text = `${await hashOfBytes(base)} ${JSON.stringify(changes)}`
  return hashOfBytes(Buffer.from(text, 'utf8'))
}

export class Revisions {
  constructor(
    private readonly deps: RevisionDeps,
    private readonly parts: RevisionParts,
  ) {}

  // ────────────────────────── before the work ──────────────────────────

  /** Why a document cannot be changed or copied however long one waits, or null */
  async mayChange(
    projectId: ProjectId,
    root: string,
    relPath: string,
    how: 'edit' | 'copy',
  ): Promise<CannotChange | null> {
    const document = await this.documentAt(root, relPath)
    if (!document) return 'gone'
    const ask: StandingAsk = { projectId, root, document, needsRole: how === 'edit' }
    const why = await (how === 'edit' ? standing : reaching)(this.deps, ask)
    const found = why && (await judged(document.path, why))
    if (found && 'why' in found) return found.why === 'not-made' ? 'reference' : found.why

    if (!isRevisable(document.ext)) return 'unsupported'
    const look = await this.deps.reader.look(document, NOTHING_SHARED)
    // another program holds it: that is looked at again before anything is written
    if (look.status === 'refused') return look.why === 'locked' ? null : look.why
    if (look.look.tracked) return 'tracked'
    return look.look.hides ? 'hides' : null
  }

  /** What a document has to be let go of before it can be changed, or null. Opens no document */
  async heldBy(
    projectId: ProjectId,
    root: string,
    relPath: string,
  ): Promise<WaitsForDocument | null> {
    const document = await this.documentAt(root, relPath)
    if (!document) return null
    const why = await standing(this.deps, { projectId, root, document, needsRole: true })
    const found = why && (await judged(document.path, why))
    return found && 'waits' in found ? found.waits : null
  }

  // ────────────────────────── putting changes in ──────────────────────────

  async land(ask: LandAsk): Promise<Landed> {
    const { projectId, root, relPath } = ask
    const { copies, marks, writer } = this.parts
    const key = await keyOf(ask.base, ask.changes)
    for (let tries = 0; tries < TRIES; tries++) {
      const document = await this.documentAt(root, relPath)
      if (!document) return { status: 'refused', why: 'gone' }
      const { path } = document
      let written: Answer<Landed> | Written | null
      try {
        written = await writer.locked(path, () => this.write(ask, document, key))
      } catch (error) {
        // only what comes before the write rejects
        this.deps.log('[bundle] a document could not be changed', error)
        return { status: 'failed', why: 'write-failed' }
      }
      if (!written) continue
      if ('answer' in written) return written.answer

      const { run, hash, read } = written
      const shown = await writer.showAnew(path, hash)
      // the text of that save is from before: nothing of this run is in the document
      if (shown.overwritten) await copies.drop(projectId, run)
      marks.changed(path)
      if (shown.overwritten) continue
      await followKept(this.deps, projectId, document.relPath, run.moved)
      const reopen = shown.stuck && { reopen: 'stuck' as const }
      return { ...doneWith(run), status: 'done', read, ...reopen }
    }
    return { status: 'wait', for: 'held' }
  }

  /**
   * What became of these changes when the app was gone while it put them in, or null when they
   * are not in the document. To be asked after a start, before the person can confirm them.
   */
  async landed({
    projectId,
    root,
    relPath,
    base,
    changes,
  }: Omit<LandAsk, 'summary'>): Promise<Landed | null> {
    const document = await this.documentAt(root, relPath)
    return document && this.known(projectId, root, document, await keyOf(base, changes))
  }

  private async known(
    projectId: ProjectId,
    root: string,
    { relPath }: BundleDocument,
    key: string,
  ): Promise<Landed | null> {
    const { copies, marks } = this.parts
    // a record that a crash left open is about the document as it still is
    if (await copies.isUnsettled(projectId, relPath))
      await marks.recordsOf(projectId, root, relPath)
    const run = (await copies.runsOf(projectId, relPath)).find(({ ai }) => ai?.key === key)
    if (!run) return null
    if (run.ai!.guessed) return { status: 'failed', why: 'unsure' }
    return hasChanged(run)
      ? { status: 'done', ...doneWith(run) }
      : { status: 'nothing', left: run.ai!.left.length }
  }

  /** Inside the document's write lock. Null: it changed meanwhile, and is to be read again */
  private async write(
    { projectId, root, base, changes, summary }: LandAsk,
    document: BundleDocument,
    key: string,
  ): Promise<Answer<Landed> | Written | null> {
    const { path, relPath, ext } = document
    const ask: StandingAsk = { projectId, root, document, needsRole: true }
    const why = await standing(this.deps, ask)
    if (why) return { answer: await this.refusal(path, why) }
    const known = await this.known(projectId, root, document, key)
    if (known) return { answer: known }
    const now = await readWithHash(path)
    if (!now) return { answer: await this.refusal(path, 'locked') }

    const revised = await this.deps.reviser.revise({ ext, base, now: now.bytes, changes })
    if (revised.status === 'refused') return { answer: await this.refusal(path, revised.why) }
    if (revised.status !== 'ok' && revised.status !== 'nothing') {
      this.logUnfit(revised)
      return { answer: { status: 'failed', why: 'check-failed' } }
    }
    const isWritten = revised.status === 'ok'
    const left = revised.left.map(storedLeft)
    if (!isWritten && left.length === 0) return { answer: { status: 'nothing', left: 0 } }

    const { copies } = this.parts
    const run = await copies.begin(projectId, {
      path: relPath,
      before: now.bytes,
      beforeHash: now.hash,
      afterHash: isWritten ? revised.afterHash : now.hash,
      shared: [],
      places: isWritten ? revised.made : [],
      moved: isWritten ? revised.moved : [],
      ai: { summary, key, left },
    })
    if (!run) return { answer: { status: 'failed', why: 'no-copy' } }
    if (!isWritten) {
      await copies.finish(projectId, run)
      return { answer: { status: 'nothing', left: left.length } }
    }
    const after = { bytes: revised.after, hash: revised.afterHash }
    const replaced = await this.parts.writer.replace(ask, now.hash, after)
    if (!replaced.written) {
      await this.letGo(projectId, run, replaced)
      if (replaced.why === 'changed-since') return null
      return { answer: await this.refusal(path, replaced.denied ? 'read-only' : replaced.why) }
    }
    await copies.finish(projectId, run)
    return { run, hash: after.hash, read: { before: now, after } }
  }

  // ────────────────────────── a place that was left ──────────────────────────

  /**
   * Puts one text in where the person's own stayed, while the place reads as the person was
   * shown. It belongs to the run that left it, unless something else changed the document since.
   */
  async takeLeft(
    projectId: ProjectId,
    named: string,
    runId: string,
    leftId: string,
  ): Promise<TakeLeftResult> {
    const root = this.deps.projects().find(({ id }) => id === projectId)?.root
    if (root === undefined) return { status: 'missing' }
    const document = await this.documentAt(root, named)
    if (!document) return { status: 'refused', why: 'gone' }
    const { copies, marks, writer } = this.parts
    const { path, relPath } = document
    const ask: StandingAsk = { projectId, root, document, needsRole: true }
    let written: Answer<TakeLeftResult> | Omit<Written, 'read'>
    try {
      written = await writer.locked(path, () => this.writeLeft(ask, runId, leftId))
    } catch (error) {
      this.deps.log('[bundle] a place could not be changed', error)
      return { status: 'refused', why: 'write-failed' }
    }
    if ('answer' in written) return written.answer
    const { run, hash } = written
    const shown = await writer.showAnew(path, hash)
    await (shown.overwritten ? copies.drop(projectId, run) : copies.finish(projectId, run))
    marks.changed(path)
    if (shown.overwritten) return { status: 'refused', why: 'changed-since' }
    await followKept(this.deps, projectId, relPath, run.moved)
    return { status: 'ok', ...(shown.stuck && { reopen: 'stuck' as const }) }
  }

  /** Inside the document's write lock. The record of the new run is finished by the caller */
  private async writeLeft(
    ask: StandingAsk,
    runId: string,
    leftId: string,
  ): Promise<Answer<TakeLeftResult> | Omit<Written, 'read'>> {
    const { projectId, root, document } = ask
    const { path, relPath, ext } = document
    const { copies, marks, writer } = this.parts
    const why = await standing(this.deps, ask)
    if (why) return refusedFor(why)
    const { runs } = await marks.recordsOf(projectId, root, relPath)
    const index = runs.findIndex(({ id }) => id === runId)
    const from = runs[index]
    const left = from?.ai?.left.find(({ id }) => id === leftId)
    if (!from || !left?.take) return { answer: { status: 'nothing' } }
    const copy = await copies.bytesOf(projectId, from)
    if (!copy) return refusedFor('no-copy')
    const now = await readWithHash(path)
    if (!now) return refusedFor('locked')

    const taken = await this.taken(ext, copy, now.bytes, { ...left, take: left.take })
    if ('reads' in taken) {
      await copies.changeLeft(projectId, from, leftId, taken.reads)
      return taken.reads ? refusedFor('changed-since') : { answer: { status: 'ok' } }
    }
    if (taken.status !== 'ok') {
      if (taken.status === 'refused') return refusedFor(taken.why)
      this.logUnfit(taken)
      return refusedFor('check-failed')
    }
    const run = await copies.begin(projectId, {
      path: relPath,
      before: now.bytes,
      beforeHash: now.hash,
      afterHash: taken.afterHash,
      shared: [],
      places: taken.made,
      moved: taken.moved,
      ai: { summary: from.ai!.summary, left: [] },
      takes: { run: runId, left: leftId, joins: !runs.slice(0, index).some(hasChanged) },
    })
    if (!run) return refusedFor('no-copy')
    const after = { bytes: taken.after, hash: taken.afterHash }
    const replaced = await writer.replace(ask, now.hash, after)
    if (!replaced.written) {
      await this.letGo(projectId, run, replaced)
      return refusedFor(replaced.why)
    }
    return { run, hash: after.hash }
  }

  /**
   * The document with a left text in it. `reads`: the place as it is now, when that is not what
   * the person was shown; null when it says what the AI wanted already.
   */
  private async taken(
    ext: string,
    copy: Uint8Array,
    now: Uint8Array,
    left: StoredLeft & { take: NonNullable<StoredLeft['take']> },
  ): Promise<Revised | { reads: StoredLeft | null }> {
    const { reviser } = this.deps
    const { take } = left
    const revised = await reviser.revise({ ext, base: copy, now, changes: [take.change] })
    if (revised.status === 'ok') {
      // it reads as it did then, which may not be what the person was shown last
      return left.now === take.reads ? revised : { reads: { ...left, now: take.reads } }
    }
    if (revised.status !== 'nothing') return revised
    const [found] = revised.left
    if (!found) return { reads: null }
    if (found.take && found.now === left.now) {
      return reviser.revise({ ext, base: now, now, changes: [found.take] })
    }
    const { take: _take, ...rest } = left
    const { where } = found
    return { reads: { ...rest, where, now: found.now, ...(found.take && { take }) } }
  }

  // ────────────────────────── what they share ──────────────────────────

  private async documentAt(root: string, named: string): Promise<BundleDocument | null> {
    const relPath = bundlePath(named)
    const path = relPath === null ? null : await pathOnDisk(root, relPath)
    return path === null ? null : { relPath: relPath!, path, ext: extOf(relPath!) }
  }

  private async letGo(
    projectId: ProjectId,
    run: StoredRun,
    { untouched }: Extract<Replaced, { written: false }>,
  ): Promise<void> {
    if (untouched) await this.parts.copies.drop(projectId, run)
    else this.parts.copies.leave(run)
  }

  private async refusal(path: string, why: DocumentRefusal | 'tracked' | 'hides'): Promise<Landed> {
    if (why === 'not-made') return { status: 'refused', why: 'reference' }
    if (why === 'tracked' || why === 'hides') return { status: 'refused', why }
    if (why === 'write-failed') return { status: 'failed', why }
    const found = await judged(path, why)
    return 'waits' in found
      ? { status: 'wait', for: found.waits }
      : { status: 'refused', why: found.why }
  }

  /** Never with the text of a document: a reason may name it */
  private logUnfit(revised: Exclude<Revised, { status: 'ok' | 'refused' }>): void {
    const what = revised.status === 'check-failed' ? revised.why : revised.status
    this.deps.log(`[bundle] the changes of a document did not pass: ${what}`)
  }
}

const doneWith = ({ id, places, ai }: StoredRun) => ({
  run: id,
  made: places.length,
  left: ai!.left.length,
})

const storedLeft = ({ take, ...left }: LeftChange, n: number): StoredLeft => ({
  ...left,
  id: String(n + 1),
  ...(take && { take: { change: take, reads: left.now } }),
})
