/**
 * The shell's side of the projects' linked documents (decision 0287): what the service needs
 * to know of tabs, detached windows, recovery copies, the search index and the records of made
 * documents, and the events of the app it has to hear. What the documents hold and what may be
 * changed is decided in `projects/bundle/`.
 */
import { randomBytes } from 'node:crypto'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { app, dialog, ipcMain, type BrowserWindow, type WebContents } from 'electron'
import {
  RECOVERY_EDITOR_KINDS,
  withRecentFileDialogPolicy,
  withoutUnsavedFiles,
  fileHasUnsavedChanges,
} from '@genoffice/electron-utils'
import { aiRunningIn } from '@genoffice/electron-utils/ai-activity'
import { writeJsonAtomic } from '@genoffice/electron-utils/atomic-write'
import { onDocumentWritten } from '@genoffice/electron-utils/document-saved'
import type { Lang } from '@genoffice/i18n'
import type { ProjectId } from '@genoffice/project-store'
import type { BundleDone, WorkspaceView } from '@genoffice/project-store/bundle-api'
import { hwpMemoModalOpen } from '../../../hwp/src/main/hwp-main'
import { readProjectsSettings } from './app-settings'
import { atomicWriteFile } from './atomic-write'
import { detachedFilePaths, findDetachedTabByPath } from './detached-windows'
import type { DocumentLink } from './document-links'
import { documentLinks } from './document-links-shell'
import type { FileIndexStore } from './file-index/store'
import type { KbRunScopes } from './knowledge-base'
import type { OpenState } from './projects/bundle/aligner'
import type { BundleGuide } from './projects/bundle/documents'
import { registerProjectBundleIpc, type BundleIpcController } from './projects/bundle/ipc'
import { createBundleReader } from './projects/bundle/reader'
import { createBundleService, type BundleService } from './projects/bundle/service'
import { STATE_FILE } from './projects/bundle/state'
import bundleWorkerPath from './projects/bundle/worker?modulePath'
import type { CachedFileLister, CloudOnlyResolver } from './projects/project-files'
import type { ProjectWindow } from './projects/project-ipc'
import { shellRecoveryStore } from './recovery-shell'
import { canonicalPath, type TabManager } from './tab-manager'

export interface ProjectBundlesDeps {
  guide(): BundleGuide
  scopes(): Pick<KbRunScopes, 'projectOf'>
  settingsPath(): string
  tabs(): TabManager | null
  files: CachedFileLister
  resolveCloudOnly: CloudOnlyResolver
  /** the search index, null while it cannot be had */
  index(): FileIndexStore | null
  /** a file changed: the index reads it again */
  refreshIndex(): void
  recentFiles(): readonly string[]
  saveFolder(): string
  language(): Lang
  windowOf(sender: number): ProjectWindow | null
  dialogParent(): BrowserWindow | null
  /** opens a document in a tab; whether one shows it now */
  openDocument(path: string): Promise<boolean>
  openWorkspace(projectId: ProjectId, view?: WorkspaceView): BundleDone
  /** a project tab asked for its project */
  listens(sender: number): void
  /** follows the close and the reloads of a page that asked for something */
  track(contents: WebContents): void
  send(target: number, channel: string, payload: unknown): boolean
  alignMarksChanged(path: string): void
}

/** The folders of the projects are asked for many times in one reading */
const PROJECTS_KEPT_MS = 1_000
/** Old copies are looked for once the app has started, not while it does */
const CLEAN_UP_AFTER_MS = 10_000

const log = (message: string, error?: unknown): void => console.warn(message, error ?? '')

