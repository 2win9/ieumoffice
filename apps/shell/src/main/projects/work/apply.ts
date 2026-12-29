import type { ProjectId } from '@genoffice/project-store'
import type { Change } from '../bundle/revise/types'
import type { Revisions } from '../bundle/revisions'
import { failedStop } from './stops'
import type { ApplyChanges, DocumentJob } from './types'

/** Puts the changes a run gathered into the document they are for, through the bundle's landing */

export interface ApplyDeps {
  revisions(): Pick<Revisions, 'land'>
  /** The bytes the changes belong to; null when they are not kept any more */
  baseOf(job: DocumentJob): Promise<Uint8Array | null>
  /** The document is about to get text that Google Drive content went into */
  markDrive(projectId: ProjectId, path: string): Promise<void>
  /** Drive content went into this work */
  holdsDrive(job: DocumentJob): boolean
  /** The document has its changes, or needs none. What it does must not fail the document */
  landed(job: DocumentJob, path: string, isWritten: boolean): Promise<void>
}

export function changesIn(draft: unknown): Change[] {
  const changes = (draft as { changes?: unknown } | null | undefined)?.changes
  return Array.isArray(changes) ? (changes as Change[]) : []
}

export function createApply(deps: ApplyDeps): ApplyChanges {
  return async (job) => {
    const { projectId, id, base: path, summary = '' } = job
    if (path === undefined) return { status: 'stop', stop: { why: 'gone' } }
    const changes = changesIn(job.draft)
    if (changes.length === 0) {
      await deps.landed(job, path, false)
      return { status: 'done', path, made: 0, left: 0 }
    }
    const base = await deps.baseOf(job)
    const landed = await deps.revisions().land({
      ...{ projectId, path, workId: id, changes, summary },
      // without them only what was put in before can be told
      base: base ?? new Uint8Array(),
      ...(deps.holdsDrive(job) && { beforeWrite: () => deps.markDrive(projectId, path) }),
    })
    if (landed.status === 'wait') return landed
    if (landed.status === 'stop') {
      const isLost = base === null && landed.stop.why === 'cannot'
      return isLost
        ? { status: 'stop', stop: failedStop('build', 'what the changes belong to is not kept') }
        : landed
    }
    const { made, left, reopen } = landed
    await deps.landed(job, landed.path, made > 0)
    return { status: 'done', path: landed.path, made, left, ...(reopen && { reopen }) }
  }
}
