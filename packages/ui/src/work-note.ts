import type { ChatMessage, ToolActivity } from '@genoffice/project-store'
import { WORK_NOTE_TOOL, type WorkNote, type WorkStop } from '@genoffice/project-store/work-api'

/**
 * Lines the app wrote into a project's chat (`WorkNote`): how far the documents are that the
 * person handed over. They are for the person; no model gets one, readable or not.
 */

const isNote = (tool: Pick<ToolActivity, 'name'>): boolean => tool.name === WORK_NOTE_TOOL

/** The app wrote this message, not a person and not an AI */
export function isAppLine(message: Pick<ChatMessage, 'tools'>): boolean {
  return message.tools?.some(isNote) ?? false
}

const STOPS: ReadonlySet<unknown> = new Set<WorkStop['why']>([
  'person',
  'app-closed',
  'ai-off',
  'folder',
  'drive',
  'limit',
  'connection',
  'failed',
])

const isStop = (value: unknown): boolean =>
  !!value && typeof value === 'object' && STOPS.has((value as { why?: unknown }).why)

const isText = (value: unknown): boolean => typeof value === 'string' && value !== ''

/** The chat file lies in the person's folder: another app, or a newer one, may have written it */
function noteOf(raw: unknown): WorkNote | null {
  if (!raw || typeof raw !== 'object') return null
  const { note, id, name, path, count, stop } = raw as Record<string, unknown>
  const counted = Number.isSafeInteger(count) && (count as number) >= 0
  const fits: Record<WorkNote['note'], boolean> = {
    started: counted,
    made: isText(id) && isText(path),
    asking: isText(id) && isText(name) && counted,
    stopped: counted && isStop(stop),
    'all-made': counted,
    'answer-failed': true,
  }
  return typeof note === 'string' && Object.hasOwn(fits, note) && fits[note as WorkNote['note']]
    ? (raw as WorkNote)
    : null
}

/** What the app's line says; null for any other message and for a line this app cannot read */
export function workNoteOf(tools: readonly ToolActivity[] | undefined): WorkNote | null {
  const record = tools?.find(isNote)
  if (!record?.output) return null
  try {
    return noteOf(JSON.parse(record.output))
  } catch {
    return null
  }
}
