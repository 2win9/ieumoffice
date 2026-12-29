/** Documents changed and copied by the whole work of a project, from the plan to what comes of it */
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { setAiRunGuard } from '@genoffice/electron-utils/ai-run-guard'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDriveRunGuard } from '../src/main/drive/drive-consent'
import type { DocumentJob } from '../src/main/projects/work/types'
import { settingsFor, WorkApp, writes, type Turn } from './helpers/work-app'

let app: WorkApp
const guard = () => {
  const { check } = createDriveRunGuard({
    documentOf: () => null,
    isDrivePath: (path) => app.driveCopies.has(path) || app.work.isFromDrive(path),
    refusal: () => 'no Drive files for this one',
    taskHoldsDrive: (taskId) => app.work.taskHoldsDrive(taskId),
  })
  setAiRunGuard('drive', check)
}
const applied: DocumentJob[] = []
beforeEach(async () => {
  app = await WorkApp.open({ 'sub/plan.md': '# Plan\n\nLunch is a box.\n', 'old.md': '2026\n' })
  guard()
  applied.length = 0
  app.apply = async (job) => {
    applied.push(job)
    return { status: 'done', path: job.base!, made: 1, left: 0 }
  }
  app.model = changes
})
afterEach(async () => {
  setAiRunGuard('drive', null)
  await app.end()
})

/** Changes the last line of a document that is there; a new one is written */
function changes(turn: Turn): void {
  const { request, results, call } = turn
  if (!request.tools?.some(({ name }) => name === 'change_document')) return writes(turn)
  const last = results?.[0]
  if (last === undefined) call('read_document', {})
  else if (last.includes('(Lines ')) {
    const at = Number([...last.matchAll(/^(\d+)\| /gm)].at(-1)![1])
    call('change_document', { changes: [{ at, text: 'changed' }], done: true })
  } else turn.say('changed it')
}
const edit = { how: 'edit', path: 'sub/plan.md', summary: 'a buffet', format: '' }
const copy = { how: 'copy', path: 'old.md', name: '2027', format: '' }
const isOver = () => app.documents().every(({ state }) => ['done', 'stopped'].includes(state.kind))

it('a plan with one of each ends in changes, a copy and a new document', async () => {
  await app.request([edit, copy, 'New'])
  await app.startPlan()
  await app.until(() => app.happened('finished').length === 1)
  expect(app.standing()).toEqual({ 'plan.md': 'done', '2027.md': 'done', 'New.md': 'done' })
  expect(applied).toMatchObject([
    { base: 'sub/plan.md', draft: { changes: [{ at: 2, text: 'changed' }] } },
  ])
  // the run itself writes into no document that is there
  expect(app.disk('sub/plan.md')).toBe('# Plan\n\nLunch is a box.\n')
  expect(app.disk('old.md')).toBe('2026\n')
  expect(app.disk('2027.md')).toBe('changed\n')
  // what a copy was made from is one of its sources
  expect(app.bundle().documents).toContainEqual(
    expect.objectContaining({ path: '2027.md', madeFrom: ['old.md'] }),
  )
})

describe('a document that holds Drive content', () => {
  it.each([
    ['edit', edit, 'sub/plan.md', 'plan.md'],
    ['copy', copy, 'old.md', '2027.md'],
  ])('is not given to a free connection (%s)', async (_how, asked, path, name) => {
    app.driveCopies.add(join(app.root, ...path.split('/')))
    app.settings = settingsFor('gemini')
    await app.request([asked])
    if (app.work.service.open(app.id)?.plan) await app.startPlan()
    await app.until(isOver)
    expect(app.standing()).toEqual({ [name]: 'stopped: drive' })
    expect(app.turns).toEqual([])

    // to another one it is, and what comes of it is marked
    app.settings = settingsFor('anthropic')
    await app.work.service.resume(app.id)
    await app.until(() => app.standing()[name] === 'done')
    if (name === '2027.md') expect(app.work.isFromDrive(join(app.root, name))).toBe(true)
  })
})

it('a document that went while it waited stops alone', async () => {
  await app.request([edit, 'New'])
  rmSync(join(app.root, 'sub/plan.md'))
  await app.startPlan()
  await app.until(isOver)
  expect(app.standing()).toEqual({ 'plan.md': 'stopped: gone', 'New.md': 'done' })
})
