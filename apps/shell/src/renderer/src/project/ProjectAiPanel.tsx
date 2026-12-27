import type { ReactElement } from 'react'
import type { ProjectListItem } from '@genoffice/project-store'
import { useProjectTabText } from '../i18n/project-tab'
import type { ShowView } from './views'

export interface ProjectAiPanelProps {
  project: ProjectListItem
  /** opens a view in the middle: the places to align, a section of the settings */
  onShow: ShowView
}

/**
 * The AI panel beside the documents. It stays mounted whatever the middle
 * shows, and is not there at all while AI is off.
 */
export function ProjectAiPanel(_props: ProjectAiPanelProps): ReactElement {
  const tx = useProjectTabText('ai')
  return (
    <aside className="project-ai" aria-label={tx('title')}>
      <h2>{tx('title')}</h2>
    </aside>
  )
}
