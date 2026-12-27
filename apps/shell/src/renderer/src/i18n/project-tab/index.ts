import { useCallback } from 'react'
import {
  brandText,
  format,
  htmlLang,
  platformShortcuts,
  type Lang,
  type Params,
} from '@genoffice/i18n'
import { useI18n } from '../../locale'
import { en as enAi } from './ai/en'
import { en as enAlign } from './align/en'
import { en as enChanges } from './changes/en'
import { en as enDocuments } from './documents/en'
import { en as enNotice } from './notice/en'
import { en as enProposal } from './proposal/en'
import { en as enSettings } from './settings/en'
import { en as enShared } from './shared/en'
import { en as enShell } from './shell/en'
import { en as enSuggest } from './suggest/en'
import { ko as koAi } from './ai/ko'
import { ko as koAlign } from './align/ko'
import { ko as koChanges } from './changes/ko'
import { ko as koDocuments } from './documents/ko'
import { ko as koNotice } from './notice/ko'
import { ko as koProposal } from './proposal/ko'
import { ko as koSettings } from './settings/ko'
import { ko as koShared } from './shared/ko'
import { ko as koShell } from './shell/ko'
import { ko as koSuggest } from './suggest/ko'
import type { ProjectTabGroup, ProjectTabKeys, ProjectTabLanguages } from './types'

export const projectTabStrings: ProjectTabLanguages = {
  en: {
    ai: enAi,
    align: enAlign,
    changes: enChanges,
    documents: enDocuments,
    notice: enNotice,
    proposal: enProposal,
    settings: enSettings,
    shared: enShared,
    shell: enShell,
    suggest: enSuggest,
  },
  ko: {
    ai: koAi,
    align: koAlign,
    changes: koChanges,
    documents: koDocuments,
    notice: koNotice,
    proposal: koProposal,
    settings: koSettings,
    shared: koShared,
    shell: koShell,
    suggest: koSuggest,
  },
}

const pluralRules = new Map<Lang, Intl.PluralRules>()

function pluralCategory(lang: Lang, count: number): Intl.LDMLPluralRule {
  let rules = pluralRules.get(lang)
  if (!rules) pluralRules.set(lang, (rules = new Intl.PluralRules(htmlLang(lang))))
  return rules.select(count)
}

/** `{count, plural, one {# place} few {# places} other {# places}}`, the categories of CLDR */
const PLURAL = /\{(\w+), plural,((?:\s*\w+\s*\{[^{}]*\})+)\s*\}/g

function withPlurals(text: string, lang: Lang, params: Params): string {
  return text.replace(PLURAL, (whole, name: string, forms: string) => {
    const count = Number(params[name])
    if (!Number.isFinite(count)) return whole
    const said = new Map(
      [...forms.matchAll(/(\w+)\s*\{([^{}]*)\}/g)].map(([, category, form]) => [category, form]),
    )
    const form = said.get(pluralCategory(lang, count)) ?? said.get('other')
    return form === undefined ? whole : form.replaceAll('#', String(count))
  })
}

export function projectTabText<G extends ProjectTabGroup>(
  lang: Lang,
  group: G,
  key: ProjectTabKeys[G],
  params: Params = {},
): string {
  const own = projectTabStrings[lang]
  // the plural forms of a text are those of the language it is written in
  const text = (own ?? projectTabStrings.en)[group][key]
  const written = withPlurals(text, own ? lang : 'en', params)
  return format(brandText(platformShortcuts(written), lang), params)
}

export type ProjectTabTextOf<G extends ProjectTabGroup> = (
  key: ProjectTabKeys[G],
  params?: Params,
) => string

/** The strings of one group in the language of the screen */
export function useProjectTabText<G extends ProjectTabGroup>(group: G): ProjectTabTextOf<G> {
  const { lang } = useI18n()
  return useCallback((key, params) => projectTabText(lang, group, key, params), [lang, group])
}
