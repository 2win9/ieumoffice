/** The front of the worker threads for changing documents: it holds no document itself */
import type { WorkRunner } from '../worker-pool'
import { WorkFailed } from '../worker-pool'
import type { DocumentView, Revised, ReviseInput } from './types'
import type { NotRevisable } from './view'

export interface Reviser {
  /** The numbered lines of a document, or why it may not be changed */
  view(ext: string, bytes: Uint8Array): Promise<DocumentView | NotRevisable>
  revise(input: ReviseInput): Promise<Revised>
}

export interface ReviserDeps {
  /** Never gets text of a document */
  log?(message: string, error?: unknown): void
}

/** `runner`: the one the reader of the documents has, so that both share its threads */
export function reviserOver(runner: WorkRunner, { log }: ReviserDeps = {}): Reviser {
  const failed = (what: string, error: unknown) => {
    log?.(`[bundle] a document could not be changed (${what})`, error)
    return error instanceof WorkFailed && error.why === 'memory'
  }
  return {
    async view(ext, bytes) {
      try {
        return await runner.run<'view'>({ kind: 'view', ext, bytes }, { size: bytes.length })
      } catch (error) {
        // a worker that was lost says nothing about the document: it may be read the next time
        return { refused: failed('view', error) ? 'too-large' : 'locked' }
      }
    },
    async revise(input) {
      const size = input.base.length + input.now.length
      try {
        return await runner.run<'revise'>({ kind: 'revise', input }, { size })
      } catch (error) {
        if (failed('revise', error)) return { status: 'refused', why: 'too-large' }
        return { status: 'check-failed', why: 'the worker was lost' }
      }
    },
  }
}
