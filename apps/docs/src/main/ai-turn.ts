/**
 * One model turn, whoever asked for it: a screen through `ai:stream`, or work
 * the main process runs on its own. Both pass the same gate here: the
 * provider the settings and connections allow, the shell's refusals, and the
 * list of running AI work that turning AI off stops. A turn never falls back
 * to another provider (see ai-run.ts).
 *
 * Nothing here imports Electron. What differs between callers, such as where
 * the answer goes and what ends the turn early, comes in with the caller.
 */
import {
  activeCustomEndpoint,
  localEndpointTimeoutMs,
  maxOutputTokensOf,
  streamForProvider,
  type AiStreamChunk,
  type AiStreamRequest,
  type StreamCallbacks,
} from '@genoffice/ai-provider'
import { sharedSubscriptionStatuses } from '@genoffice/ai-provider/subscription'
import { registerAiJob } from '@genoffice/electron-utils/ai-activity'
import { withOffDocumentKinds } from '@genoffice/electron-utils/ai-create-guard'
import {
  aiRunRefusal,
  checkedToolResult,
  type AiRunOwner,
} from '@genoffice/electron-utils/ai-run-guard'
import {
  aiStreamErrorChunk,
  resolveAiRun,
  subscriptionStreamCallbacks,
  type AiRunTexts,
} from './ai-run'
import { startFirstChunkKeepalive } from './ai-keepalive'
import { createChunkCoalescer } from './stream-coalesce'

/** how long a chat turn still counts as running between two model calls (tunable) */
const CHAT_TURN_LINGER_MS = 3_000

type AcpToolRunner = NonNullable<StreamCallbacks['onAcpToolCall']>

export interface AiTurnCaller {
  /** who the turn belongs to: the shell's refusals and the running-work list go by it */
  owner: AiRunOwner
  /** where the answer goes, in order; the turn's last chunk is `done` or `error` */
  send(chunk: AiStreamChunk): void
  texts: AiRunTexts
  /** aborts the turn when the caller goes away; returns how to stop watching */
  watch(controller: AbortController): () => void
  /** runs a tool for an ACP agent, which waits for the result inside its turn */
  runAcpTool(toolCall: Parameters<AcpToolRunner>[0], signal: AbortSignal): ReturnType<AcpToolRunner>
}

const activeTurns = new Map<string, AbortController>()

/** Model turns in flight across every editor (the shell's memory record reads it) */
export function activeAiStreamCount(): number {
  return activeTurns.size
}

/** End a turn the way Stop does; one that already ended is left alone */
export function cancelAiTurn(requestId: string): void {
  activeTurns.get(requestId)?.abort()
}

