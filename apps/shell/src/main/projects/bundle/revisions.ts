import { lstat } from 'node:fs/promises'
import type { ProjectId } from '@genoffice/project-store'
import type { DocumentRefusal, TakeLeftResult } from '@genoffice/project-store/bundle-api'
import type { CannotChange, WaitsForDocument, WorkStop } from '@genoffice/project-store/work-api'
import type { AlignerDeps } from './aligner'
import { hasChanged, type Landing, type StoredLeft, type StoredRun } from './copy-records'
import { readWithHash, type CopyStore } from './copies'
import type { DocumentWriter, Replaced } from './document-write'
import { extOf } from './documents'
import { bundlePath } from './file'
import { samePath } from '../paths'
import { followKept } from './kept-places'
import type { AlignMarks } from './marks'
import type { Reviser } from './revise/reviser'
import type { Change, LeftChange, Revised } from './revise/types'
import { isRevisable } from './revise/view'
import { wasWritten } from './was-written'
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
  /** Folder-relative */
  path: string
  /** Names the work: whatever it asks for is put in once, however often it is asked for */
  workId: string
  /** The bytes the numbers of the changes belong to */
  base: Uint8Array
  changes: readonly Change[]
  /** What the person reads above the changed places */
  summary: string
  /** Settled before the document or what is kept beside it gets any of the new text */
  beforeWrite?(): Promise<void>
}

/** Nothing was written, but for a `done` whose two hashes differ */
export type Landed =
  | {
      status: 'done'
      /** Where the document is now, folder-relative */
      path: string
      made: number
      /** Places the person had changed meanwhile */
      left: number
      /** Which version it was, and which one was written; the same when nothing was */
      beforeHash: string
      afterHash: string
      /** An open tab still shows the text of before */
      reopen?: 'stuck'
    }
  /** To be asked again once the document is free */
  | { status: 'wait'; for: WaitsForDocument }
  /** `cannot`: it was possible when the work began */
  | { status: 'stop'; stop: WorkStop | { why: 'cannot'; cannot: CannotChange } }

type Project = { id: ProjectId; root: string }
type Answer<T> = { answer: T }
type Written = { run: StoredRun; hash: string }

/** A document that is saved again and again is one another program works on */
const TRIES = 3
const NOTHING_SHARED = { shared: [], kept: [], linked: [] }

const refusedFor = (why: TakeRefusal): Answer<TakeLeftResult> => ({
  answer: { status: 'refused', why },
})
type TakeRefusal = Extract<TakeLeftResult, { status: 'refused' }>['why']

const failed = (detail: string): Landed => ({
  status: 'stop',
  stop: { why: 'failed', reason: 'build', detail },
})
const cannot = (why: CannotChange): Landed => ({
  status: 'stop',
  stop: { why: 'cannot', cannot: why },
})
const GONE: Landed = { status: 'stop', stop: { why: 'gone' } }

export class Revisions {
  constructor(
    private readonly deps: RevisionDeps,
    private readonly parts: RevisionParts,
  ) {}

  // ────────────────────────── before the work ──────────────────────────

  /**
   * Why a document cannot be changed or copied however long one waits, or null. One whose role
   * nobody decided may be: it becomes one the person makes before the work begins. `root` is the
   * folder of a project
   */
  async mayChange(root: string, path: string, how: 'edit' | 'copy'): Promise<CannotChange | null> {
    const { platform } = this.deps
    const project = this.deps.projects().find((one) => samePath(one.root, root, platform))
    const document = project && (await this.documentAt(project.root, path))
    if (!document) return 'gone'
    const { relPath, path: at } = document
    if (how === 'edit' && (await this.deps.roleOf(project.id, relPath)) === 'reference') {
      return 'reference'
    }
    const ask: StandingAsk = { ...askOf(project, document), needsRole: false }
    const why = await (how === 'edit' ? standing : reaching)(this.deps, ask)
    const found = why && (await judged(at, why))
    if (found && 'why' in found) return found.why
    // `standing` looks at this, too, but only where it may write
    if (how === 'copy' && (await hasSecondName(at))) return 'linked-file'

    if (!isRevisable(document.ext)) return 'unsupported'
    const look = await this.deps.reader.look(document, NOTHING_SHARED)
    // another program holds it: that is looked at again before anything is written
    if (look.status === 'refused') return look.why === 'locked' ? null : look.why
    if (look.look.tracked) return 'tracked'
    return look.look.hides ? 'hides' : null
  }

