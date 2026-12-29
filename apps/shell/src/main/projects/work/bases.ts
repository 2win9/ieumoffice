import { mkdir, readdir, readFile, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { isValidProjectId, type ProjectId } from '@genoffice/project-store'
import type { atomicWriteFile } from '../../atomic-write'
import { readDocumentFile } from '../bundle/document-file'
import { pathOnDisk } from '../bundle/standing'
import { changesIn } from './apply'
import type { BaseOf, DocumentJob, MayChange } from './types'

/**
 * The documents that work changes or copies, as they were when it began:
 * `project-work/<project id>/<job id>.base` in the app's data folder. The changes an AI makes
 * belong to these bytes, whatever the person does to the document meanwhile.
 */

export interface BasesDeps {
  /** `<app data>/project-work` */
  dir: string
  writeFile: typeof atomicWriteFile
  rootOf(projectId: ProjectId): string | null
  mayChange: MayChange
  log(message: string, error?: unknown): void
}

type Named = Pick<DocumentJob, 'id' | 'projectId'>

const BASE_NAME = /^([A-Za-z0-9_-]{1,64})\.base$/
const CUT_OFF = /\.base\.[0-9a-f]+\.tmp$/

export class Bases {
  /** On disk, as far as this app knows */
  private readonly there = new Map<ProjectId, Set<string>>()

  constructor(private readonly deps: BasesDeps) {}

  readonly baseOf: BaseOf = async (job) => {
    const { projectId, base, how } = job
    const root = this.deps.rootOf(projectId)
    if (root === null || base === undefined) return { cannot: 'gone' }
    // of every run: what the person hid meanwhile is still to be read in the bytes of before
    const why = await this.deps.mayChange(root, base, how === 'copy' ? 'copy' : 'edit')
    if (why) return { cannot: why }
    // without changes that belong to them, the bytes of now are the better ones
    const kept = changesIn(job.draft).length > 0 ? await this.kept(job) : null
    return kept ?? (await this.begin(job, root, base))
  }

  /** null when they are not there any more */
  async kept(job: Named): Promise<Uint8Array | null> {
    return readFile(this.pathOf(job)).then(
      (bytes) => new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length),
      () => null,
    )
  }

  private async begin(job: Named, root: string, base: string): ReturnType<BaseOf> {
    const { projectId, id } = job
    const path = await pathOnDisk(root, base)
    if (path === null) return { cannot: 'gone' }
    const read = await readDocumentFile(path)
    if ('refused' in read) return { cannot: read.refused }
    const known = this.there.get(projectId) ?? new Set()
    this.there.set(projectId, known.add(id))
    await mkdir(this.dirOf(projectId), { recursive: true })
    await this.deps.writeFile(this.pathOf(job), read.bytes!)
    return read.bytes!
  }

  /** Removes those of work that is over or was taken off. It asks the disk nothing */
  async tidy(projectId: ProjectId, isNeeded: (id: string) => boolean): Promise<void> {
    const known = this.there.get(projectId)
    for (const id of [...(known ?? [])]) {
      if (isNeeded(id)) continue
      known!.delete(id)
      await this.remove(join(this.dirOf(projectId), `${id}.base`))
    }
  }

  /** The projects something is kept of beside their record */
  async projects(): Promise<ProjectId[]> {
    const entries = await readdir(this.deps.dir, { withFileTypes: true }).catch(() => [])
    return entries
      .filter((entry) => entry.isDirectory() && isValidProjectId(entry.name))
      .map(({ name }) => name)
  }

  /** Removes what an earlier run of the app left, also of a write that was cut off */
  async sweep(projectId: ProjectId, isNeeded: (id: string) => boolean): Promise<void> {
    const dir = this.dirOf(projectId)
    for (const name of await readdir(dir).catch(() => [])) {
      const id = BASE_NAME.exec(name)?.[1]
      if (id !== undefined && isNeeded(id)) {
        this.there.set(projectId, (this.there.get(projectId) ?? new Set()).add(id))
      } else if (id !== undefined || CUT_OFF.test(name)) await this.remove(join(dir, name))
    }
  }

  private async remove(path: string): Promise<void> {
    try {
      await unlink(path)
      await rmdir(join(path, '..')).catch(() => {})
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      this.deps.log('[work] the kept bytes of a document could not be removed', error)
    }
  }

  private dirOf(projectId: ProjectId): string {
    if (!isValidProjectId(projectId)) throw new Error('not a project id')
    return join(this.deps.dir, projectId)
  }

  private pathOf({ projectId, id }: Named): string {
    if (!BASE_NAME.test(`${id}.base`)) throw new Error('not an id of work')
    return join(this.dirOf(projectId), `${id}.base`)
  }
}
