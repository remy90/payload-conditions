import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { operators, questionnaireIssueCodes } from '@remy90/payload-conditions-engine'
import { Questionnaires } from '../src/index.js'
import { bundledTranslations } from '../src/translations/languages/index.js'
import { en } from '../src/translations/languages/en.js'
import { translate } from '../src/translations/index.js'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const sourceFiles = (path: string): string[] =>
  readdirSync(path, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(`${path}/${entry.name}`)
      : /\.tsx?$/.test(entry.name)
        ? [`${path}/${entry.name}`]
        : [],
  )

const translationKeysIn = (source: string): string[] =>
  [
    ...source.matchAll(
      /(?:label\(\s*|translate\([^,]+,\s*)('[^']+'|[^?,()]+\?\s*'[^']+'\s*:\s*'[^']+')/g,
    ),
  ].flatMap((match) => [...match[1].matchAll(/'([^']+)'/g)].map((key) => key[1]))

it('scans both branches of conditional translation keys', () => {
  expect(
    translationKeysIn("translate({ t }, count === 1 ? 'single' : 'plural', { count })"),
  ).toEqual(['single', 'plural'])
})

it('resolves every translation key used by schema callbacks and source code', () => {
  const keys = new Set<string>()
  const check = (key: string) => {
    expect(key.startsWith('plugin-questionnaire:')).toBe(true)
    const name = key.split(':')[1]
    const names = name in en['plugin-questionnaire'] ? [name] : [`${name}_one`, `${name}_other`]
    for (const englishKey of names) {
      expect(en['plugin-questionnaire']).toHaveProperty(englishKey)
      keys.add(englishKey)
    }
    return key
  }
  const walk = (value: unknown, name = '') => {
    if (
      typeof value === 'function' &&
      ['label', 'description', 'singular', 'plural'].includes(name)
    ) {
      value({ t: check })
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) walk(child, key)
    }
  }
  walk(Questionnaires)
  const sourceKeys = new Set<string>()
  for (const file of sourceFiles(root).filter(
    (file) => !file.includes('/translations/languages/'),
  )) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(/\b([a-zA-Z_]+)\b/g)) sourceKeys.add(match[1])
    expect(source, file).not.toMatch(/placeholder="[^"]+"/)
    for (const key of translationKeysIn(source)) check(`plugin-questionnaire:${key}`)
    for (const match of source.matchAll(/plugin-questionnaire:([a-zA-Z_]+)/g)) check(match[0])
  }
  for (const key of operators) check(`plugin-questionnaire:${key}`)
  for (const key of questionnaireIssueCodes.filter(
    (key) => !['noPages', 'emptyPage', 'emptyGroup', 'blankText'].includes(key),
  ))
    check(`plugin-questionnaire:${key}`)
  expect([...keys]).toEqual(
    expect.arrayContaining([
      'questionCount_one',
      'questionCount_other',
      'groupCount_one',
      'groupCount_other',
    ]),
  )
  for (const key of Object.keys(en['plugin-questionnaire']))
    expect(sourceKeys.has(key), key).toBe(true)
  expect(keys.size).toBeGreaterThan(50)
})

it.each([
  [0, '0 questions', '0 condition groups'],
  [1, '1 question', '1 condition group'],
  [2, '2 questions', '2 condition groups'],
])('pluralises English count labels for %i rows', (count, questions, groups) => {
  expect(translate({}, 'questionCount', { count })).toBe(questions)
  expect(translate({}, 'groupCount', { count })).toBe(groups)
})

it('uses the host translator for validation messages and interpolation', () => {
  const calls: unknown[] = []
  const t = (key: string, options?: Record<string, unknown>) => {
    calls.push([key, options])
    return 'Translated'
  }
  expect(translate({ req: { t } }, 'tooLong', { max: 64 })).toBe('Translated')
  expect(translate({ t }, 'questionCount', { count: 1 })).toBe('Translated')
  expect(translate({ t }, 'groupCount', { count: 2 })).toBe('Translated')
  expect(calls).toEqual([
    ['plugin-questionnaire:tooLong', { max: 64 }],
    ['plugin-questionnaire:page', undefined],
    ['plugin-questionnaire:questionCount', { count: 1 }],
    ['plugin-questionnaire:page', undefined],
    ['plugin-questionnaire:groupCount', { count: 2 }],
  ])
})

it('uses a locale that only defines the other plural form for a count of one', () => {
  const ja: Record<string, string> = { page: 'ページ', questionCount_other: '{{count}}件の質問' }
  const t = (key: string, options?: Record<string, unknown>) => {
    const name = key.replace('plugin-questionnaire:', '')
    const found = ja[name] ?? ja[`${name}_other`]
    if (found === undefined) return key
    return found.replace(/{{(\w+)}}/g, (_, name: string) => String(options?.[name] ?? ''))
  }
  expect(translate({ t }, 'questionCount', { count: 1 })).toBe('1件の質問')
})

it('falls back to English when the translator throws or returns the key', () => {
  const throws = () => {
    throw new Error('missing namespace')
  }
  const echo = (key: string) => key
  expect(translate({ t: throws }, 'questionCount', { count: 1 })).toBe('1 question')
  expect(translate({ t: echo }, 'questionCount', { count: 2 })).toBe('2 questions')
})

const tokens = (text: string) => [...text.matchAll(/{{\w+}}/g)].map((match) => match[0]).sort()
const englishKeys = Object.keys(en['plugin-questionnaire'])

describe.each(Object.entries(bundledTranslations).filter(([language]) => language !== 'en'))(
  'bundled %s translations',
  (language, bundle) => {
    const strings: Record<string, string> = bundle['plugin-questionnaire']
    const expected = englishKeys.filter((key) => language !== 'ja' || !key.endsWith('_one'))

    it('has the English key set, allowing for the plural forms of the locale', () => {
      expect(Object.keys(strings).sort()).toEqual([...expected].sort())
    })

    it('keeps every interpolation token', () => {
      const english: Record<string, string> = en['plugin-questionnaire']
      for (const key of expected) {
        expect(tokens(strings[key]), key).toEqual(tokens(english[key]))
      }
    })
  },
)
