import type { ReactElement } from 'react'
import { useProjectTabText } from '../i18n/project-tab'
import { nameOf } from './document-path'
import { ViewHead } from './ViewHead'
import type { BundleViewProps } from './views'

export interface ChangesViewProps extends BundleViewProps {
  /** the document, relative to the project's folder */
  path: string
}

/** What the app changed in one document, to confirm or to take back */
export function ChangesView({ path, onBack }: ChangesViewProps): ReactElement {
  const tx = useProjectTabText('changes')
  return <ViewHead title={tx('title', { name: nameOf(path) })} onBack={onBack} />
}
