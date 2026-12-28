/**
 * Starred copies of Google Drive files and the AI's knowledge tools (`kb:*`).
 * A copy in `drive-cache` can be starred like any file, and those tools read
 * starred files, so the rule of the Drive tools applies here too: while the AI
 * in use is a free connection it gets neither the names nor the text (decision
 * 0085). What another connection read marks the asking window, so its next
 * request to a free one is refused (decision 0217).
 */
import type { HandoffWebContents } from '@genoffice/electron-utils/generate-handoff'
import type { KbFile } from '../knowledge-base'

export interface DriveKnowledgeDeps {
  isDriveCopy(path: string): boolean
  /** why the AI in use now gets no Drive files; null when it may have them */
  refusal(): string | null
  trackMaterials(contents: HandoffWebContents, paths: readonly string[]): void
}

export interface DriveKnowledge {
  /** the starred files as the asking window gets them: a withheld one keeps its place, without its name */
  list(files: readonly KbFile[]): KbFile[]
  /** the starred paths a search may quote now */
  searchable(paths: readonly string[]): string[]
  /** throws the reason when this file is not given to the AI in use */
  assertReadable(path: string): void
  /** what `contents` is about to be handed; excerpts count as read */
  noteRead(contents: HandoffWebContents, paths: readonly string[]): void
}

const WITHHELD: KbFile = {
  path: '',
  folder: '',
  folderPath: '',
  name: '',
  ext: '',
  sizeBytes: 0,
  withheld: true,
}

export function createDriveKnowledge(deps: DriveKnowledgeDeps): DriveKnowledge {
  return {
    list(files) {
      if (deps.refusal() === null) return [...files]
      return files.map((file) => (deps.isDriveCopy(file.path) ? { ...WITHHELD } : file))
    },
    searchable(paths) {
      if (deps.refusal() === null) return [...paths]
      return paths.filter((path) => !deps.isDriveCopy(path))
    },
    assertReadable(path) {
      if (!deps.isDriveCopy(path)) return
      const refusal = deps.refusal()
      if (refusal !== null) throw new Error(refusal)
    },
    noteRead: (contents, paths) => deps.trackMaterials(contents, paths),
  }
}
