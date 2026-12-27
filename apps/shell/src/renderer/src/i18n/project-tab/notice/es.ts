import type { en } from './en'

export const es = {
  changed: 'Has cambiado «{name}» a {value}.',
  changedMore:
    'Has cambiado «{name}» a {value} y {count, plural, one {# valor más} other {# valores más}}.',
  left: 'En «{project}», {documents, plural, one {otro documento (#) conserva} other {otros # documentos conservan}} el contenido antiguo en {places, plural, one {# lugar} other {# lugares}}.',
  linkDiffers: 'No coincide con «{label}» en {file}.',
  linkDiffersFile: 'No coincide con lo que hay en {file}.',
  align: 'Ver lugares por unificar',
  keep: 'Solo en este documento',
  openFile: 'Abrir {file}',
  close: 'Cerrar',
  line: 'Contenido común modificado',
  reach: 'Pulsa {key} para ir a este aviso.',
} satisfies Record<keyof typeof en, string>
