import { useCallback, useMemo, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import type { ProjectId } from '@genoffice/project-store'
import type {
  BundleDone,
  BundleSnapshot,
  DocumentRole,
  DocumentRow,
} from '@genoffice/project-store/bundle-api'
import { openGenerateWithPaths } from '../generate/home-entry'
import { useProjectTabText } from '../i18n/project-tab'
import { diskPath, nameOf } from './document-path'
import type { DocumentActions } from './document-rows'
import { DocumentSection } from './DocumentSection'
import { doneText } from './done-text'
import { rowMain } from './focus'
import { QuickLook } from './QuickLook'
import { ReferenceSection, shownReferences } from './ReferenceSection'
import type { DraggedDocument } from './section-drop'
import { SharedSection } from './SharedSection'
import type { ShowView } from './views'

export interface DocumentsViewProps {
  projectId: ProjectId
  snapshot: BundleSnapshot
  /** on screen; it stays mounted under the other views */
  active: boolean
  aiOn: boolean
  reload: () => Promise<void>
  onShow: ShowView
}

/** The project tab's first screen: the shared content, the documents made, the reference documents */
export function DocumentsView(props: DocumentsViewProps): ReactElement {
  const { projectId, snapshot, active, aiOn, reload, onShow } = props
  const tx = useProjectTabText('documents')
  const shell = useProjectTabText('shell')
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)
  const [traced, setTraced] = useState<string | null>(null)
  const [dragged, setDragged] = useState<DraggedDocument | null>(null)
  const [previewed, setPreviewed] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const { folderPath } = snapshot.project
  const readOnly = snapshot.newer || snapshot.unwritable

  const act = async (call: () => Promise<BundleDone> | undefined): Promise<boolean> => {
    setMessage(null)
    let status: BundleDone['status'] | undefined
    try {
      status = (await call())?.status
    } catch {
      status = undefined
    }
    if (status !== 'ok') setMessage({ text: doneText(shell, status), failed: true })
    // a refusal too can mean that the screen is behind
    await reload()
    return status === 'ok'
  }

  const open = async (path: string): Promise<void> => {
    setMessage(null)
    let opened = false
    try {
      opened = (await window.projectBundleApi?.openDocument({ projectId, path }))?.status === 'ok'
    } catch {
      // said below
    }
    if (!opened) setMessage({ text: tx('openFailed', { name: nameOf(path) }), failed: true })
  }

  const hideFromAi = async (path: string): Promise<void> => {
    const done = await act(() => window.projectFolderApi?.addIgnore({ projectId, relPath: path }))
    if (done) setMessage({ text: tx('hidden', { name: nameOf(path) }), failed: false })
  }

  const answerDiffers = async (row: DocumentRow, answer: 'align' | 'keep'): Promise<void> => {
    const shared = row.state.kind === 'differs' ? row.state.shared : []
    const done = await act(() =>
      window.projectBundleApi?.answerDiffers({ projectId, path: row.path, answer }),
    )
    if (done && answer === 'align') onShow({ kind: 'align', shared })
  }

  const actions: DocumentActions = {
    open: (path) => void open(path),
    preview: setPreviewed,
    reveal: (path) => void window.aiOffice.revealPath(diskPath(folderPath, path)),
    makeNew: (path) => openGenerateWithPaths([diskPath(folderPath, path)]),
    ...(!readOnly && {
      setRole: (path: string, role: DocumentRole) => {
        setDragged(null)
        void act(() =>
          window.projectBundleApi?.setRoles({ projectId, documents: [{ path, role }] }),
        )
      },
    }),
    ...(!snapshot.unwritable && { hideFromAi: (path: string) => void hideFromAi(path) }),
    answerDiffers: (row, answer) => void answerDiffers(row, answer),
    tryAgain: () => void reload(),
    onShow,
  }

  const onSeenMove = useCallback(
    (path: string) => {
      window.projectBundleApi?.seenMove({ projectId, path }).catch(() => undefined)
    },
    [projectId],
  )
  const sharedNames = useMemo(
    () => new Map(snapshot.shared.map((row) => [row.id, row.name])),
    [snapshot.shared],
  )
  const tracedName = traced === null ? undefined : sharedNames.get(traced)
  const paths = [...snapshot.made, ...shownReferences(snapshot.reference)].map((row) =>
    diskPath(folderPath, row.path),
  )

  return (
    <div ref={box} className="project-view is-documents">
      {readOnly && (
        <p className="project-notice" role="note">
          {shell(snapshot.newer ? 'newer' : 'unwritable')}
        </p>
      )}
      <div className="project-messages" role={message?.failed ? 'alert' : 'status'}>
        {message && <p className="project-notice">{message.text}</p>}
      </div>
      <SharedSection
        projectId={projectId}
        snapshot={snapshot}
        readOnly={readOnly}
        aiOn={aiOn}
        traced={tracedName === undefined ? null : traced}
        onTrace={setTraced}
        onShow={onShow}
        reload={reload}
        act={act}
      />
      <DocumentSection
        rows={snapshot.made}
        actions={actions}
        sharedNames={sharedNames}
        trace={
          traced !== null && tracedName !== undefined ? { id: traced, name: tracedName } : null
        }
        dragged={dragged}
        onDrag={setDragged}
        active={active}
        onSeenMove={onSeenMove}
      />
      <ReferenceSection
        rows={snapshot.reference}
        otherCount={snapshot.otherCount}
        actions={actions}
        sharedNames={sharedNames}
        aiOn={aiOn}
        dragged={dragged}
        onDrag={setDragged}
      />
      {previewed !== null &&
        active &&
        createPortal(
          <QuickLook
            path={diskPath(folderPath, previewed)}
            paths={paths}
            onStep={(path) => {
              const rows = [...snapshot.made, ...snapshot.reference]
              const next = rows.find((row) => diskPath(folderPath, row.path) === path)
              if (!next || !box.current) return
              setPreviewed(next.path)
              rowMain(box.current, `document:${next.path}`)?.focus()
            }}
            onOpen={() => {
              setPreviewed(null)
              actions.open(previewed)
            }}
            onClose={() => setPreviewed(null)}
          />,
          document.body,
        )}
    </div>
  )
}
