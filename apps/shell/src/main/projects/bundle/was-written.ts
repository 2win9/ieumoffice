import type { StoredRun } from './copy-records'
import { inOneLine, paragraphHash } from './paragraph'
import type { Reviser } from './revise/reviser'
import type { DocumentView } from './revise/types'

const linesOf = ({ lines }: DocumentView) => new Set(lines.map(({ text }) => text))

/**
 * Whether a document that was edited since came from what a run wrote, or from what there was
 * before it (`copy`). The new file took the place of the old one at once, so a single text that
 * only one of them had tells which. Null when there is none, or when some speaks for either.
 */
export async function wasWritten(
  reviser: Reviser,
  ext: string,
  { moved, places }: StoredRun,
  copy: Uint8Array,
  now: Uint8Array,
): Promise<boolean | null> {
  const [old, present] = [await reviser.view(ext, copy), await reviser.view(ext, now)]
  if ('refused' in old || 'refused' in present) return null
  const [had, has] = [linesOf(old), linesOf(present)]
  const hashes = (texts: ReadonlySet<string>) => new Set([...texts].map(paragraphHash))
  const shown = (texts: ReadonlySet<string>) => new Set([...texts].map(inOneLine))
  const [hadHashes, hasHashes] = [hashes(had), hashes(has)]
  const [hadShown, hasShown] = [shown(had), shown(has)]
  const isNew =
    moved.some(({ to }) => hasHashes.has(to) && !hadHashes.has(to)) ||
    places.some(({ was, now: added }) => was === '' && hasShown.has(added) && !hadShown.has(added))
  const isOld = moved.some(({ from, to }) => hasHashes.has(from) && !hasHashes.has(to))
  return isNew === isOld ? null : isNew
}
