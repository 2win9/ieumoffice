import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { ProjectId, ProjectListItem } from '@genoffice/project-store'
import { useAiFeaturesOn } from '../ai-features'
import { useI18n } from '../locale'
import { projectTabText, useProjectTabText } from '../i18n/project-tab'
import { projectsText } from '../i18n/strings-projects'
import { AlignView } from './AlignView'
import { ChangesView } from './ChangesView'
import { DocumentsView } from './DocumentsView'
import { FirstPick } from './FirstPick'
import { focusSpot, spotOf, useKeptFocus, type FocusSpot } from './focus'
import { ProjectAiProvider } from './project-ai'
import { ProjectAiPanel } from './ProjectAiPanel'
import { ProjectHead } from './ProjectHead'
import { ProjectSettings } from './ProjectSettings'
import { SuggestionsView } from './SuggestionsView'
import { useBundle } from './use-bundle'
import type { ProjectView } from './views'
import './project.css'

/**
 * What the tab knows of its project: `reading` until main answered the first
 * time, null when the project is not in the list any more. A project whose
 * folder is gone is there, with `missing` set.
 */
export type TabProject = 'reading' | ProjectListItem | null

/** Follows the project's row of the list: a new name, a removal, its folder lost or found */
export function useTabProject(projectId: ProjectId): TabProject {
  const [project, setProject] = useState<TabProject>('reading')
  useEffect(() => {
    const api = window.projectFolderApi
    if (!api) {
      setProject(null)
      return
    }
    let newest = 0
    const read = (): void => {
      const asked = ++newest
      // main answers a project's tab with that project only
      void api.listProjects().then(
        (projects) => {
          if (asked === newest) setProject(projects.find((item) => item.id === projectId) ?? null)
        },
        () => {
          // the last answer stays on screen
        },
      )
    }
    read()
    const stop = api.onProjectChanged((event) => {
      if (event.projectId === projectId) read()
    })
    // a folder deleted or moved elsewhere sends no event
    window.addEventListener('focus', read)
    return () => {
      newest = -1
      stop()
      window.removeEventListener('focus', read)
    }
  }, [projectId])
  return project
}

/** The screen of a project's own tab */
export function ProjectApp({ projectId }: { projectId: ProjectId }): ReactElement {
  const { lang } = useI18n()
  const project = useTabProject(projectId)
  if (project === 'reading') return <div className="boot" />
  if (!project) {
    return (
      <p className="project-notice" role="status">
        {projectTabText(lang, 'settings', 'gone')}
      </p>
    )
  }
  return (
    <ProjectAiProvider key={projectId}>
      <ProjectScreen project={project} />
    </ProjectAiProvider>
  )
}

function ProjectScreen({ project }: { project: ProjectListItem }): ReactElement {
  const { lang } = useI18n()
  const tx = useProjectTabText('shell')
  const aiOn = useAiFeaturesOn()
  const { snapshot, state, reload } = useBundle(project.id)
  const [view, setView] = useState<ProjectView>({ kind: 'documents' })
  /** the settings as last asked for: once opened they stay, with what was typed in them */
  const [settings, setSettings] = useState<Extract<ProjectView, { kind: 'settings' }> | null>(null)
  /** a view asked for again starts anew: a result it still shows is about other places */
  const [asked, setAsked] = useState(0)
  /** the person left the first picking; it can be opened again */
  const [skipped, setSkipped] = useState(false)
  const main = useRef<HTMLElement>(null)
  const { onFocus } = useKeptFocus(main)

  const missing = project.missing || state === 'missing'
  const mayPick = !!snapshot && !snapshot.newer && !snapshot.unwritable
  const firstPick = view.kind === 'documents' && !!snapshot?.firstTime && !skipped && mayPick
  const shown = firstPick ? 'pick' : view.kind

  /** where the person was in the documents when another view opened */
  const left = useRef<{ spot: FocusSpot | null; scroll: number } | null>(null)
  const covered = useRef(false)
  covered.current = view.kind !== 'documents'
  const show = useCallback((next: ProjectView): void => {
    if (!covered.current && next.kind !== 'documents') {
      left.current = {
        spot: spotOf(document.activeElement),
        scroll: main.current?.scrollTop ?? 0,
      }
    }
    setView(next)
    setAsked((count) => count + 1)
    if (next.kind === 'settings') {
      setSettings((last) => ({ ...next, section: next.section ?? last?.section }))
    }
  }, [])
  const back = useCallback((): void => {
    if (shown === 'pick') setSkipped(true)
    setView({ kind: 'documents' })
  }, [shown])

  const before = useRef(shown)
  useLayoutEffect(() => {
    if (before.current === shown) return
    before.current = shown
    const node = main.current
    if (!node) return
    if (shown !== 'documents') {
      node.scrollTop = 0
      return
    }
    const place = left.current
    left.current = null
    node.scrollTop = place?.scroll ?? 0
    focusSpot(node, place?.spot ?? null)
  }, [shown])

  useEffect(
    () =>
      window.projectBundleApi?.onShowView((event) => {
        if (event.projectId === project.id) show({ kind: event.view })
      }),
    [project.id, show],
  )

  // an editor's "[View]" or its picker: a section of the settings, else the documents
  useEffect(
    () =>
      window.projectFolderApi?.onOpenProjectScreen?.(({ projectId, section }) => {
        if (projectId === project.id) {
          show(section ? { kind: 'settings', section } : { kind: 'documents' })
        }
      }),
    [project.id, show],
  )

  useEffect(() => {
    if (shown === 'documents') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      // the AI panel has its own use for the key
      if (event.target instanceof Element && event.target.closest('.project-ai')) return
      back()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [shown, back])

  const viewProps = snapshot && { projectId: project.id, snapshot, onBack: back, onShow: show }
  return (
    <div className="project-tab">
      {aiOn && <ProjectAiPanel project={project} onShow={show} />}
      <main ref={main} className="project-main" tabIndex={-1} onFocus={onFocus}>
        <ProjectHead project={project} onShow={show} />
        <div className="project-column">
          {settings && (
            <ProjectSettings
              project={project}
              section={settings.section ?? 'general'}
              active={view.kind === 'settings'}
              request={settings}
              onBack={back}
              onShow={show}
            />
          )}
          {view.kind !== 'settings' && missing && (
            <p className="project-notice" role="status">
              {projectsText(lang, 'missingNote')}
            </p>
          )}
          {view.kind !== 'settings' && !missing && state === 'failed' && (
            <p className="project-notice" role="alert">
              <span>{tx('readFailed')}</span>
              <button type="button" className="project-button" onClick={() => void reload()}>
                {tx('tryAgain')}
              </button>
            </p>
          )}
          {viewProps && !missing && (
            <>
              {shown === 'pick' && (
                <FirstPick
                  projectId={project.id}
                  asOf={viewProps.snapshot}
                  made={viewProps.snapshot.made}
                  first={firstPick}
                  onDone={(changed) => {
                    if (changed) void reload().then(back)
                    else back()
                  }}
                />
              )}
              {view.kind === 'align' && (
                <AlignView key={asked} {...viewProps} shared={view.shared} path={view.path} />
              )}
              {view.kind === 'changes' && (
                <ChangesView key={view.path} {...viewProps} path={view.path} />
              )}
              {view.kind === 'suggest' && <SuggestionsView {...viewProps} />}
              <div hidden={shown !== 'documents'}>
                <DocumentsView
                  projectId={project.id}
                  snapshot={viewProps.snapshot}
                  active={shown === 'documents'}
                  aiOn={aiOn}
                  reload={reload}
                  onShow={show}
                />
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  )
}
