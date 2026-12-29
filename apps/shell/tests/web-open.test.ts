import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { LANGS } from '@genoffice/i18n'
import type { MessageBoxOptions } from 'electron'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { on: vi.fn() }, dialog: { showMessageBox: vi.fn() } }))

import {
  WEB_OPEN_SCHEME,
  bytesMatchName,
  createWebOpen,
  documentNameOf,
  fetchWebDocument,
  isWebOpenLink,
  parseWebOpenLink,
  webOpenDialogOptions,
} from '../src/main/web-open'
import { WEB_OPEN_STRINGS } from '../src/main/web-open-strings'

const OLE = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0])
const link = (...urls: string[]) =>
  `ieumoffice://open?${urls.map((u) => `url=${encodeURIComponent(u)}`).join('&')}`
// a public address literal: the guard then needs no name lookup
const HOST = 'https://93.184.216.34'
const hwp = (name: string) =>
  new Response(OLE, { headers: { 'content-disposition': `attachment; filename="${name}"` } })

describe('parseWebOpenLink', () => {
  it('reads one or several https addresses, once each', () => {
    expect(parseWebOpenLink(link('https://a.kr/1.hwp', 'https://b.kr/f?no=7&x=1'))).toEqual([
      'https://a.kr/1.hwp',
      'https://b.kr/f?no=7&x=1',
    ])
    expect(parseWebOpenLink(link('https://a.kr/1.hwp', 'https://a.kr/1.hwp'))).toHaveLength(1)
  })

  it.each([
    ['http', link('http://a.kr/1.hwp')],
    ['a local file', link('file:///etc/passwd')],
    ['a sign-in in the address', link('https://bank.kr@evil.kr/1.hwp')],
    ['one bad address among good ones', link('https://a.kr/1.hwp', 'javascript:alert(1)')],
    ['another action', 'ieumoffice://run?url=https%3A%2F%2Fa.kr%2F1.hwp'],
    ['no address', 'ieumoffice://open'],
    ['too many', link(...Array.from({ length: 21 }, (_, i) => `https://a.kr/${i}.hwp`))],
    ['another scheme', 'https://open?url=https%3A%2F%2Fa.kr%2F1.hwp'],
  ])('refuses %s', (_what, value) => {
    expect(parseWebOpenLink(value)).toBeNull()
  })

  it('tells its links from other arguments', () => {
    expect(isWebOpenLink('IEUMOFFICE://open?url=x')).toBe(true)
    expect(isWebOpenLink('C:/a/ieumoffice.docx')).toBe(false)
  })
})

describe('documentNameOf', () => {
  it('prefers the UTF-8 name, then the plain one, then the address', () => {
    const both = `attachment; filename="form.hwp"; filename*=UTF-8''%EC%B4%88%EC%A7%80.hwp`
    expect(documentNameOf('https://a.kr/form', both)).toBe('초지.hwp')
    expect(documentNameOf('https://a.kr/form', 'attachment; filename="form.hwp"')).toBe('form.hwp')
    expect(documentNameOf('https://a.kr/x/%EA%B0%80.PDF?v=1', null)).toBe('가.pdf')
  })

  it('never leaves the folder or hides the type', () => {
    const named = (n: string) => documentNameOf('https://a.kr/f', `attachment; filename="${n}"`)
    expect(named('../../x/evil.hwp')).not.toMatch(/[\\/]|^\./)
    expect(named('a\u202efdp.hwp')).toBe('afdp.hwp')
    expect(named('CON.hwp')).toBe('_CON.hwp')
    for (const bad of [
      'run.exe',
      'page.html',
      'macro.xlsm',
      'x.app',
      '.hwp',
      'noext',
      'a.hwp.command',
    ])
      expect(named(bad), bad).toBeNull()
  })
})

