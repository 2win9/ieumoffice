/** Dictation: how a stretch is heard and settled, and the process that does it. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dictation, settledEnd } from '../host/dictate.mjs'
import type { EngineResult } from '../host/pieces.mjs'
import type { Said, Saying } from '../src/messages'
import { makeKit, seconds } from './fake-kit'
import { nodeHost } from './node-host'

vi.mock('../src/models', async (original) => {
  const fake = (file: string) => ({ file, url: '', mirror: '', bytes: 500, sha256: file })
  const TRANSCRIBE_MODEL = fake('words.gguf')
  const DIARIZE_MODEL = fake('voices.gguf')
  return {
    ...(await original<typeof import('../src/models')>()),
    ...{ TRANSCRIBE_MODEL, DIARIZE_MODEL, SPEECH_MODELS: [TRANSCRIBE_MODEL, DIARIZE_MODEL] },
  }
})
const room = vi.hoisted(() => ({ isThere: true }))
vi.mock('../src/effort', () => ({
  effortOf: () => ({ threads: 2, atOnce: 1 }),
  canHearBeside: () => room.isThere,
}))
const { Speech } = await import('../src/speech')

const samples = (loud: readonly number[]) => {
  const bytes = seconds(loud)
  return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2).slice()
}

describe('settledEnd', () => {
  it('goes as far as letters are the same, whatever stands between them', () => {
    const now = '표 맨 아래에, 합계 줄을'
    expect(now.slice(0, settledEnd('표 맨아래에 합게', now))).toBe('표 맨 아래에, 합')
    expect(settledEnd('', now)).toBe(0)
    expect(settledEnd('Total ro', 'total row')).toBe(8)
  })
})

/** Hears the loudness of every second, finds words in every second that is not silent. */
function fakes(texts?: string[]) {
  const heard: number[][] = []
  return {
    heard,
    transcribe: (pcm: Float32Array): Promise<EngineResult> => {
      const loud = Array.from({ length: Math.ceil(pcm.length / 16000) }, (_, i) =>
        Math.round(Math.max(...pcm.subarray(i * 16000, (i + 1) * 16000)) * 1000),
      )
      heard.push(loud)
      const text = texts?.shift() ?? loud.filter((one) => one > 0).join(' ')
      return Promise.resolve({ text, segments: [], words: [] })
    },
    findSpeech: (pcm: Float32Array) => {
      const spans: { from: number; to: number }[] = []
      for (let at = 0; at < pcm.length; at += 1600) {
        if (!pcm.subarray(at, at + 1600).some((x) => x !== 0)) continue
        const to = Math.min(pcm.length, at + 1600)
        const last = spans.at(-1)
        if (last?.to === at) last.to = to
        else spans.push({ from: at, to })
      }
      return Promise.resolve(spans)
    },
  }
}

async function dictated(parts: readonly number[][], how = fakes()) {
  const told: (Saying | Said)[] = []
  const dictation = new Dictation()
  const over = dictation.run({ ...how, tell: (one) => told.push(one), now: () => 0 })
  for (const part of parts) {
    dictation.add(samples(part))
    await new Promise((done) => setTimeout(done, 5))
  }
  dictation.finish()
  await over
  return { told, said: told.flatMap((one) => (one.kind === 'said' ? [one.text] : [])), dictation }
}

describe('Dictation', () => {
  it('shows what is being said and settles what it heard twice', async () => {
    const { told } = await dictated([[200], [201], [202]])
    expect(told).toEqual([
      { kind: 'saying', settled: '', loose: '200' },
      { kind: 'saying', settled: '200', loose: ' 201' },
      { kind: 'saying', settled: '200 201', loose: ' 202' },
      { kind: 'said', text: '200 201 202' },
    ])
  })

  it('does not end a sentence that is still being said', async () => {
    const how = fakes(['줄여.', '줄여 줘.', '줄여 줘.'])
    const { told } = await dictated([[200], [201]], how)
    expect(told).toEqual([
      { kind: 'saying', settled: '', loose: '줄여' },
      { kind: 'saying', settled: '줄여', loose: ' 줘' },
      { kind: 'said', text: '줄여 줘.' },
    ])
  })

  it('ends a stretch at a pause and lets go of its sound', async () => {
    const how = fakes()
    const { said, dictation } = await dictated([[200], [201], [0], [0], [203]], how)
    // the last one begins a little before its word, which the fake counts as a second of its own
    expect(said.map((text) => [...new Set(text.split(' '))].join(' '))).toEqual(['200 201', '203'])
    // what was said before the pause is not heard again
    expect(how.heard.at(-1)).not.toContain(201)
    expect(dictation.size).toBe(0)
  })

  it('never gives silence to the engine', async () => {
    const how = fakes()
    const { told } = await dictated(
      [
        [0, 0],
        [0, 0, 0],
      ],
      how,
    )
    expect([told, how.heard]).toEqual([[], []])
  })

  it('breaks up what goes on without a pause, and loses nothing', async () => {
    const long = Array.from({ length: 30 }, (_, i) => 200 + i)
    const how = fakes()
    const { said } = await dictated(
      long.map((loud) => [loud]),
      how,
    )
    expect(said.length).toBeGreaterThan(2)
    expect(Math.max(...how.heard.map((one) => one.length))).toBeLessThanOrEqual(14)
    const seen = new Set(said.flatMap((text) => text.split(' ').map(Number)))
    expect([...seen]).toEqual(long)
  })

  it('hears no more often than a slow computer can', async () => {
    let clock = 0
    const how = fakes()
    const slow = {
      ...how,
      transcribe: (pcm: Float32Array) => {
        clock += 2000
        return how.transcribe(pcm)
      },
    }
    const dictation = new Dictation()
    const over = dictation.run({ ...slow, tell: () => {}, now: () => clock })
    for (let i = 0; i < 8; i++) {
      dictation.add(samples([200 + i]))
      await new Promise((done) => setTimeout(done, 5))
    }
    // two seconds of work, then three seconds of new sound
    expect(how.heard.map((one) => one.length)).toEqual([1, 4, 7])
    dictation.finish()
    await over
  })
})

