import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test, expect } from '@playwright/test'
import { closeAndSaveVideo, launchShell, screenshotPath, waitForPageWithUrl } from './helpers'

/**
 * WebDAV end to end against a small server in this process: add it in Settings,
 * open a file from the home screen, save it back, and answer the question when
 * someone else changed the file. Like Nextcloud, the server takes its session
 * cookie in place of the password, so a request that carried cookies would let
 * a wrong password through.
 */
const USER = 'me'
const PASSWORD = 'right-password'

interface DavFile {
  text: string
  etag: string
}

function davServer(files: Map<string, DavFile>): Server {
  let counter = 0
  const tag = () => `"e${++counter}"`
  const entry = (path: string, file: DavFile | null) =>
    `<d:response><d:href>${encodeURI(path)}</d:href><d:propstat><d:prop>${
      file
        ? `<d:resourcetype/><d:getcontentlength>${Buffer.byteLength(file.text)}</d:getcontentlength><d:getetag>${file.etag}</d:getetag>`
        : '<d:resourcetype><d:collection/></d:resourcetype>'
    }</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
  return createServer((req, res) => {
    const basic = `Basic ${Buffer.from(`${USER}:${PASSWORD}`).toString('base64')}`
    const signedIn = req.headers.authorization === basic || /sid=1/.test(req.headers.cookie ?? '')
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      if (!signedIn) {
        res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="e2e"' }).end()
        return
      }
      res.setHeader('Set-Cookie', 'sid=1; Path=/')
      const path = decodeURI(req.url ?? '/').replace(/(.)\/$/, '$1')
      const file = files.get(path) ?? null
      const folder = path === '/dav' || [...files.keys()].some((p) => p.startsWith(`${path}/`))
      if (req.method === 'PROPFIND') {
        if (!file && !folder) return void res.writeHead(404).end()
        const below = new Set<string>()
        if (folder && req.headers.depth === '1') {
          for (const p of files.keys()) {
            if (p.startsWith(`${path}/`)) {
              below.add(`${path}/${p.slice(path.length + 1).split('/')[0]}`)
            }
          }
        }
        const body = [entry(path, file), ...[...below].map((p) => entry(p, files.get(p) ?? null))]
        res.writeHead(207, { 'Content-Type': 'application/xml' })
        res.end(`<d:multistatus xmlns:d="DAV:">${body.join('')}</d:multistatus>`)
      } else if (req.method === 'GET') {
        if (!file) return void res.writeHead(404).end()
        res.writeHead(200, { ETag: file.etag }).end(file.text)
      } else if (req.method === 'PUT') {
        const match = req.headers['if-match']
        if ((match && match !== file?.etag) || (req.headers['if-none-match'] === '*' && file)) {
          return void res.writeHead(412).end()
        }
        const saved = { text: Buffer.concat(chunks).toString('utf8'), etag: tag() }
        files.set(path, saved)
        res.writeHead(file ? 204 : 201, { ETag: saved.etag }).end()
      } else {
        res.writeHead(405).end()
      }
    })
  })
}

test('a WebDAV file opens from the home screen and each save goes back to the server', async () => {
  const path = '/dav/Reports/plan.md'
  const files = new Map<string, DavFile>([[path, { text: '# Plan\n\nfirst\n', etag: '"start"' }]])
  const server = davServer(files)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/dav`

  const launched = await launchShell({ onboardingSeen: true, videoDir: 'webdav-open-save' })
  try {
    const { app, page } = launched
    // nothing about WebDAV on the home screen before a server is added
    await expect(page.getByTestId('home-webdav-nav')).toHaveCount(0)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.locator('.set-nav-item', { hasText: 'Integrations' }).click()
    const card = page.getByTestId('webdav-settings')
    await card.getByRole('button', { name: 'Add a server' }).click()
    await card.getByLabel('Name', { exact: true }).fill('Home NAS')
    await card.getByLabel('Server address').fill(url)
    await card.getByLabel('User name').fill(USER)
    const connect = card.getByRole('button', { name: 'Connect', exact: true })
    // plain HTTP has to be confirmed first
    await expect(connect).toBeDisabled()
    await card.getByRole('checkbox').check()
    await card.getByLabel(/password/i).fill(PASSWORD)
    await connect.click()
    await expect(card.getByText(`Home NAS · ${url} · ${USER}`)).toBeVisible()

    // a session cookie from that sign-in must not let a wrong password in
    await card.getByRole('button', { name: 'Add a server' }).click()
    await card.getByLabel('Server address').fill(url)
    await card.getByLabel('User name').fill(USER)
    await card.getByRole('checkbox').check()
    await card.getByLabel(/password/i).fill('wrong')
    await connect.click()
    await expect(card.getByRole('alert')).toContainText('refused the sign-in')
    await card.scrollIntoViewIfNeeded()
    await page.screenshot({ path: screenshotPath('webdav-settings') })
    await card.getByRole('button', { name: 'Cancel' }).click()
    await page.keyboard.press('Escape')

    await page.getByTestId('home-webdav-nav').click()
    const panel = page.getByTestId('webdav-panel')
    await panel.getByRole('button', { name: 'Reports' }).click()
    await expect(panel.getByRole('button', { name: 'plan.md' })).toBeVisible()
    await page.screenshot({ path: screenshotPath('webdav-home') })
    await panel.getByRole('button', { name: 'plan.md' }).click()

    const editorPage = await waitForPageWithUrl(app, '://markdown/')
    const editor = editorPage.locator('.doc-editor')
    await expect(editor.locator('h1')).toHaveText('Plan')
    const type = async (text: string) => {
      await editor.locator('p').first().click()
      await editorPage.keyboard.press('End')
      await editorPage.keyboard.type(text)
      await editorPage.keyboard.press('Control+s')
    }
    await type(' mine')
    await expect.poll(() => files.get(path)!.text, { timeout: 20_000 }).toContain('first mine')

    // someone else changes it: the person is asked, and "copy" leaves their file alone
    await app.evaluate(({ dialog }) => {
      const asked: string[] = []
      ;(globalThis as { davAsked?: string[] }).davAsked = asked
      dialog.showMessageBox = (async (...args: unknown[]) => {
        const options = args[args.length - 1] as { message: string; defaultId?: number }
        asked.push(options.message)
        return { response: options.defaultId ?? 0, checkboxChecked: false }
      }) as typeof dialog.showMessageBox
    })
    files.set(path, { text: 'theirs\n', etag: '"theirs"' })
    await type(' again')
    const copy = '/dav/Reports/plan (copy).md'
    await expect
      .poll(() => files.get(copy)?.text ?? '', { timeout: 20_000 })
      .toContain('mine again')
    expect(files.get(path)!.text).toBe('theirs\n')
    const asked = await app.evaluate(() => (globalThis as { davAsked?: string[] }).davAsked ?? [])
    expect(asked[0]).toContain('was changed on the WebDAV server')
  } finally {
    await closeAndSaveVideo(launched, 'webdav-open-save')
    await new Promise((done) => server.close(done))
  }
})
