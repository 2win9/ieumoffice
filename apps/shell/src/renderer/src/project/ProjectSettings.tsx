import type { ReactElement } from 'react'
import type { ProjectListItem } from '@genoffice/project-store'
import { useProjectTabText } from '../i18n/project-tab'
import { ViewHead } from './ViewHead'
import type { ProjectSettingsSection, ShowView } from './views'

export interface ProjectSettingsProps {
  /** also shown while its folder is gone (`missing`) */
  project: ProjectListItem
  /** the section to open at */
  section: ProjectSettingsSection
  onBack: () => void
  onShow: ShowView
}

/** The project's own settings */
export function ProjectSettings({ onBack }: ProjectSettingsProps): ReactElement {
  const tx = useProjectTabText('settings')
  return <ViewHead title={tx('title')} onBack={onBack} />
}
