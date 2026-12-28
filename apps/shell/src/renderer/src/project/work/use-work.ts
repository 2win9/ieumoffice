import { useEffect } from 'react'
import type { ProjectId } from '@genoffice/project-store'
import type { WorkSnapshot } from '@genoffice/project-store/work-api'
import { useAnswer } from '../use-answer'
import { whenChanged } from '../use-bundle'

export interface Work {
  /** null: there is none, or main can't say */
  snapshot: WorkSnapshot | null
  /** main answered, or did not: nothing more is on its way */
  isRead: boolean
  /** asks again now; done when the answer is on screen */
  reload: () => Promise<void>
}

/** The documents the project's AI is asked for, read again whenever they may have changed */
export function useWork(projectId: ProjectId): Work {
  const { answer, failed, load } = useAnswer<WorkSnapshot | null>(
    async () => (await window.projectWorkApi?.open({ projectId })) ?? null,
    projectId,
  )
  useEffect(
    () =>
      whenChanged(
        (soon) =>
          window.projectWorkApi?.onChanged((event) => {
            if (event.projectId === projectId) soon()
          }),
        () => void load(),
      ),
    [projectId, load],
  )
  return { snapshot: answer ?? null, isRead: answer !== undefined || failed, reload: load }
}
