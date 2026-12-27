/** View tab of the slides ribbon: the views, the masters, what shows around the slide, and its zoom. */
import type { ReactNode } from 'react'
import type { StringKey } from '../i18n/locale'
import type { ViewRibbon } from '../use-view-tools'
import { nextPreset, prevPreset } from '../zoom-steps'
import {
  IconArrangeAll,
  IconFitWindow,
  IconGridSettings,
  IconOutlineView,
  IconPrintLayout,
  IconReadMode,
  IconSlideMaster,
  IconViewShow,
  IconZoom,
  IconZoom100,
  IconZoomIn,
  IconZoomOut,
} from './icons'
import {
  BIG,
  Group,
  RbCheck,
  folding,
  type Props as RibbonProps,
  type RibbonTabCtx,
  type SlidesViewMode,
} from './ribbon-shared'

export type ViewTab = { view: ViewRibbon } & Pick<
  RibbonProps,
  | 'viewMode'
  | 'onViewMode'
  | 'onSlideMaster'
  | 'onZoom'
  | 'onZoomFit'
  | 'showRuler'
  | 'onToggleRuler'
  | 'showNotes'
  | 'onToggleNotes'
  | 'showThumbs'
  | 'onToggleThumbs'
>

const VIEWS: ReadonlyArray<
  readonly [SlidesViewMode, (p: { size: number }) => ReactNode, StringKey, StringKey]
> = [
  ['normal', IconPrintLayout, 'ribbonViewNormal', 'ribbonViewNormalTip'],
  ['outline', IconOutlineView, 'ribbonViewOutline', 'ribbonViewOutlineTip'],
  ['sorter', IconArrangeAll, 'ribbonViewSorter', 'ribbonViewSorterTip'],
  ['reading', IconReadMode, 'ribbonViewReading', 'ribbonViewReadingTip'],
]

export function RibbonViewTab({ rb, tab }: { rb: RibbonTabCtx; tab: ViewTab }) {
  const { t, hasDoc } = rb
  const { view } = tab
  const big = (label: string, icon: ReactNode, onClick: () => void, tip?: string, on = false) => (
    <button
      key={label}
      className={`rb-big${on ? ' active' : ''}`}
      disabled={!hasDoc}
      data-tip={tip}
      onClick={onClick}
    >
      <span className="rb-big-icon">{icon}</span>
      <span>{label}</span>
    </button>
  )
  const small = (label: string, icon: ReactNode, onClick: () => void) => (
    <button className="rb-small" disabled={!hasDoc} onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  )
  const check = (label: StringKey, tip: StringKey, on: boolean, onClick: () => void) => (
    <RbCheck label={t(label)} title={t(tip)} on={on} disabled={!hasDoc} onClick={onClick} />
  )
  return (
    <>
      <Group label={t('ribbonGroupPresentationViews')}>
        {VIEWS.map(([mode, Icon, label, tip]) =>
          big(
            t(label),
            <Icon size={BIG} />,
            () => tab.onViewMode(mode),
            t(tip),
            tab.viewMode === mode,
          ),
        )}
        {big(
          t('ribbonViewMaster'),
          <IconSlideMaster size={BIG} />,
          tab.onSlideMaster,
          t('ribbonViewMasterTip'),
        )}
      </Group>
      <div className="ribbon-sep" />
      <Group
        label={t('ribbonGroupShow')}
        groupId="viewShow"
        collapse={folding(rb, 'viewShow', <IconViewShow size={BIG} />)}
      >
        <div className="rb-check-grid">
          {check('ribbonRuler', 'ribbonRulerTip', tab.showRuler, tab.onToggleRuler)}
          {check('ribbonGridlines', 'ribbonGridlinesTip', view.showGrid, () =>
            view.set({ showGrid: !view.showGrid }),
          )}
          {check('ribbonGuides', 'ribbonGuidesTip', view.showGuides, () =>
            view.set({ showGuides: !view.showGuides }),
          )}
          {check('ribbonNotes', 'ribbonNotesTip', tab.showNotes, tab.onToggleNotes)}
          <RbCheck
            label={t('ribbonThumbnailPane')}
            title={t('ribbonThumbnailPaneTip')}
            on={tab.showThumbs}
            onClick={tab.onToggleThumbs}
          />
        </div>
        {big(t('appCtxGridOptions'), <IconGridSettings size={BIG} />, view.openGridOptions)}
      </Group>
      <div className="ribbon-sep" />
      <Group
        label={t('ribbonGroupZoom')}
        groupId="viewZoom"
        collapse={folding(rb, 'viewZoom', <IconZoom size={BIG} />)}
      >
        {big(t('appCtxZoomDlg'), <IconZoom size={BIG} />, view.openZoom)}
        <div className="rb-col">
          {small(t('ribbonZoomIn'), <IconZoomIn size={18} />, () => tab.onZoom(nextPreset))}
          {small(t('ribbonZoomOut'), <IconZoomOut size={18} />, () => tab.onZoom(prevPreset))}
          {small('100%', <IconZoom100 size={18} />, () => tab.onZoom(1))}
        </div>
        {big(
          t('ribbonFitWindow'),
          <IconFitWindow size={BIG} />,
          tab.onZoomFit,
          t('ribbonFitWindowTip'),
        )}
      </Group>
    </>
  )
}
