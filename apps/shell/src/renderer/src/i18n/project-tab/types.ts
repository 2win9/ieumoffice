import type { Lang } from '@genoffice/i18n'
import type { en as ai } from './ai/en'
import type { en as align } from './align/en'
import type { en as changes } from './changes/en'
import type { en as documents } from './documents/en'
import type { en as notice } from './notice/en'
import type { en as proposal } from './proposal/en'
import type { en as settings } from './settings/en'
import type { en as shared } from './shared/en'
import type { en as shell } from './shell/en'
import type { en as suggest } from './suggest/en'

/** The keys of each part of the project tab, as its English file has them */
export interface ProjectTabKeys {
  /** the frame: the head, going back, what holds for the whole project */
  shell: keyof typeof shell
  /** the shared content and its editor */
  shared: keyof typeof shared
  /** picking documents, both lists of documents, why one cannot be changed */
  documents: keyof typeof documents
  /** the places to align */
  align: keyof typeof align
  /** the changed places of one document */
  changes: keyof typeof changes
  /** values the documents repeat */
  suggest: keyof typeof suggest
  settings: keyof typeof settings
  /** the AI panel beside the documents */
  ai: keyof typeof ai
  /** the card of an AI's proposal */
  proposal: keyof typeof proposal
  /** the line under the tab strip after a save */
  notice: keyof typeof notice
}

export type ProjectTabGroup = keyof ProjectTabKeys

/** What one language says: every group with every key */
export type ProjectTabStrings = {
  readonly [G in ProjectTabGroup]: Readonly<Record<ProjectTabKeys[G], string>>
}

/** A language without its files yet reads English */
export type ProjectTabLanguages = { readonly en: ProjectTabStrings } & {
  readonly [L in Exclude<Lang, 'en'>]?: ProjectTabStrings
}
