/** The Slide Show tab: starting the show, and how it runs. */
import type { ReactNode } from 'react'
import { useI18n, type StringKey } from '../i18n/locale'
import type { ShowSetup } from '../show-auto-advance'
import { BIG, Group, RbCheck } from './ribbon-shared'
import {
  IconCustomShow,
  IconHideSlide,
  IconPlayCurrent,
  IconPlayFromStart,
  IconPresenterView,
  IconRehearse,
  IconSetupShow,
} from './icons'

export interface ShowTab {
  setup: ShowSetup
  onSetup: (patch: Partial<ShowSetup>) => void
  onSlideShow: (fromStart: boolean) => void
  onPresenterView: () => void
  onCustomShow: () => void
  onSetUpShow: () => void
  onRehearse: () => void
  currentHidden: boolean
  onToggleHidden: () => void
}

export function RibbonShowTab({ hasDoc, tab }: { hasDoc: boolean; tab: ShowTab }) {
  const { t } = useI18n()
  const big = (
    label: StringKey,
    icon: ReactNode,
    onClick: () => void,
    tip: StringKey,
    on = false,
  ) => (
    <button
      className={`rb-big${on ? ' active' : ''}`}
      disabled={!hasDoc}
      data-tip={t(tip)}
      onClick={onClick}
    >
      <span className="rb-big-icon">{icon}</span>
      <span>{t(label)}</span>
    </button>
  )
  const check = (
    label: StringKey,
    tip: StringKey,
    key: 'showNarration' | 'useTimings' | 'mediaControls',
  ) => (
    <RbCheck
      label={t(label)}
      title={t(tip)}
      on={tab.setup[key]}
      disabled={!hasDoc}
      onClick={() => tab.onSetup({ [key]: !tab.setup[key] })}
    />
  )
  return (
    <>
      <Group label={t('ribbonGroupStartShow')}>
        {big(
          'ribbonFromBeginning',
          <IconPlayFromStart size={BIG} />,
          () => tab.onSlideShow(true),
          'ribbonFromBeginningTip',
        )}
        {big(
          'ribbonFromCurrent',
          <IconPlayCurrent size={BIG} />,
          () => tab.onSlideShow(false),
          'ribbonFromCurrentTip',
        )}
        {big(
          'ribbonPresenterView',
          <IconPresenterView size={BIG} />,
          tab.onPresenterView,
          'ribbonPresenterViewTip',
        )}
        {big(
          'ribbonCustomShow',
          <IconCustomShow size={BIG} />,
          tab.onCustomShow,
          'ribbonCustomShowTip',
        )}
      </Group>
      <div className="ribbon-sep" />
      <Group label={t('ribbonGroupSetUp')}>
        {big(
          'ribbonSetUpShow',
          <IconSetupShow size={BIG} />,
          tab.onSetUpShow,
          'ribbonSetUpShowTip',
        )}
        {big(
          'ribbonHideSlide',
          <IconHideSlide size={BIG} />,
          tab.onToggleHidden,
          tab.currentHidden ? 'ribbonUnhideSlideTip' : 'ribbonHideSlideTip',
          tab.currentHidden,
        )}
        {big('ribbonRehearse', <IconRehearse size={BIG} />, tab.onRehearse, 'ribbonRehearseTip')}
        <div className="rb-col">
          {check('ribbonPlayNarration', 'ribbonPlayNarrationTip', 'showNarration')}
          {check('ribbonUseTimings', 'ribbonUseTimingsTip', 'useTimings')}
          {check('ribbonMediaControls', 'ribbonMediaControlsTip', 'mediaControls')}
        </div>
      </Group>
    </>
  )
}
