import type { ReactElement } from 'react'
import { useProjectTabText } from '../i18n/project-tab'
import { ViewHead } from './ViewHead'
import type { BundleViewProps } from './views'

export interface AlignViewProps extends BundleViewProps {
  /** only the places of these shared items (ids) */
  shared?: string[]
  /** only the places of this document */
  path?: string
}

/** The places where documents still hold an old value */
export function AlignView({ onBack }: AlignViewProps): ReactElement {
  const tx = useProjectTabText('align')
  return <ViewHead title={tx('title')} onBack={onBack} />
}
