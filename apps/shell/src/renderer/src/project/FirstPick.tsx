import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type FormEvent,
} from 'react'
import type { ProjectId } from '@genoffice/project-store'
import type {
  BundleSnapshot,
  DocumentRow,
  PickableDocument,
} from '@genoffice/project-store/bundle-api'
import { FileBadge } from '../Home'
import { useProjectTabText } from '../i18n/project-tab'
import { useI18n } from '../locale'
import { folderOf } from './document-path'
import { editedText } from './document-rows'
import { doneText } from './done-text'
import { ViewHead } from './ViewHead'

export interface FirstPickProps {
  projectId: ProjectId
  /** the project as last read: files may have come to the folder since the list was made */
  asOf: BundleSnapshot
  /** the documents picked already */
  made: readonly DocumentRow[]
  /** shown because nothing was picked yet, not because the person asked for it */
  first: boolean
  /** chosen, or left without choosing */
  onDone: (changed: boolean) => void
}

/** Picking the documents that are kept in line with each other */
export function FirstPick({ projectId, asOf, made, first, onDone }: FirstPickProps): ReactElement {
  const tx = useProjectTabText('documents')
  const shell = useProjectTabText('shell')
  const { lang } = useI18n()
  const [documents, setDocuments] = useState<readonly PickableDocument[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [asked, setAsked] = useState(0)
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [current, setCurrent] = useState(0)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const madePaths = useRef(new Set<string>())
  /** the files listed so far: what the person ticked and unticked among them stays */
  const listed = useRef(new Set<string>())
  madePaths.current = new Set(made.map((row) => row.path))

  useEffect(() => {
    let gone = false
    setFailed(false)
    void (async () => {
      try {
        const found = (await window.projectBundleApi?.pickable({ projectId })) ?? []
        if (gone) return
        setDocuments(found)
        const known = listed.current
        listed.current = new Set(found.map((each) => each.path))
        const fresh = found.filter(
          (each) => !known.has(each.path) && (each.picked || madePaths.current.has(each.path)),
        )
        setTicked(
          (last) =>
            new Set([
              ...[...last].filter((path) => listed.current.has(path)),
              ...fresh.map((each) => each.path),
            ]),
        )
      } catch {
        if (!gone) setFailed(true)
      }
    })()
    return () => {
      gone = true
    }
  }, [projectId, asOf, asked])

  const tick = (path: string): void =>
    setTicked((last) => {
      const next = new Set(last)
      if (!next.delete(path)) next.add(path)
      return next
    })

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (busy || !documents || ticked.size === 0) return
    // a file that was never picked stays undecided: editing it here can still make it one of them
    const changes = documents.flatMap(({ path }) => {
      const role = ticked.has(path) ? ('made' as const) : ('reference' as const)
      return ticked.has(path) === madePaths.current.has(path) ? [] : [{ path, role }]
    })
    if (changes.length === 0) return onDone(false)
    setBusy(true)
    setProblem(null)
    try {
      const done = await window.projectBundleApi?.setRoles({ projectId, documents: changes })
      if (done?.status === 'ok') return onDone(true)
      setProblem(doneText(shell, done?.status))
    } catch {
      setProblem(shell('failed'))
    }
    setBusy(false)
  }

  const listKeys = (event: KeyboardEvent): void => {
    const last = (documents?.length ?? 0) - 1
    const steps: Record<string, number> = {
      ArrowDown: Math.min(current + 1, last),
      ArrowUp: Math.max(current - 1, 0),
      Home: 0,
      End: last,
    }
    const next = steps[event.key]
    if (next === undefined) return
    event.preventDefault()
    list.current?.querySelectorAll<HTMLElement>('input')[next]?.focus()
  }

  return (
    <form className="project-view" onSubmit={(event) => void submit(event)}>
      <div>
        <ViewHead title={tx('pickTitle')} quiet={first} />
        <p className="project-lead">{tx('pickLead')}</p>
      </div>
      {failed ? (
        <p className="project-notice" role="alert">
          <span>{shell('readFailed')}</span>
          <button
            type="button"
            className="project-button"
            onClick={() => setAsked((count) => count + 1)}
          >
            {shell('tryAgain')}
          </button>
        </p>
      ) : !documents ? (
        <p className="project-lead" role="status">
          {tx('pickReading')}
        </p>
      ) : documents.length === 0 ? (
        <p className="project-lead">{tx('pickNone')}</p>
      ) : (
        <div className="project-frame">
          <ul ref={list} className="project-rows" aria-label={tx('pickTitle')} onKeyDown={listKeys}>
            {documents.map((each, index) => (
              <li key={each.path}>
                <label className="project-pick" title={each.path}>
                  <input
                    type="checkbox"
                    checked={ticked.has(each.path)}
                    tabIndex={index === current ? 0 : -1}
                    onFocus={() => setCurrent(index)}
                    onChange={() => tick(each.path)}
                  />
                  <span className="project-row-icon">
                    <FileBadge ext={each.ext} size={28} />
                  </span>
                  <span className="project-row-name">
                    <span>{each.name}</span>
                    {folderOf(each.path) && (
                      <span className="project-faint"> {folderOf(each.path)}</span>
                    )}
                  </span>
                  <span className="project-row-state">{editedText(tx, each, lang)}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      {problem && (
        <p className="project-notice" role="alert">
          {problem}
        </p>
      )}
      <div className="project-view-foot">
        <p>{tx('pickLater')}</p>
        <button type="button" className="project-button is-large" onClick={() => onDone(false)}>
          {tx(first ? 'pickSkip' : 'pickCancel')}
        </button>
        {!!documents?.length && (
          <button
            type="submit"
            className="project-button is-large is-primary"
            disabled={busy || ticked.size === 0}
          >
            {tx('pickDone', { count: ticked.size })}
          </button>
        )}
      </div>
    </form>
  )
}
