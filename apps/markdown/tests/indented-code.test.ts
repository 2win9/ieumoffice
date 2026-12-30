import { expect, it } from 'vitest'
import { parseWikiHeads } from '../src/main/wiki-heads'
import { extractTags, extractWikiTargets } from '../src/main/wiki-index'
it.each(['    ', '\t', '  \t'])('excludes indented examples with prefix %j', (indent) => {
  const source = indent + '[[Fake]] #fake ^demo\n\n[[Real]] #real ^real'
  expect(extractWikiTargets(source)).toEqual(['Real'])
  expect(extractTags(source)).toEqual(['real'])
  expect(parseWikiHeads(source).map((entry) => entry.text)).toEqual(['[[Real]] #real'])
})
it('keeps continuations in paragraphs and list items', () => {
  const source = 'Paragraph\n    [[Inside]] #inside\n\n- item\n    [[Nested]] #nested'
  expect(extractWikiTargets(source)).toEqual(['Inside', 'Nested'])
  expect(extractTags(source)).toEqual(['inside', 'nested'])
})

it('does not open a fence on a tab-indented sample', () => {
  const source = '\t~~~\n\n[[Real]] #real'
  expect(extractWikiTargets(source)).toEqual(['Real'])
  expect(extractTags(source)).toEqual(['real'])
})
