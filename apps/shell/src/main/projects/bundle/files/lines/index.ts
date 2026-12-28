import type { LineFormat } from './types'

/** By extension, lowercase, without the dot. A workbook has its own way (`revise/sheet.ts`) */
export const LINE_FORMATS: ReadonlyMap<string, LineFormat> = new Map()
