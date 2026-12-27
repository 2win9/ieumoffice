/** What the shell says of a document's windows and copies before the app may write it */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setOpenFilesSource } from '@genoffice/electron-utils'
import { forgetAiRun, noteAiRun } from '@genoffice/electron-utils/ai-activity'
import { noteDocumentWritten } from '@genoffice/electron-utils/document-saved'
import type { AlignerDeps } from '../src/main/projects/bundle/aligner'
import type { BundleServiceDeps } from '../src/main/projects/bundle/service'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface Link {
  derived: string
  sources: string[]
  createdAt: string
  via: 'ai'
}
const shell = vi.hoisted(() => ({
  userData: '',
  given: null as unknown,
  calls: [] as unknown[][],
  detached: new Map<string, { kind: string; id: number }>(),
  memos: new Set<number>(),
  copies: [] as { filePath: string | null }[],
  legacy: new Set<string>(),
  links: [] as unknown[],
  linksChanged: (): void => {},
}))
vi.mock('electron', () => ({
  app: { getPath: () => shell.userData },
  dialog: {},
  ipcMain: { handle: () => {} },
}))
vi.mock('../src/main/projects/bundle/worker?modulePath', () => ({ default: 'worker.js' }))
vi.mock('../../hwp/src/main/hwp-main', () => ({
  hwpMemoModalOpen: (id: number) => shell.memos.has(id),
}))
vi.mock('../src/main/tab-manager', () => ({ canonicalPath: (path: string) => path.toLowerCase() }))
vi.mock('../src/main/detached-windows', () => ({
  detachedFilePaths: () => [...shell.detached.keys()],
  findDetachedTabByPath: (path: string) => {
    const found = shell.detached.get(path)
    return found && { id: 'd', kind: found.kind, webContents: { id: found.id } }
  },
}))
vi.mock('../src/main/recovery-shell', () => ({
  shellRecoveryStore: () => ({
    listCopies: () => shell.copies,
    copyInfo: ({ kind, filePath }: { kind: string; filePath: string }) =>
      kind === 'docs' && shell.legacy.has(filePath) ? {} : null,
  }),
}))
vi.mock('../src/main/document-links-shell', () => ({
  documentLinks: () => ({
    links: () => shell.links,
    sourcesOf: () => [],
    onChange: (listener: () => void) => void (shell.linksChanged = listener),
  }),
}))
vi.mock('../src/main/projects/bundle/service', () => ({
  createBundleService: (deps: unknown) => {
    shell.given = deps
    const noted =
      (name: string) =>
      async (...args: unknown[]) =>
        void shell.calls.push([name, ...args])
    return {
      onMarksChanged: () => {},
      documentSaved: noted('saved'),
      documentMade: noted('made'),
      cleanUp: noted('cleanUp'),
      close: noted('close'),
    }
  },
}))

const { ProjectBundles } = await import('../src/main/project-bundles')

let base: string
let path: string
let tabs: { shown: Map<string, number[]>; unloaded: string[]; held: Set<string> }
let bundles: InstanceType<typeof ProjectBundles>
const given = () => shell.given as BundleServiceDeps & AlignerDeps

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'project-bundles-'))
  shell.userData = base
  path = join(base, 'a.docx')
  writeFileSync(path, '')
  for (const all of [shell.detached, shell.memos, shell.legacy]) all.clear()
  shell.copies = []
  shell.links = []
  shell.calls = []
  tabs = { shown: new Map(), unloaded: [], held: new Set() }
  const manager = {
    openFilePaths: () => [...tabs.shown.keys(), ...tabs.unloaded],
    webContentsIdsShowing: (each: string) => tabs.shown.get(each) ?? [],
    isFileHeld: (each: string) => tabs.held.has(each),
    reopenFile: async () => 'ok',
  }
  bundles = new ProjectBundles({
    tabs: () => manager,
    settingsPath: () => join(base, 'app-settings.json'),
    guide: () => ({}),
    index: () => null,
  } as never)
  void bundles.service
})
afterEach(() => {
  setOpenFilesSource(null)
  bundles.close()
  rmSync(base, { recursive: true, force: true })
})

describe('the state of an open document', () => {
  const state = () => given().openStateOf(path)

  it('is the one that keeps the app from writing it, if there is one', async () => {
    expect(await state()).toBe('closed')
    // a tab that was not loaded yet holds nothing of it
    tabs.unloaded.push(path)
    expect(await state()).toBe('closed')
    tabs.shown.set(path, [7, 8])
    expect(await state()).toBe('clean')
    noteAiRun(8, true)
    expect(await state()).toBe('busy')
    forgetAiRun(8)
    tabs.held.add(path)
    expect(await state()).toBe('dirty')
    tabs.held.clear()
    setOpenFilesSource(async () => [{ filePath: path, dirty: true }])
    expect(await state()).toBe('dirty')
    // nobody can say
    setOpenFilesSource(async () => {
      throw new Error('no answer')
    })
    expect(await state()).toBe('dirty')
    shell.detached.set(path, { kind: 'docs', id: 9 })
    expect(await state()).toBe('detached')
  })

  it('counts for an AI request too, with a memo being written in a window of its own', async () => {
    const other = join(base, 'b.hwp')
    expect(await given().areSaved([path, other])).toBe(true)
    shell.detached.set(other, { kind: 'hwp', id: 9 })
    shell.memos.add(9)
    expect(await given().areSaved([path, other])).toBe(false)
    expect(await given().areSaved([path])).toBe(true)
    setOpenFilesSource(async () => [{ filePath: path, dirty: true }])
    expect(await given().areSaved([path])).toBe(false)
  })
})

describe('a recovery copy that waits', () => {
  it('is found by the file, however it is spelled, and by the name earlier versions gave', () => {
    expect(given().leftoverCopyOf(path)).toBe(false)
    shell.copies = [{ filePath: null }, { filePath: path.toUpperCase() }]
    expect(given().leftoverCopyOf(path)).toBe(true)
    shell.copies = []
    shell.legacy.add(path)
    expect(given().leftoverCopyOf(path)).toBe(true)
  })
})

describe('what the app tells the service', () => {
  it('is each save, and each document it made since the start once', async () => {
    const link = (derived: string, createdAt: string): Link => ({
      derived,
      sources: ['s.md'],
      createdAt,
      via: 'ai',
    })
    shell.links = [link('old.md', '1')]
    bundles.start()
    noteDocumentWritten({ path, webContentsId: 1, auto: true })
    await expect.poll(() => shell.calls).toEqual([['saved', path]])
    shell.links = [link('renamed.md', '1'), link('new.md', '2')]
    shell.linksChanged()
    shell.linksChanged()
    expect(shell.calls.slice(1)).toEqual([['made', 'new.md', ['s.md']]])
  })

  it('names the projects whose folder is there', () => {
    const root = join(base, 'project')
    mkdirSync(root)
    const list = [root, join(base, 'gone')].map((each, n) => ({
      id: `p${n}`,
      path: each,
      pinned: false,
      lastUsedAt: '2027-01-01T00:00:00.000Z',
    }))
    writeFileSync(join(base, 'app-settings.json'), JSON.stringify({ projects: { list } }))
    expect(given().projects()).toEqual([{ id: 'p0', root }])
    rmSync(root, { recursive: true })
    bundles.projectsChanged()
    expect(given().projects()).toEqual([])
  })
})
