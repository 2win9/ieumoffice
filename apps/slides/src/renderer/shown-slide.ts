/** A slide as the show draws it: without what is not on screen until it plays (a narration, a hidden sound). */
import { useMemo } from 'react'
import type { RenderSlide } from '@genoffice/pptx-render'
import type { ShowTiming } from '../shared/ipc'

export interface ShownSlide<S extends RenderSlide | undefined> {
  /** what the canvas draws */
  drawn: S
  /** what the media layer plays: a narration not among it where the show plays none */
  played: S
  hiddenIds: ReadonlySet<string>
}

const without = <S extends RenderSlide | undefined>(slide: S, ids: ReadonlySet<string>): S =>
  slide && ids.size
    ? ({ ...slide, nodes: slide.nodes.filter((n) => !ids.has(n.sourceId)) } as S)
    : slide

export function useShownSlide<S extends RenderSlide | undefined>(
  slide: S,
  timing: ShowTiming | undefined,
  showNarration: boolean,
): ShownSlide<S> {
  return useMemo(() => {
    const hiddenIds = new Set([...(timing?.hiddenMediaIds ?? []), ...(timing?.narrationIds ?? [])])
    return {
      drawn: without(slide, hiddenIds),
      played: showNarration ? slide : without(slide, new Set(timing?.narrationIds)),
      hiddenIds,
    }
  }, [slide, timing, showNarration])
}
