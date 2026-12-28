import { createI18n, defineStrings, type Lang } from '@genoffice/i18n'
import type { WorkNote } from '@genoffice/project-store/work-api'

/**
 * The app's lines of a chat in words. This app words a line on the screen itself; an older one
 * that opens the same chat shows these.
 */

const en = {
  started: 'Started writing documents: {count}',
  made: 'Made {name}',
  madeAsHwpx: 'Made {name}. It could not be made as .hwp, so it is .hwpx.',
  asking: 'Questions about {name}: {count}',
  stopped: 'Documents that were stopped: {count}',
  allMade: 'All new documents are made: {count}',
  answerFailed: 'The closing answer could not be written.',
}

const ko = {
  started: '문서 {count}개를 쓰기 시작했습니다.',
  made: '{name} 문서를 만들었습니다.',
  madeAsHwpx: '{name} 문서를 만들었습니다. .hwp로는 만들 수 없어 .hwpx로 만들었습니다.',
  asking: '{name}에 물어볼 것이 {count}개 있습니다.',
  stopped: '문서 {count}개를 멈췄습니다.',
  allMade: '새 문서 {count}개를 모두 만들었습니다.',
  answerFailed: '마무리 답을 쓰지 못했습니다.',
} satisfies typeof en

// the other languages come with the translation of the whole stage
export const WORK_NOTE_STRINGS = defineStrings({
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

const text = createI18n(WORK_NOTE_STRINGS)

export function workNoteText(lang: Lang, note: WorkNote): string {
  switch (note.note) {
    case 'started':
    case 'stopped':
      return text(lang, note.note, { count: note.count })
    case 'made': {
      const name = note.path.split('/').at(-1) ?? note.path
      return text(lang, note.asHwpx ? 'madeAsHwpx' : 'made', { name })
    }
    case 'asking':
      return text(lang, 'asking', { name: note.name, count: note.count })
    case 'all-made':
      return text(lang, 'allMade', { count: note.count })
    case 'answer-failed':
      return text(lang, 'answerFailed')
  }
}
