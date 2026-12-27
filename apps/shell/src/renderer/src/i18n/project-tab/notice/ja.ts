import type { en } from './en'

export const ja = {
  changed: '「{name}」を {value} に変更しました。',
  changedMore: '「{name}」を {value} に変更しました（ほか {count} 個）。',
  left: '「{project}」のほかの {documents} 文書に、古い内容が {places} か所残っています。',
  linkDiffers: '{file} の「{label}」と違います。',
  linkDiffersFile: '{file} の値と違います。',
  align: 'そろえる箇所を表示',
  keep: 'この文書だけ別にする',
  openFile: '{file} を開く',
  close: '閉じる',
  line: '共通の内容が変わりました',
  reach: '{key} を押すと、このお知らせに移動します。',
} satisfies Record<keyof typeof en, string>