  /** What a document has to be let go of before it can be changed, or null. Opens no document */
  async heldBy(projectId: ProjectId, path: string): Promise<WaitsForDocument | null> {
    const project = this.project(projectId)
    const document = project && (await this.documentAt(project.root, path))
    if (!document) return null
    const why = await standing(this.deps, { ...askOf(project, document), needsRole: false })
    const found = why && (await judged(document.path, why))
    return found && 'waits' in found ? found.waits : null
  }

  // ────────────────────────── putting changes in ──────────────────────────

  /**
   * Puts the changes of some work into its document. It may be asked for again when the app was
   * gone before it could note the answer: what is in already is told and not put in twice, also
   * when the person edited, confirmed or took it back since.
   */
  async land(ask: LandAsk): Promise<Landed> {
    const { projectId, workId } = ask
    const { copies, writer } = this.parts
    for (let tries = 0; tries < TRIES; tries++) {
      const project = this.project(projectId)
      if (!project) return { status: 'stop', stop: { why: 'folder' } }
      const document = await this.documentAt(project.root, ask.path)
      if (!document) {
        const landing = await copies.landingOf(projectId, workId)
        return landing ? doneWith(landing, ask.path) : GONE
      }
      const landed = await writer.inTurn(document.path, () => this.landOnce(ask, project, document))
      if (landed) return landed
    }
    return { status: 'wait', for: 'held' }
  }

  /** Null: somebody saved the document meanwhile, and it is to be read again */
  private async landOnce(
    ask: LandAsk,
    project: Project,
    document: BundleDocument,
  ): Promise<Landed | null> {
    const { projectId, workId } = ask
    const { copies, marks, writer } = this.parts
    const { path } = document
    let written: Answer<Landed> | Written | null
    try {
      written = await writer.locked(path, () => this.write(ask, askOf(project, document)))
    } catch (error) {
      // only what comes before the write rejects
      this.deps.log('[bundle] a document could not be changed', error)
      return failed('the document could not be written')
    }
    if (!written) return null
    if ('answer' in written) return written.answer

    const { run, hash } = written
    const shown = await writer.showAnew(path, hash)
    const held =
      shown.stuck && !shown.overwritten && (await this.takeOut(project, document, written))
    // the text of a save is from before: nothing of this run is in the document
    const isIn = !shown.overwritten && !held
    await (isIn ? copies.finish(projectId, run) : copies.drop(projectId, run))
    marks.changed(path)
    if (held && held !== 'overwritten') return held
    if (!isIn) return null
    await followKept(this.deps, projectId, run.path, run.moved)
    const landing = await copies.landingOf(projectId, workId)
    return { ...doneWith(landing!, run.path), ...(shown.stuck && { reopen: 'stuck' as const }) }
  }

  /**
   * Somebody began to write in a tab when the changes were just in the file. It shows the text of
   * before, and its save would lose them: they are taken out again and wait for that save, as if
   * they had come a moment later. Null when nobody did
   */
  private async takeOut(
    project: Project,
    document: BundleDocument,
    { run, hash }: Written,
  ): Promise<Landed | 'overwritten' | null> {
    const { path } = document
    const why = await standing(this.deps, askOf(project, document))
    const before = why && (await this.parts.copies.bytesOf(project.id, run))
    if (!before) return null
    const put = await this.parts.writer.putBack(path, hash, before)
    if (put === 'failed') return null
    return put === 'ok' ? this.refusal(path, why) : 'overwritten'
  }

  /** What became of the work when it was put in before, after a crash was settled */
  private async before(
    { workId }: LandAsk,
    { projectId, root, document }: StandingAsk,
  ): Promise<Landed | null> {
    const { copies, marks } = this.parts
    const { relPath, path, ext } = document
    // a record that a crash left open is about the document as it still is
    if (await copies.isUnsettled(projectId, relPath)) {
      await marks.recordsOf(projectId, root, relPath)
    }
    const landing = await copies.landingOf(projectId, workId)
    if (!landing) return null
    const run = (await copies.runsOf(projectId, relPath)).find(({ id }) => id === landing.id)
    if (run?.ai?.guessed) {
      const now = await readWithHash(path)
      if (!now) return this.refusal(path, 'locked')
      const copy = await copies.bytesOf(projectId, run)
      const isIn = copy && (await wasWritten(this.deps.reviser, ext, run, copy, now.bytes))
      if (isIn === null) return failed('nobody can say whether the changes are in the document')
      if (!isIn) {
        await copies.drop(projectId, run)
        marks.changed(path)
        return null
      }
      await copies.confirmGuess(projectId, run)
    }
    return doneWith(landing, relPath)
  }

