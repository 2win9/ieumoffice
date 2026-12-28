import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, vi } from 'vitest'
import type { Lang } from '@genoffice/i18n'
import type { ProjectFolderApi } from '@genoffice/project-store'
import type { ProjectBundleApi } from '@genoffice/project-store/bundle-api'
import type { ProjectWorkApi, WorkSnapshot } from '@genoffice/project-store/work-api'
import { LocaleProvider } from '../../src/renderer/src/locale'
import { ProjectApp } from '../../src/renderer/src/project/ProjectApp'
import { fakeAiOffice } from './fake-project-ai'
import {
  fakeBundleBridge,
  fakeFolderBridge,
  PROJECT,
  type FakeBundleBridge,
} from './fake-project-bundle'
import { fakeWorkBridge, type FakeWorkBridge } from './fake-project-work'

/** A project's tab in jsdom with the documents its AI is asked for behind a fake bridge */

const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }

const visible = (node: Element) => !node.closest('[hidden]')

export class WorkPage {
  work!: FakeWorkBridge
  bundle!: FakeBundleBridge
  root!: Root
  /** of the tab: behind another one it is `hidden` */
  visibility: DocumentVisibilityState = 'visible'
  private host!: HTMLDivElement

  /** Before and after every test of the file */
  static use(): WorkPage {
    const page = new WorkPage()
    beforeEach(() => page.open())
    afterEach(() => page.close())
    return page
  }

  private open(): void {
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    this.work = fakeWorkBridge()
    this.bundle = fakeBundleBridge()
    window.projectWorkApi = this.work as unknown as ProjectWorkApi
    window.projectBundleApi = this.bundle as unknown as ProjectBundleApi
    window.projectFolderApi = fakeFolderBridge() as unknown as ProjectFolderApi
    ;(window as unknown as Record<string, unknown>).aiOffice = fakeAiOffice()
    this.visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => this.visibility)
    Element.prototype.scrollTo = () => undefined
    this.host = document.createElement('div')
    document.body.append(this.host)
    this.root = createRoot(this.host)
  }

  private close(): void {
    act(() => this.root.unmount())
    this.host.remove()
    const page = window as unknown as Record<string, unknown>
    for (const name of [
      'projectWorkApi',
      'projectBundleApi',
      'projectFolderApi',
      'aiOffice',
      'aiOfficeEditorChoice',
    ]) {
      delete page[name]
    }
    vi.restoreAllMocks()
    vi.useRealTimers()
  }

  settle(ms = 100): Promise<void> {
    return act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
  }

  async show(snapshot?: WorkSnapshot | null, lang: Lang = 'en'): Promise<void> {
    if (snapshot !== undefined) this.work.snapshot = snapshot
    await act(async () => {
      const app = createElement(ProjectApp, { projectId: PROJECT.id })
      this.root.render(createElement(LocaleProvider, { initial: lang, children: app }))
    })
    await this.settle()
  }

  /** main tells of a change, and answers with this one */
  async update(snapshot: WorkSnapshot): Promise<void> {
    this.work.snapshot = snapshot
    act(() => this.work.changed())
    await this.settle()
  }

  /** AI is turned on or off for the whole app */
  turnAi(on: boolean): void {
    ;(window as unknown as Record<string, unknown>).aiOfficeEditorChoice = {
      get: async () => ({ off: [], aiFeatures: on, locked: false }),
      onChange: () => () => undefined,
    }
  }

  all(selector: string, within: ParentNode = document): HTMLElement[] {
    return [...within.querySelectorAll<HTMLElement>(selector)].filter(visible)
  }

  one<T extends HTMLElement = HTMLElement>(selector: string, within?: ParentNode): T {
    const found = this.all(selector, within)
    if (found.length !== 1) throw new Error(`${found.length} of ${selector}`)
    return found[0] as T
  }

  row(key: string): HTMLElement {
    return this.one(`[data-row="${key}"]`)
  }

  /** the lines of the documents the person makes */
  rows(): (string | undefined)[] {
    return this.all('[aria-labelledby="project-made"] [role="row"]').map((node) => node.dataset.row)
  }

  notice(): string {
    return this.all('.work-notices [role="status"]')
      .map((node) => node.textContent)
      .filter(Boolean)
      .join('\n')
  }

  title(): string | null | undefined {
    return this.all('.project-view-head h2')[0]?.textContent
  }

  buttons(within?: ParentNode): string[] {
    return this.all('button', within).map((node) => node.textContent?.trim() ?? '')
  }

  button(label: string, within: ParentNode = this.one('.project-main')): HTMLButtonElement {
    const found = this.all('button', within).filter((node) => node.textContent?.trim() === label)
    if (found.length !== 1) throw new Error(`${found.length} buttons "${label}"`)
    return found[0] as HTMLButtonElement
  }

  async click(node: HTMLElement): Promise<void> {
    await act(async () => {
      node.focus()
      node.click()
    })
    await this.settle()
  }

  async key(name: string, node: Element = document.activeElement!): Promise<void> {
    await act(
      async () =>
        void node.dispatchEvent(
          new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
        ),
    )
    await this.settle()
  }

  async type(node: HTMLElement, value: string): Promise<void> {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, value)
      node.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
}