/** Run one turn to its end. Failures are chunks, never a rejection. */
export async function runAiTurn(request: AiStreamRequest, caller: AiTurnCaller): Promise<void> {
  // per-request settings get the same schema check as the persisted ones: a
  // compromised renderer could otherwise hand cliPath/baseUrl straight to
  // the provider layer without ever touching the settings file
  const { requestId, system, messages } = request
  const { owner, send } = caller
  // the selection decides, and nothing stands in for a provider that cannot run:
  // the refusal names its cause so the renderer shows how to connect instead
  const target = resolveAiRun(request.settings, sharedSubscriptionStatuses(), caller.texts)
  if (!target.ok) {
    send({ requestId, type: 'error', ...target.refusal })
    return
  }
  const { settings, provider, config } = target
  const refusal = aiRunRefusal({ ...owner, provider, model: config.model })
  if (refusal) {
    send({ requestId, type: 'error', error: refusal })
    return
  }
  // the create tool names the document types whose editor is off now (spec 7.4)
  const tools = withOffDocumentKinds(request.tools ?? [])
  const maxTokens = request.maxTokens ?? maxOutputTokensOf(settings)
  // A local server loads the model on its first request, so this endpoint's
  // own first-response limit (default 300s) replaces the protocol default,
  // and a timer keeps the renderer informed while nothing has arrived yet.
  // Other providers get neither: their watchdog and silence budget stay as
  // they were.
  const localEndpoint = provider === 'custom' ? activeCustomEndpoint(settings) : undefined
  const localTimeoutMs =
    localEndpoint?.kind === 'local' ? localEndpointTimeoutMs(localEndpoint) : undefined
  const controller = new AbortController()
  activeTurns.set(requestId, controller)
  const unwatchCaller = caller.watch(controller)
  // one running AI job while this reply streams (every editor's chat goes
  // through here): turning AI off stops it the way the screen's Stop does,
  // and the subscription program ends with the signal
  const endJob = registerAiJob({
    kind: 'chat',
    stop: () => controller.abort(),
    // one tab's or task's turn is one job, its parallel calls and the pause between them included
    ...(owner.senderId === undefined
      ? { group: `task:${owner.taskId}` }
      : { group: `tab:${owner.senderId}`, owner: owner.senderId }),
    lingerMs: CHAT_TURN_LINGER_MS,
  })
  // deltas go out in short batches, everything else in order behind them
  const out = createChunkCoalescer<AiStreamChunk>(send)
  // wire-activity keepalive: lets the renderer's silence watchdog tell a slow turn from a dead one
  let lastPing = 0
  const ping = () => {
    const now = Date.now()
    if (now - lastPing < 5_000) return
    lastPing = now
    out.push({ requestId, type: 'ping' })
  }
  const keepalive = localTimeoutMs === undefined ? undefined : startFirstChunkKeepalive(ping)
  let answerSeen = false
  const answerStarted = () => {
    if (answerSeen) return
    answerSeen = true
    keepalive?.firstChunk()
  }
  try {
    let stopReason: string | undefined
    let acpNative = false
    await streamForProvider(
      provider,
      config,
      system,
      messages,
      tools,
      maxTokens,
      {
        ...(request.sessionId ? { sessionId: request.sessionId } : {}),
        signal: controller.signal,
        onDelta: (text) => {
          answerStarted()
          out.push({ requestId, type: 'delta', text })
        },
        onReasoningDelta: (text) => {
          answerStarted()
          out.push({ requestId, type: 'reasoning', text })
        },
        onToolCall: (toolCall) => {
          answerStarted()
          out.push({ requestId, type: 'tool-call', toolCall })
        },
        // only a turn of the person's conversation may run on an ACP agent (decision 0192)
        ...(request.interactive === true
          ? {
              onAcpToolCall: async (toolCall) => {
                answerStarted()
                out.flush()
                const result = await caller.runAcpTool(toolCall, controller.signal)
                return checkedToolResult({ ...owner, provider, model: config.model }, result)
              },
              onAcpNativeDone: () => {
                acpNative = true
              },
            }
          : {}),
        onActivity: () => {
          // Headers are not an answer: a local server may send them while it is
          // still loading the model. Keep pinging until the first real chunk.
          if (!answerSeen) ping()
        },
        onStopReason: (reason) => {
          stopReason = reason
        },
        onUsage: (usage) => out.push({ requestId, type: 'usage', usage }),
        ...subscriptionStreamCallbacks(requestId, out.push),
      },
      localTimeoutMs === undefined ? undefined : { timeoutMs: localTimeoutMs },
    )
    out.push({
      requestId,
      type: 'done',
      ...(stopReason !== undefined ? { stopReason } : {}),
      ...(acpNative ? { acpNative: true } : {}),
    })
  } catch (err) {
    if (controller.signal.aborted) {
      out.push({ requestId, type: 'done' })
    } else {
      out.push(aiStreamErrorChunk(requestId, err))
    }
  } finally {
    // success, error and cancel all leave through here: the timer never survives the turn
    keepalive?.stop()
    out.flush()
    unwatchCaller()
    activeTurns.delete(requestId)
    endJob()
  }
}
