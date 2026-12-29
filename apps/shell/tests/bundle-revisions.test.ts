/** Putting what an AI changed into a document of a project, and what stands against it */
import { execFileSync, spawn } from 'node:child_process'
import {
  chmodSync,
  cpSync,
  linkSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { withDocumentWriteLock } from '@genoffice/electron-utils/atomic-write'
import { createAligner } from '../src/main/projects/bundle/aligner'
import type { Change } from '../src/main/projects/bundle/revise/types'
import type { Landed } from '../src/main/projects/bundle/revisions'
import { lineHash, PROJECT, sha, World } from './bundle-align-world'
import { officeFile, textPara, wordPart } from './helpers/bundle-office'
import { readerWithoutThreads } from './helpers/bundle-reader'

const TEXT = ['# Plan', 'Lunch is a box.', 'We meet on 2027-03-13 at Town Hall.', 'Ask us.']
const doc = (lines: readonly string[]) => `${lines.join('\n\n')}\n`
const with2 = (second: string) => doc(TEXT.with(1, second))
const BUFFET: Change = { at: 2, text: 'Lunch is a buffet.' }
const MORE: Change = { after: 4, add: ['Bring a cup.'] }
const OK = { status: 'ok' }
const wordOf = (body: string) => officeFile({ 'word/document.xml': wordPart('document', body) })
const TRACKED = wordOf(
  `${textPara('Lunch is a box.')}<w:p><w:ins w:id="1" w:author="A"><w:r><w:t>x</w:t></w:r></w:ins></w:p>`,
)
const HIDING = '<span class="redact-span" data-redaction="" data-label="Name">Kim</span>'

let world: World
let path: string
let base: Uint8Array
beforeEach(() => {
  world = new World()
  path = world.write('sub/a.md', doc(TEXT))
  base = readFileSync(path)
})
afterEach(() => world.dispose())

const about = (relPath = 'sub/a.md') => ({ projectId: PROJECT, root: world.root, relPath })
const land = (changes: Change[] = [BUFFET], more = {}) =>
  world.aligner.revisions.land({ ...about(), base, changes, summary: 'A buffet', ...more })
const landed = (changes: Change[] = [BUFFET]) =>
  world.aligner.revisions.landed({ ...about(), base, changes })
const heldBy = () => world.aligner.revisions.heldBy(PROJECT, world.root, 'sub/a.md')
const mayChange = (how: 'edit' | 'copy', relPath = 'sub/a.md') =>
  world.aligner.revisions.mayChange(PROJECT, world.root, relPath, how)
const text = () => readFileSync(path, 'utf8')
const changes = () => world.aligner.changes(PROJECT, 'sub/a.md')
const revert = (force = false) => world.aligner.revert(PROJECT, 'sub/a.md', { force })
const failed = (code: string) => Object.assign(new Error(code), { code })

describe('changes put into a document', () => {
  it('are in it, with the copy of before and what the person sees', async () => {
    const done = await land([BUFFET, MORE])
    const after = `${with2('Lunch is a buffet.')}\nBring a cup.\n`
    expect(text()).toBe(after)
    expect(done).toMatchObject({ status: 'done', made: 2, left: 0 })
    if (done.status !== 'done') throw new Error()
    expect(done.read!.before.hash).toBe(sha(base))
    expect(Buffer.from(done.read!.after.bytes).toString()).toBe(after)
    expect(await changes()).toMatchObject({
      exists: true,
      runs: [
        {
          id: done.run,
          shared: [],
          places: [
            { was: 'box', now: 'buffet', before: 'Lunch is a ', after: '.' },
            { was: '', now: 'Bring a cup.' },
          ],
          byAi: { summary: 'A buffet', left: [] },
        },
      ],
    })
    expect(await world.aligner.unconfirmed(PROJECT)).toEqual({ 'sub/a.md': 2 })
    expect((await world.aligner.marksOf(path)).map(({ now }) => now)).toEqual([
      'buffet',
      'Bring a cup.',
    ])
    expect(world.marksChanged).toEqual([path])
    expect(await revert()).toEqual(OK)
    expect(text()).toBe(doc(TEXT))
    expect(await changes()).toMatchObject({ runs: [], undo: {} })
    await world.aligner.undoRevert(PROJECT, 'sub/a.md', { force: false })
    expect((await changes())!.runs[0]).toMatchObject({ byAi: { summary: 'A buffet' } })
  })

  it('open the document anew, and say when a tab could not', async () => {
    world.states.set(path, 'clean')
    world.onReopen = () => {
      expect(text()).toContain('buffet')
      return 'stuck'
    }
    expect(await land()).toMatchObject({ status: 'done', reopen: 'stuck' })
    expect([world.reopened, world.noted]).toEqual([[path], [path]])
  })

  it('go around what the person wrote since, and tell what was left', async () => {
    writeFileSync(path, doc(['# Plan', 'Lunch is a sandwich.', ...TEXT.slice(2), 'Mine.']))
    expect(await land([BUFFET, { at: 4, text: 'Call us.' }])).toMatchObject({ made: 1, left: 1 })
    expect(text()).toBe(doc(['# Plan', 'Lunch is a sandwich.', TEXT[2]!, 'Call us.', 'Mine.']))
    expect((await changes())!.runs[0]!.byAi!.left).toEqual([
      {
        id: '1',
        where: { area: 'body' },
        now: 'Lunch is a sandwich.',
        wanted: 'Lunch is a buffet.',
      },
    ])
    expect(await world.aligner.unconfirmed(PROJECT)).toEqual({ 'sub/a.md': 1 })
  })

  it('that were all left write nothing, and are there to be seen', async () => {
    await world.align(['sub/a.md'])
    await revert()
    const mine = with2('Lunch is a sandwich.')
    writeFileSync(path, mine)
    expect(await land()).toEqual({ status: 'nothing', left: 1 })
    expect(text()).toBe(mine)
    expect(world.reopened).toHaveLength(2)
    expect(await world.aligner.unconfirmed(PROJECT)).toEqual({ 'sub/a.md': 1 })
    expect(await changes()).toMatchObject({ runs: [{ places: [], byAi: { left: [{}] } }] })
    // nothing was written: neither is there something to take back, nor is the last one gone
    expect(await revert(true)).toEqual({ status: 'nothing' })
    expect(await changes()).toHaveProperty('undo')
    world.start()
    expect(await changes()).toMatchObject({ runs: [{ places: [] }], undo: {} })
    expect(await world.aligner.confirm(PROJECT, 'sub/a.md')).toEqual(OK)
    expect(world.copies()).toEqual([])
  })

  it('that it holds already are nothing', async () => {
    writeFileSync(path, with2('Lunch is a buffet.'))
    expect(await land()).toEqual({ status: 'nothing', left: 0 })
    expect(await changes()).toBeNull()
  })

  it('take the places along that the person left as they are', async () => {
    const kept = { path: 'sub/a.md', id: 'date', value: '2027-03-13', against: '2027-03-21' }
    world.bundle.kept = [{ ...kept, text: lineHash(TEXT[2]!) }]
    const next = 'We all meet on 2027-03-13 at Town Hall.'
    await land([{ at: 3, text: next }])
    expect(world.bundle.kept.map((entry) => entry.text)).toEqual([
      lineHash(TEXT[2]!),
      lineHash(next),
    ])
    const preview = await world.preview(['sub/a.md'], { shared: ['date'] })
    expect(preview.documents[0]).toMatchObject({ places: [], kept: 1 })
  })
})

describe('an alignment and an AI on one document', () => {
  it('are taken back one after the other, newest first', async () => {
    await world.align(['sub/a.md'], ({ sharedId }) => sharedId === 'date')
    const aligned = text()
    expect(aligned).toContain('2027-03-21')
    base = readFileSync(path)
    await land()
    await world.align(['sub/a.md'])
    expect(
      (await changes())!.runs.map(({ byAi, shared }) => byAi?.summary ?? shared[0]!.id),
    ).toEqual(['hall', 'A buffet', 'date'])
    expect(await revert()).toEqual(OK)
    expect(await revert()).toEqual(OK)
    expect(text()).toBe(aligned)
    expect(await revert()).toEqual(OK)
    expect(text()).toBe(doc(TEXT))
  })
})

describe('a document that has to be free first', () => {
  it.each([
    ['unsaved', () => world.states.set(path, 'dirty')],
    ['ai-busy', () => world.states.set(path, 'busy')],
    ['detached', () => world.states.set(path, 'detached')],
    ['recovery', () => world.leftovers.add(path)],
  ] as const)('is %s, before or at the last moment', async (why, turn) => {
    world.beforeReplace = (at) => {
      if (at === path) turn()
    }
    const wait = { status: 'wait', for: why }
    expect(await land()).toEqual(wait)
    world.beforeReplace = null
    expect(await heldBy()).toBe(why)
    expect(await mayChange('edit')).toBeNull()
    expect(await land()).toEqual(wait)
    expect(text()).toBe(doc(TEXT))
    expect(world.copies()).toEqual([])
    world.states.clear()
    world.leftovers.clear()
    expect(await heldBy()).toBeNull()
    expect(await land()).toMatchObject({ status: 'done' })
  })

  it('is one that another program holds while it is written', async () => {
    world.onWrite = (at) => {
      if (at === path) throw Object.assign(failed('EPERM'), { syscall: 'rename' })
    }
    expect(await land()).toEqual({ status: 'wait', for: 'held' })
    expect(world.copies()).toEqual([])
  })

  it('is not one that no waiting makes writable', async () => {
    world.onWrite = (at) => {
      if (at === path) throw Object.assign(failed('EPERM'), { syscall: 'open' })
    }
    expect(await land()).toEqual({ status: 'refused', why: 'read-only' })
    expect(text()).toBe(doc(TEXT))
  })
})

describe('a document saved while its changes are put in', () => {
  it('is read once more, and what the person saved stays', async () => {
    let saves = 0
    world.beforeReplace = (at) => {
      if (at === path && saves++ === 0) writeFileSync(path, doc([...TEXT, 'Just now.']))
    }
    expect(await land()).toMatchObject({ status: 'done', made: 1 })
    expect(text()).toBe(doc([...TEXT.with(1, 'Lunch is a buffet.'), 'Just now.']))
    expect(world.copies()).toHaveLength(2)
    expect(await revert()).toEqual(OK)
    expect(text()).toBe(doc([...TEXT, 'Just now.']))
  })

  it('again and again is waited for', async () => {
    let saves = 0
    world.beforeReplace = (at) => {
      if (at === path) writeFileSync(path, doc([...TEXT, `Save ${++saves}.`]))
    }
    expect(await land()).toEqual({ status: 'wait', for: 'held' })
    expect(saves).toBe(3)
    expect(text()).toBe(doc([...TEXT, 'Save 3.']))
    expect(world.copies()).toEqual([])
  })

  it('by an editor that waited for its turn has both in the end', async () => {
    world.states.set(path, 'clean')
    let save: Promise<void> | null = null
    world.beforeReplace = (at) => {
      if (at !== path) return
      save ??= withDocumentWriteLock(path, async () =>
        writeFileSync(path, doc([...TEXT, 'Typed.'])),
      )
    }
    expect(await land()).toMatchObject({ status: 'done' })
    expect(text()).toBe(doc([...TEXT.with(1, 'Lunch is a buffet.'), 'Typed.']))
    expect((await changes())!.runs).toHaveLength(1)
  })
})

describe('a document that is not changed', () => {
  const refused = (why: string) => ({ status: 'refused', why })

  it('became a reference document, a hidden one or a link while it was worked on', async () => {
    const turns: [string, () => void, () => void][] = [
      ['reference', () => world.references.add('sub/a.md'), () => world.references.clear()],
      ['hidden-file', () => world.hidden.add('sub/a.md'), () => world.hidden.clear()],
      ['cloud-only', () => world.cloudOnly.add(path), () => world.cloudOnly.clear()],
      [
        'linked-file',
        () => linkSync(path, join(world.outside, 'a.md')),
        () => unlinkSync(join(world.outside, 'a.md')),
      ],
    ]
    for (const [why, turn, back] of turns) {
      world.beforeReplace = (at) => {
        if (at === path) turn()
      }
      expect(await land()).toEqual(refused(why))
      world.beforeReplace = null
      expect(await land()).toEqual(refused(why))
      expect(await heldBy()).toBeNull()
      expect([text(), world.copies()]).toEqual([doc(TEXT), []])
      back()
    }
  })

  it('is gone', async () => {
    renameSync(path, world.path('sub/b.md'))
    expect(await land()).toEqual(refused('gone'))
    expect(await mayChange('edit')).toBe('gone')
    expect(await land([BUFFET], { relPath: '../outside/a.md' })).toEqual(refused('gone'))
  })

  it('tracks its changes or hides something by now', async () => {
    path = world.write('b.docx', '')
    writeFileSync(path, TRACKED)
    const word = { ...about('b.docx'), base: wordOf(textPara('Lunch is a box.')) }
    expect(await land([{ at: 1, text: 'No.' }], word)).toEqual(refused('tracked'))
    expect(readFileSync(path)).toEqual(Buffer.from(TRACKED))

    path = world.path('sub/a.md')
    writeFileSync(path, `${HIDING}\n\n${doc(TEXT)}`)
    expect(await land()).toEqual(refused('hides'))
    expect([text(), world.copies()]).toEqual([`${HIDING}\n\n${doc(TEXT)}`, []])
  })

  it('stays as it is when there is no room for its copy, or for the new file', async () => {
    world.onWrite = (at) => {
      if (at.startsWith(world.copiesDir())) throw failed('ENOSPC')
    }
    expect(await land()).toEqual({ status: 'failed', why: 'no-copy' })
    world.onWrite = (at) => {
      if (at === path) throw failed('ENOSPC')
    }
    expect(await land()).toEqual({ status: 'failed', why: 'write-failed' })
    expect([text(), world.copies()]).toEqual([doc(TEXT), []])
  })

  it('is one the changes were not made for', async () => {
    expect(await land([{ at: 99, text: 'x' }])).toEqual({ status: 'failed', why: 'check-failed' })
    expect(world.logged.join()).not.toContain('Lunch')
  })
})

describe('what may be changed or copied', () => {
  const both = async (relPath?: string) => [
    await mayChange('edit', relPath),
    await mayChange('copy', relPath),
  ]
  beforeEach(() => {
    world.aligner = createAligner({ ...world.deps, reader: readerWithoutThreads() })
  })

  it('is not a reference document, which may be copied', async () => {
    expect(await both()).toEqual([null, null])
    world.references.add('sub/a.md')
    expect(await both()).toEqual(['reference', null])
  })

  it('is not a read-only one, nor one with a second name, which may be copied', async () => {
    chmodSync(path, 0o444)
    expect(await both()).toEqual(['read-only', null])
    chmodSync(path, 0o666)
    linkSync(path, join(world.outside, 'a.md'))
    expect(await both()).toEqual(['linked-file', null])
  })

  it('is nothing behind a link, hidden, in the cloud, damaged or of another kind', async () => {
    world.write('c.txt', 'x')
    world.write('d.docx', 'x')
    expect(await both('c.txt')).toEqual(['unsupported', 'unsupported'])
    expect(await both('d.docx')).toEqual(['damaged', 'damaged'])
    expect(await both('.ieumoffice/bundle.json')).toEqual(['gone', 'gone'])
    world.cloudOnly.add(path)
    expect(await both()).toEqual(['cloud-only', 'cloud-only'])
    world.cloudOnly.clear()
    world.hidden.add('sub/a.md')
    expect(await both()).toEqual(['hidden-file', 'hidden-file'])
    writeFileSync(join(world.outside, 'e.md'), 'secret')
    if (world.link(world.outside, world.path('out'), 'junction')) {
      expect(await both('out/e.md')).toEqual(['linked-file', 'linked-file'])
    }
  })

  it('is no document that hides something or tracks its changes', async () => {
    writeFileSync(world.path('t.docx'), TRACKED)
    expect(await both('t.docx')).toEqual(['tracked', 'tracked'])
    writeFileSync(path, `${HIDING}\n\n${doc(TEXT)}`)
    expect(await both()).toEqual(['hides', 'hides'])
  })
})

describe('the app ends while it puts changes in', () => {
  /** What is on disk when the app ends at a moment of its writes, and a new start on it */
  const dieAt = async (isMoment: (at: string, isDone: boolean) => boolean, act: () => unknown) => {
    const { writeFile } = world.deps
    const saved = join(world.base, 'saved')
    let isDead = false
    const look = (at: string, isDone: boolean) => {
      if (isDead || !isMoment(at, isDone)) return
      isDead = true
      cpSync(world.dataDir, join(saved, 'data'), { recursive: true })
      cpSync(path, join(saved, 'a.md'))
    }
    world.deps.writeFile = async (at, data, last) => {
      look(at, false)
      await writeFile(at, data, last)
      look(at, true)
    }
    world.start()
    await act()
    expect(isDead).toBe(true)
    rmSync(world.dataDir, { recursive: true })
    cpSync(join(saved, 'data'), world.dataDir, { recursive: true })
    cpSync(join(saved, 'a.md'), path)
    rmSync(saved, { recursive: true })
    world.deps.writeFile = writeFile
    world.start()
  }
  const both = [BUFFET, MORE]
  const AFTER = `${with2('Lunch is a buffet.')}\nBring a cup.\n`

  it.each([
    ['with the copy written', (at: string, isDone: boolean) => at.endsWith('.copy') && isDone],
    ['with the record written', (at: string, isDone: boolean) => at.endsWith('.json') && isDone],
    ['right before the document', (at: string, isDone: boolean) => at === path && !isDone],
  ])('%s: nothing of it happened, and it is done anew', async (_name, isMoment) => {
    await dieAt(isMoment, () => land(both))
    expect(text()).toBe(doc(TEXT))
    expect(await landed(both)).toBeNull()
    expect(await changes()).toBeNull()
    await world.aligner.cleanUp()
    expect(world.copies()).toEqual([])
    expect(await land(both)).toMatchObject({ status: 'done', made: 2 })
    expect(text()).toBe(AFTER)
  })

  it('right after the document: it is there once, however often it is asked for', async () => {
    await dieAt(
      (at, isDone) => at === path && isDone,
      () => land(both),
    )
    expect(text()).toBe(AFTER)
    expect(await landed(both)).toMatchObject({ status: 'done', made: 2 })
    // an added line would be there twice
    expect(await land(both)).toMatchObject({ status: 'done', made: 2, left: 0 })
    expect(text()).toBe(AFTER)
    expect((await changes())!.runs).toHaveLength(1)
    expect(await revert()).toEqual(OK)
    expect(text()).toBe(doc(TEXT))
    // taken back, it may be asked for again
    expect(await land(both)).toMatchObject({ status: 'done', made: 2 })
  })

  it('and the person edits it before anybody looks: nobody claims to know', async () => {
    await dieAt(
      (at, isDone) => at === path && isDone,
      () => land(both),
    )
    writeFileSync(path, `${AFTER}\nMine.\n`)
    expect(await land(both)).toEqual({ status: 'failed', why: 'unsure' })
    expect(text()).toBe(`${AFTER}\nMine.\n`)
    expect((await changes())!.runs).toHaveLength(1)
  })
})

describe('on Windows', () => {
  it.runIf(process.platform === 'win32')('a file that is held is no denied one', async () => {
    const holder = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `$f=[IO.File]::Open('${path}','Open','ReadWrite','Read'); 'held'; [Console]::In.ReadLine()`,
      ],
      { windowsHide: true },
    )
    try {
      await new Promise((resolve) => holder.stdout.once('data', resolve))
      expect(await open(path, 'r+').catch(({ code }) => code)).toBe('EBUSY')
      expect(await heldBy()).toBe('held')
      expect(await land()).toEqual({ status: 'wait', for: 'held' } satisfies Landed)
      expect(await mayChange('edit')).toBeNull()
    } finally {
      const ended = new Promise((resolve) => holder.once('exit', resolve))
      holder.stdin.end('\n')
      await ended
    }
    expect(await land()).toMatchObject({ status: 'done' })
  })

  it.runIf(process.platform === 'win32')(
    'one that nobody may write is not waited for',
    async () => {
      const user = execFileSync('whoami', { encoding: 'utf8' }).trim()
      execFileSync('icacls', [path, '/deny', `${user}:(WD,AD)`])
      try {
        expect(await heldBy()).toBeNull()
        expect(await mayChange('edit')).toBe('read-only')
        expect(await land()).toEqual({ status: 'refused', why: 'read-only' })
      } finally {
        execFileSync('icacls', [path, '/remove:d', user])
      }
    },
  )
})