  /**
   * Inside the document's write lock. Null: it changed meanwhile, and is to be read again. The
   * record of a run that was written is finished by the caller
   */
  private async write(asked: LandAsk, ask: StandingAsk): Promise<Answer<Landed> | Written | null> {
    const { projectId, document } = ask
    const { path, relPath, ext } = document
    const before = await this.before(asked, ask)
    if (before) return { answer: before }
    const why = await standing(this.deps, ask)
    if (why) return { answer: await this.refusal(path, why) }
    const now = await readWithHash(path)
    if (!now) return { answer: await this.refusal(path, 'locked') }

    const { base, changes, summary, workId } = asked
    const revised = await this.deps.reviser.revise({ ext, base, now: now.bytes, changes })
    if (revised.status === 'refused') return { answer: await this.refusal(path, revised.why) }
    if (revised.status !== 'ok' && revised.status !== 'nothing') {
      this.logUnfit(revised)
      return { answer: failed('the changes do not fit the document') }
    }
    const isWritten = revised.status === 'ok'
    const left = revised.left.map(storedLeft)
    const hashes = { beforeHash: now.hash, afterHash: isWritten ? revised.afterHash : now.hash }
    if (!isWritten && left.length === 0) {
      return { answer: doneWith({ made: 0, left: 0, ...hashes }, relPath) }
    }

    await asked.beforeWrite?.()
    const { copies } = this.parts
    const run = await copies.begin(projectId, {
      path: relPath,
      before: now.bytes,
      ...hashes,
      shared: [],
      places: isWritten ? revised.made : [],
      moved: isWritten ? revised.moved : [],
      ai: { summary, work: workId, left },
    })
    if (!run) return { answer: failed('no copy of the document could be kept') }
    if (!isWritten) {
      await copies.finish(projectId, run)
      return { answer: doneWith({ made: 0, left: left.length, ...hashes }, relPath) }
    }
    const after = { bytes: revised.after, hash: revised.afterHash }
    const replaced = await this.parts.writer.replace(ask, now.hash, after)
    if (!replaced.written) {
      await this.letGo(projectId, run, replaced)
      if (replaced.why === 'changed-since') return null
      return { answer: await this.refusal(path, replaced.denied ? 'read-only' : replaced.why) }
    }
    return { run, hash: after.hash }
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
    const project = this.project(projectId)
    if (!project) return { status: 'missing' }
    const document = await this.documentAt(project.root, named)
    if (!document) return { status: 'refused', why: 'gone' }
    return this.parts.writer.inTurn(document.path, () =>
      this.takeOnce(askOf(project, document), runId, leftId),
    )
  }

  private async takeOnce(ask: StandingAsk, runId: string, leftId: string): Promise<TakeLeftResult> {
    const { copies, marks, writer } = this.parts
    const { projectId } = ask
    const { path, relPath } = ask.document
    let written: Answer<TakeLeftResult> | Written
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
  ): Promise<Answer<TakeLeftResult> | Written> {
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

  private project(projectId: ProjectId): Project | undefined {
    return this.deps.projects().find(({ id }) => id === projectId)
  }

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
    if (why === 'gone') return GONE
    if (why === 'not-made') return cannot('reference')
    if (why === 'tracked' || why === 'hides') return cannot(why)
    if (why === 'write-failed') return failed('the document could not be written')
    const found = await judged(path, why)
    return 'waits' in found ? { status: 'wait', for: found.waits } : cannot(found.why)
  }

  /** Never with the text of a document: a reason may name it */
  private logUnfit(revised: Exclude<Revised, { status: 'ok' | 'refused' }>): void {
    const what = revised.status === 'check-failed' ? revised.why : revised.status
    this.deps.log(`[bundle] the changes of a document did not pass: ${what}`)
  }
}

const hasSecondName = (path: string): Promise<boolean> =>
  lstat(path).then(
    ({ nlink }) => nlink > 1,
    () => false,
  )

const askOf = ({ id, root }: Project, document: BundleDocument): StandingAsk => ({
  projectId: id,
  root,
  document,
  needsRole: true,
})

const doneWith = (
  { made, left, beforeHash, afterHash }: Omit<Landing, 'id' | 'work' | 'at'>,
  path: string,
): Extract<Landed, { status: 'done' }> => ({
  status: 'done',
  path,
  made,
  left,
  beforeHash,
  afterHash,
})

const storedLeft = ({ take, ...left }: LeftChange, n: number): StoredLeft => ({
  ...left,
  id: String(n + 1),
  ...(take && { take: { change: take, reads: left.now } }),
})
