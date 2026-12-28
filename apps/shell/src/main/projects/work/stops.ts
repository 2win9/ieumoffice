import type { IpcStreamErrorCause } from '@genoffice/agent-core'
import type { WorkStop } from '@genoffice/project-store/work-api'

/** The allowance of the connection is used up: it comes back by itself or with a payment */
const LIMITS: ReadonlySet<string> = new Set([
  'rate-limit',
  'free-limit',
  'credits',
  'headless-limit',
])
const FREE_AI_LIMITS: ReadonlySet<string> = new Set([
  'daily_limit',
  'address_daily_limit',
  'budget_exhausted',
  'install_limit',
])
/** The free AI turned this request down; another document may well go through */
const FREE_AI_REFUSED_REQUEST: ReadonlySet<string> = new Set([
  'request_too_large',
  'upstream_rejected',
  'app_error',
  'off_topic',
])

const DETAIL_CHARS = 300

export function failedStop(
  reason: Extract<WorkStop, { why: 'failed' }>['reason'],
  detail?: string,
): WorkStop {
  const text = detail?.replace(/\s+/g, ' ').trim().slice(0, DETAIL_CHARS)
  return { why: 'failed', reason, ...(text ? { detail: text } : {}) }
}

export interface FailedTurn {
  message: string
  /** absent: the failure has no machine-readable cause */
  cause?: IpcStreamErrorCause | undefined
  /** the shell's check that refused the turn (ai-run-guard) */
  refusedBy?: string | undefined
  /** the provider the turn was sent to, for an error that names none */
  provider?: string | undefined
}

/**
 * What a failed model turn means for the work: the connection (every document written with
 * it stops), its limit, a refusal of the app, or this document only.
 */
export function stopOfTurn({ message, cause, refusedBy, provider }: FailedTurn): WorkStop {
  if (refusedBy === 'drive' || refusedBy === 'ai-off') return { why: refusedBy }
  if (!cause || cause.kind === 'context-limit') return failedStop('model', message)
  const { kind, resetsAt, freeCode } = cause
  if (kind === 'free-ai' && FREE_AI_REFUSED_REQUEST.has(freeCode ?? ''))
    return failedStop('model', message)
  const named = cause.provider ?? provider
  return {
    why:
      LIMITS.has(kind) || (kind === 'free-ai' && FREE_AI_LIMITS.has(freeCode ?? ''))
        ? 'limit'
        : 'connection',
    kind,
    ...(named ? { provider: named } : {}),
    ...(resetsAt !== undefined ? { resetsAt } : {}),
    ...(freeCode ? { freeCode } : {}),
  }
}