function isFolder(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

export class ProjectBundles {
  private made: BundleService | null = null
  private ipc: BundleIpcController | null = null
  private listed: { at: number; projects: { id: ProjectId; root: string }[] } | null = null
  private isClosed = false

  constructor(private readonly deps: ProjectBundlesDeps) {}

  /** Made on first use: it needs the final app data folder */
  get service(): BundleService {
    return (this.made ??= this.make())
  }

  private make(): BundleService {
    const { deps } = this
    const userData = app.getPath('userData')
    const indexedText = (path: string, { mtimeMs, size }: { mtimeMs: number; size: number }) =>
      deps.index()?.textAsOf(path, mtimeMs, size) ?? null
    const service = createBundleService({
      guide: deps.guide(),
      reader: createBundleReader({ workerPath: bundleWorkerPath, indexedText, log }),
      dataDir: userData,
      statePath: join(userData, STATE_FILE),
      writeState: writeJsonAtomic,
      platform: process.platform,
      now: Date.now,
      newId: () => randomBytes(12).toString('base64url'),
      projects: () => this.projects(),
      files: deps.files,
      filesChanged: () => deps.files.invalidate(),
      fileWritten: deps.refreshIndex,
      resolveCloudOnly: deps.resolveCloudOnly,
      indexedText,
      sourcesOf: (path) => documentLinks()?.sourcesOf(path) ?? [],
      recentFiles: deps.recentFiles,
      isShown: (path) => (deps.tabs()?.webContentsIdsShowing(path).length ?? 0) > 0,
      areSaved: async (paths) =>
        (await withoutUnsavedFiles(paths, (path) => path)).length === paths.length &&
        !paths.some((path) => this.isHeld(path)),
      openStateOf: (path) => this.openStateOf(path),
      leftoverCopyOf: (path) => this.leftoverCopyOf(path),
      openPathsOf: (path) => this.openPathsOf(path),
      reopenFile: async (path) => (await deps.tabs()?.reopenFile(path)) ?? 'none',
      chooseExportPath: (name) => this.chooseExportPath(name),
      openDocument: deps.openDocument,
      openWorkspace: deps.openWorkspace,
      language: deps.language,
      changed: (projectId) => this.ipc?.changed(projectId),
      log,
      writeFile: atomicWriteFile,
    })
    service.onMarksChanged(deps.alignMarksChanged)
    return service
  }

  // ────────────────────────── what the windows say ──────────────────────────

  private projects(): { id: ProjectId; root: string }[] {
    const now = Date.now()
    if (!this.listed || now - this.listed.at >= PROJECTS_KEPT_MS) {
      const { list } = readProjectsSettings(this.deps.settingsPath())
      const projects = list.flatMap(({ id, path }) => (isFolder(path) ? [{ id, root: path }] : []))
      this.listed = { at: now, projects }
    }
    return this.listed.projects
  }

  private openPathsOf(path: string): string[] {
    const wanted = canonicalPath(path)
    const open = [...(this.deps.tabs()?.openFilePaths() ?? []), ...detachedFilePaths()]
    return open.filter((each) => canonicalPath(each) === wanted)
  }

  /** A close question is up, or a memo is being written: its text is in no document yet */
  private isHeld(path: string): boolean {
    const apart = findDetachedTabByPath(path)
    return (
      (this.deps.tabs()?.isFileHeld(path) ?? false) ||
      (apart?.kind === 'hwp' && hwpMemoModalOpen(apart.webContents.id))
    )
  }

  private async openStateOf(path: string): Promise<OpenState> {
    if (this.openPathsOf(path).length === 0) return 'closed'
    // Word's page has to be asked; everything that can be told at once is told after that
    const isUnsaved = await fileHasUnsavedChanges(path)
    if (findDetachedTabByPath(path)) return 'detached'
    if (isUnsaved || this.isHeld(path)) return 'dirty'
    const showing = this.deps.tabs()?.webContentsIdsShowing(path) ?? []
    if (showing.some(aiRunningIn)) return 'busy'
    return showing.length > 0 ? 'clean' : 'closed'
  }

  private leftoverCopyOf(path: string): boolean {
    try {
      const store = shellRecoveryStore()
      const wanted = canonicalPath(path)
      const isOf = ({ filePath }: { filePath: string | null }) =>
        filePath !== null && canonicalPath(filePath) === wanted
      if (store.listCopies().some(isOf)) return true
      // a copy an earlier version left has no path beside it, only a name made of the spelling
      return [path, ...this.openPathsOf(path)].some((filePath) =>
        RECOVERY_EDITOR_KINDS.some((kind) => store.copyInfo({ kind, filePath }) !== null),
      )
    } catch (error) {
      log('[bundle] nobody can say whether a recovery copy waits', error)
      return true
    }
  }

  private async chooseExportPath(name: string): Promise<string | null> {
    const options = withRecentFileDialogPolicy({ defaultPath: join(this.deps.saveFolder(), name) })
    const parent = this.deps.dialogParent()
    const { canceled, filePath } = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options)
    return canceled || !filePath ? null : filePath
  }

  // ────────────────────────── what happens in the app ──────────────────────────

  registerIpc(): void {
    const { deps } = this
    this.ipc = registerProjectBundleIpc({
      service: () => this.service,
      handle: (channel, handler) =>
        ipcMain.handle(channel, (event, args: unknown) => {
          deps.track(event.sender)
          return handler(event.sender.id, args)
        }),
      windowOf: deps.windowOf,
      send: deps.send,
      listens: deps.listens,
      scopes: deps.scopes,
    })
  }

  /** Once the app is ready and the records of made documents can be read */
  start(): void {
    onDocumentWritten(({ path }) => this.service.documentSaved(path))
    const links = documentLinks()
    // a rename writes the same records under other paths: those were seen
    const keyOf = ({ createdAt, sources }: DocumentLink) => `${createdAt} ${sources.length}`
    const seen = new Set(links?.links().map(keyOf))
    links?.onChange(() => {
      for (const link of links.links()) {
        if (seen.has(keyOf(link))) continue
        seen.add(keyOf(link))
        void this.service.documentMade(link.derived, link.sources)
      }
    })
    setTimeout(() => {
      if (!this.isClosed) this.service.cleanUp().catch((error) => log('[bundle] cleaning', error))
    }, CLEAN_UP_AFTER_MS).unref()
  }

  /** A file or a folder has another path: once for a folder, not for each file in it */
  moved(oldPath: string, newPath: string): void {
    void this.service.moved(oldPath, newPath)
  }

  /** The list of the projects, or where one of them is, changed */
  projectsChanged(): void {
    this.listed = null
  }

  /** The name of a project, or what an AI may see of it, changed */
  projectChanged(projectId: ProjectId): void {
    this.made?.projectChanged(projectId)
  }

  /** The window closed, or loads its page anew */
  forget(sender: number): void {
    this.ipc?.forget(sender)
  }

  close(): void {
    this.isClosed = true
    this.made?.close()
  }
}