describe('Speech.dictate', () => {
  let dir = ''
  let pids: number[] = []
  let speech: InstanceType<typeof Speech>
  const model = (how: object) =>
    writeFile(join(dir, 'models', 'words.gguf'), JSON.stringify(how).padEnd(500))
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'dictate-'))
    await makeKit(join(dir, 'kit'))
    await mkdir(join(dir, 'models'))
  })
  afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  beforeEach(async () => {
    room.isThere = true
    pids = []
    await model({})
    speech = new Speech({
      ...{ kit: join(dir, 'kit'), host: resolve(__dirname, '../host') },
      ...{ models: join(dir, 'models'), olderModels: [] },
      fetch: () => Promise.reject(new Error('nothing is fetched here')),
      start: (script) => {
        const host = nodeHost(script)
        pids.push(host.pid()!)
        return host
      },
    })
  })
  afterEach(() => speech.stopAll())

  const alive = (pid: number) => {
    try {
      return process.kill(pid, 0)
    } catch {
      return false
    }
  }
  function start(language = 'ko', signal = new AbortController().signal) {
    const said: string[] = []
    const one = speech.dictate(language, {
      signal,
      onSaying: () => {},
      onSaid: ({ text }) => said.push(text),
    })
    return { one, said }
  }

  it('hears what came before the model was there, and keeps the process for the next', async () => {
    const first = start()
    first.one.add(samples([200, 201]))
    first.one.finish()
    await first.one.ended
    expect(first.said).toEqual(['200ko 201ko'])
    const second = start('auto')
    second.one.add(samples([202]))
    second.one.finish()
    await second.one.ended
    expect(second.said).toEqual(['202'])
    expect(pids).toHaveLength(1)
    await speech.stopAll()
    expect(alive(pids[0]!)).toBe(false)
  })

  it('finishes the one before when another begins', async () => {
    const first = start()
    first.one.add(samples([200]))
    const second = start()
    second.one.add(samples([201]))
    await first.one.ended
    second.one.finish()
    await second.one.ended
    expect([first.said, second.said]).toEqual([['200ko'], ['201ko']])
  })

  it('ends at once when it is dropped, with its process', async () => {
    await model({ slow: 5000 })
    const stop = new AbortController()
    const { one, said } = start('ko', stop.signal)
    one.add(samples([200, 201]))
    await vi.waitFor(() => expect(pids).toHaveLength(1))
    stop.abort()
    await expect(one.ended).rejects.toThrow()
    expect([said, alive(pids[0]!)]).toEqual([[], false])
  })

  it('says what went wrong when the engine dies, and works again after that', async () => {
    await model({ dieAt: 1 })
    const { one } = start()
    one.add(samples([200]))
    one.finish()
    await expect(one.ended).rejects.toMatchObject({ code: 'engine' })
    await model({})
    const next = start()
    next.one.add(samples([200]))
    next.one.finish()
    await next.one.ended
    expect(next.said).toEqual(['200ko'])
  })

  it('makes way for a recording, and does not begin while there is one', async () => {
    const { one, said } = start()
    one.add(samples([200]))
    speech.setRecording(true)
    await one.ended
    expect(said).toEqual(['200ko'])
    expect(() => start()).toThrow(expect.objectContaining({ code: 'busy' }))
    speech.setRecording(false)
    start().one.finish()
  })

  it('runs beside a note that is written down only where there is room', async () => {
    await model({ slow: 300 })
    const path = join(dir, 'note.s16')
    await writeFile(path, seconds([200, 201]))
    const stop = new AbortController()
    const sound = { sounds: [{ path, startMs: 0, durationMs: 2000, raw: 's16' as const }] }
    const job = speech.hearWords(
      { ...sound, durationMs: 2000 },
      { signal: stop.signal, onPiece: () => {} },
    )
    room.isThere = false
    expect(() => start()).toThrow(expect.objectContaining({ code: 'busy' }))
    room.isThere = true
    const { one, said } = start()
    one.add(samples([203]))
    one.finish()
    await Promise.all([one.ended, job])
    expect(said).toEqual(['203ko'])
  })
})
