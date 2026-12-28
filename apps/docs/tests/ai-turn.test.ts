// @vitest-environment node
/**
 * A model turn the main process runs for a task of its own, with no screen
 * behind it (`runAiTurn` with a task as owner). It passes the same gate as a
 * screen's request, which ai-stream-main.test.ts covers end to end.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const streamForProvider = vi.fn()
vi.mock('@genoffice/ai-provider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@genoffice/ai-provider')>()),
  streamForProvider: (...args: unknown[]) => streamForProvider(...args),
}))
vi.mock('@genoffice/ai-provider/subscription', () => ({
  sharedSubscriptionStatuses: () => ({}),
}))

import {
  defaultAiSettings,
  type AiStreamChunk,
  type AiStreamRequest,
  type StreamCallbacks,
} from '@genoffice/ai-provider'
import { runningAiJobCount, stopAllAiJobs } from '@genoffice/electron-utils/ai-activity'
import { setAiRunGuard, type AiRunGuardInput } from '@genoffice/electron-utils/ai-run-guard'
import { cancelAiTurn, runAiTurn, type AiTurnCaller } from '../src/main/ai-turn'

const keySettings = () => {
  const settings = defaultAiSettings()
  settings.provider = 'anthropic'
  settings.providers.anthropic = { apiKey: 'k', model: 'm' }
  return settings
}

const request = (extra: Partial<AiStreamRequest> = {}): AiStreamRequest => ({
  requestId: 'r',
  settings: keySettings(),
  system: 's',
  messages: [{ role: 'user', text: 'write it' }],
  ...extra,
})

function task(taskId = 't1') {
  const chunks: AiStreamChunk[] = []
  const unwatch = vi.fn()
  const caller: AiTurnCaller = {
    owner: { taskId },
    send: (chunk) => void chunks.push(chunk),
    texts: { noApiKey: (provider) => `no key: ${provider}`, noModel: () => 'no model' },
    watch: () => unwatch,
    runAcpTool: async (toolCall) => ({ id: toolCall.id, name: toolCall.name, output: 'ran here' }),
  }
  return { caller, chunks, unwatch }
}

const untilAborted = (...args: unknown[]) =>
  new Promise<void>((_resolve, reject) => {
    const { signal } = args[6] as StreamCallbacks
    signal!.addEventListener('abort', () => reject(new Error('aborted')))
  })

beforeEach(() => {
  streamForProvider.mockReset()
})
afterEach(async () => {
  setAiRunGuard('test', null)
  await stopAllAiJobs()
})

describe('runAiTurn for a task', () => {
  it('asks the shell’s checks as the task it is, and stops at a refusal', async () => {
    const asked: AiRunGuardInput[] = []
    setAiRunGuard('test', (input) => {
      asked.push(input)
      return 'not now'
    })
    const { caller, chunks } = task()
    await runAiTurn(request(), caller)
    expect(asked).toEqual([{ taskId: 't1', provider: 'anthropic', model: 'm' }])
    expect(chunks).toEqual([{ requestId: 'r', type: 'error', error: 'not now' }])
    expect(streamForProvider).not.toHaveBeenCalled()
    expect(runningAiJobCount()).toBe(0)
  })

  it('never moves to a provider the person did not choose', async () => {
    const settings = keySettings()
    settings.provider = 'claude-code'
    const { caller, chunks } = task()
    await runAiTurn(request({ settings }), caller)
    expect(chunks).toEqual([
      expect.objectContaining({ type: 'error', errorProvider: 'claude-code' }),
    ])
    expect(streamForProvider).not.toHaveBeenCalled()
  })

  it('counts as one running job per task, and turning AI off stops each', async () => {
    streamForProvider.mockImplementation(untilAborted)
    const a = task('a')
    const b = task('b')
    const running = [
      runAiTurn(request({ requestId: 'a1' }), a.caller),
      runAiTurn(request({ requestId: 'a2' }), a.caller),
      runAiTurn(request({ requestId: 'b1' }), b.caller),
    ]
    expect(runningAiJobCount()).toBe(2)
    expect(await stopAllAiJobs()).toBe(2)
    await Promise.all(running)
    expect(a.chunks).toEqual([
      { requestId: 'a1', type: 'done' },
      { requestId: 'a2', type: 'done' },
    ])
    expect(b.chunks).toEqual([{ requestId: 'b1', type: 'done' }])
    expect(b.unwatch).toHaveBeenCalledTimes(1)
    expect(runningAiJobCount()).toBe(0)
  })

  it('stopping one turn leaves the others running', async () => {
    streamForProvider.mockImplementation(untilAborted)
    const a = task('a')
    const b = task('b')
    const first = runAiTurn(request({ requestId: 'a1' }), a.caller)
    const second = runAiTurn(request({ requestId: 'b1' }), b.caller)
    cancelAiTurn('a1')
    await first
    expect(a.chunks).toEqual([{ requestId: 'a1', type: 'done' }])
    expect(b.chunks).toEqual([])
    cancelAiTurn('b1')
    await second
  })

  it('runs an ACP agent’s tool where the task runs, after the text so far', async () => {
    let result: unknown
    streamForProvider.mockImplementation(async (...args: unknown[]) => {
      const on = args[6] as StreamCallbacks
      on.onDelta('first')
      result = await on.onAcpToolCall!({ id: 'c', name: 'read', input: {} } as never)
    })
    const { caller, chunks } = task()
    const runAcpTool = vi.spyOn(caller, 'runAcpTool').mockImplementation(async (toolCall) => {
      expect(chunks).toEqual([{ requestId: 'r', type: 'delta', text: 'first' }])
      return { id: toolCall.id, name: toolCall.name, output: 'ran here' }
    })
    await runAiTurn(request({ interactive: true }), caller)
    expect(runAcpTool).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ id: 'c', name: 'read', output: 'ran here' })
    // a turn no person started gets no such way (decision 0192)
    await runAiTurn(request(), caller)
    expect(
      (streamForProvider.mock.calls.at(-1)![6] as StreamCallbacks).onAcpToolCall,
    ).toBeUndefined()
  })

  it('asks the checks again before a tool result goes to an ACP agent inside its turn', async () => {
    let read = false
    setAiRunGuard('test', () => (read ? 'not given to this AI' : null))
    let result: unknown
    streamForProvider.mockImplementation(async (...args: unknown[]) => {
      const on = args[6] as StreamCallbacks
      result = await on.onAcpToolCall!({ id: 'c', name: 'read', input: {} } as never)
    })
    const { caller } = task()
    vi.spyOn(caller, 'runAcpTool').mockImplementation(async (toolCall) => {
      // what the tool read is what this provider may not get
      read = true
      return { id: toolCall.id, name: toolCall.name, output: 'secret' }
    })
    await runAiTurn(request({ interactive: true }), caller)
    expect(result).toEqual({ id: 'c', name: 'read', output: 'not given to this AI', isError: true })
  })
})
