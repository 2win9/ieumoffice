import type { ReactElement } from 'react'
import { useProjectTabText } from '../i18n/project-tab'
import { ViewHead } from './ViewHead'
import type { BundleViewProps } from './views'

export type SuggestionsViewProps = BundleViewProps

/** Values the documents repeat, to be taken into the shared content */
export function SuggestionsView({ onBack }: SuggestionsViewProps): ReactElement {
  const tx = useProjectTabText('suggest')
  return <ViewHead title={tx('title')} onBack={onBack} />
}
