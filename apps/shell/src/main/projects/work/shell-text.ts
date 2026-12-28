import { createI18n, defineStrings } from '@genoffice/i18n'

/** What main itself says about the work: the question before closing, system notifications */

const en = {
  closingMessage: 'The AI is still writing documents.',
  closingDetail:
    'Documents left: {count}. If you close now, they stop, and you can go on with them the next time you open the app.',
  stopAndClose: 'Stop and close',
  keepWriting: 'Keep writing',
  notifyAsking: 'There are questions about {name}.',
  notifyStopped: 'Stopped: {names}',
  notifyFinished: 'All new documents are made: {names}',
  moreNames: '{names} and {count} more',
}

const ko = {
  closingMessage: '문서를 아직 쓰고 있습니다.',
  closingDetail:
    '문서 {count}개가 남았습니다. 지금 닫으면 멈추고, 다음에 열 때 이어서 할 수 있습니다.',
  stopAndClose: '멈추고 닫기',
  keepWriting: '계속 쓰기',
  notifyAsking: '{name}에 물어볼 것이 있습니다.',
  notifyStopped: '멈춘 문서: {names}',
  notifyFinished: '새 문서를 모두 만들었습니다: {names}',
  moreNames: '{names} 외 {count}개',
} satisfies Record<keyof typeof en, string>

// the other languages come with the translation of the whole stage
export const WORK_SHELL_STRINGS = defineStrings({
  zh: en,
  en,
  ja: en,
  ko,
  fr: en,
  de: en,
  es: en,
  th: en,
  id: en,
  ru: en,
  ar: en,
  pt: en,
  it: en,
  pl: en,
  cs: en,
  nl: en,
  ms: en,
  he: en,
  hi: en,
  'zh-TW': en,
  vi: en,
  tr: en,
})

export const workShellText = createI18n(WORK_SHELL_STRINGS)
