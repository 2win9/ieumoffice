import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import type { ProjectId, ProjectListItem } from '@genoffice/project-store'
import { useI18n } from '../locale'
import { projectsText } from '../i18n/strings-projects'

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
  if (!project) return <p role="status">{projectsText(lang, 'loadFailed')}</p>
  return (
    <main>
      <h1>{project.name}</h1>
      {project.missing && <p role="status">{projectsText(lang, 'missingNote')}</p>}
    </main>
  )
}