describe('fetchWebDocument', () => {
  it('returns a document whose bytes match its type', async () => {
    const got = await fetchWebDocument(`${HOST}/f`, async () => hwp('a.hwp'))
    expect(got?.name).toBe('a.hwp')
  })

  it('refuses an error page, a failed answer and an internal address', async () => {
    const page = new Response('<html>', {
      headers: { 'content-disposition': 'attachment; filename="a.hwp"' },
    })
    expect(await fetchWebDocument(`${HOST}/f`, async () => page)).toBeNull()
    expect(
      await fetchWebDocument(`${HOST}/a.hwp`, async () => new Response(OLE, { status: 500 })),
    ).toBeNull()
    const inside = vi.fn()
    expect(await fetchWebDocument('https://192.168.0.1/a.hwp', inside)).toBeNull()
    expect(inside).not.toHaveBeenCalled()
  })

  it('does not follow a redirect off https or into the local network', async () => {
    for (const location of ['http://93.184.216.34/a.hwp', 'https://127.0.0.1/a.hwp']) {
      const hops = vi.fn(async () => new Response(null, { status: 302, headers: { location } }))
      expect(await fetchWebDocument(`${HOST}/f`, hops)).toBeNull()
      expect(hops).toHaveBeenCalledTimes(1)
    }
  })

  it('knows each type by its first bytes', () => {
    expect(bytesMatchName('a.hwpx', new Uint8Array([0x50, 0x4b, 3, 4]))).toBe(true)
    expect(bytesMatchName('a.hwpx', OLE)).toBe(false)
    expect(bytesMatchName('a.txt', new Uint8Array([0x61, 0]))).toBe(false)
  })
})

describe('createWebOpen', () => {
  function setup(answer: number) {
    const asked: MessageBoxOptions[] = []
    const opened: string[][] = []
    const fetchImpl = vi.fn(async (url: unknown) =>
      String(url).includes('bad') ? new Response('no', { status: 404 }) : hwp('same.hwp'),
    )
    let n = 0
    const webOpen = createWebOpen({
      lang: () => 'ko',
      window: () => null,
      reveal: () => {},
      save: async (name) => `/save/${++n}-${name}`,
      openPaths: (paths) => opened.push([...paths]),
      ask: async (options) => {
        asked.push(options)
        return answer
      },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    return { webOpen, asked, opened, fetchImpl }
  }

  it('fetches nothing unless the person says open', async () => {
    const { webOpen, asked, opened, fetchImpl } = setup(0)
    webOpen.start()
    webOpen.receive(link(`${HOST}/1`))
    await vi.waitFor(() => expect(asked).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(opened).toEqual([])
  })

  it('opens what arrived and names what did not', async () => {
    const { webOpen, asked, opened } = setup(1)
    webOpen.start()
    webOpen.receive(link(`${HOST}/1`, `${HOST}/bad`, `${HOST}/2`))
    await vi.waitFor(() => expect(asked).toHaveLength(2))
    expect(opened).toEqual([['/save/1-same.hwp', '/save/2-same.hwp']])
    expect(asked[1]!.detail).toBe('93.184.216.34/bad')
  })

  it('keeps a link that arrives before the window, and asks once for a burst', async () => {
    const { webOpen, asked } = setup(0)
    webOpen.receive(link(`${HOST}/1`))
    expect(asked).toHaveLength(0)
    webOpen.start()
    for (let i = 0; i < 5; i++) webOpen.receive(link(`${HOST}/${i}`))
    await new Promise((r) => setTimeout(r, 20))
    expect(asked).toHaveLength(1)
  })
})

describe('the question and the registration', () => {
  it('defaults to cancel and shows the site first', () => {
    const options = webOpenDialogOptions('en', ['https://a.kr/%EC%B4%88.hwp?x=%E2%80%AE'])
    expect([options.defaultId, options.cancelId]).toEqual([0, 0])
    expect(options.detail?.split('\n')[0]).toBe('a.kr/초.hwp?x=')
  })

  it('has every text in every language', () => {
    for (const lang of LANGS)
      for (const text of Object.values(WEB_OPEN_STRINGS[lang])) expect(text, lang).toBeTruthy()
  })

  it('registers the scheme on every platform', () => {
    const read = (path: string) => readFileSync(resolve(import.meta.dirname, '..', path), 'utf8')
    expect(read('electron-builder.cjs')).toContain('schemes: [PACKAGED_APP_NAME]')
    expect(read('electron-builder.cjs')).toContain(`PACKAGED_APP_NAME = '${WEB_OPEN_SCHEME}'`)
    const nsh = read('build/installer.nsh')
    expect(nsh).toContain(`"Software\\Classes\\${WEB_OPEN_SCHEME}" "URL Protocol" ""`)
    expect(nsh).toContain('!insertmacro GenOfficeRegisterWebOpenScheme')
    expect(nsh).toContain('!insertmacro GenOfficeUnregisterWebOpenScheme')
  })
})
