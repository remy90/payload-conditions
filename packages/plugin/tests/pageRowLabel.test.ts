import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import type { FormState } from 'payload'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuestionnairePageRowLabel } from '../src/blocks/QuestionnairePageRowLabel.js'
import { translate, type TranslationKey } from '../src/translations/index.js'

const state = vi.hoisted(() => ({
  fields: {} as FormState,
  missingTranslations: false,
  status: 'ok',
  tooltip: '',
}))
vi.mock('../src/condition/diagnosticsHooks.js', () => ({
  usePageStatus: () => state.status,
  usePageTooltip: () => state.tooltip,
}))
vi.mock('@payloadcms/ui', () => ({
  SectionTitle: () => null,
  useConfig: () => ({ config: { blocksMap: {} } }),
  useRowLabel: () => ({ path: 'survey.1', rowNumber: 1, data: { blockType: 'page' } }),
  useFormFields: (selector: (args: [FormState]) => unknown) => selector([state.fields]),
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      state.missingTranslations ? key : translate({}, key.split(':')[1] as TranslationKey, options),
  }),
}))

const elements = (node: ReactNode): ReactElement<Record<string, unknown>>[] =>
  Children.toArray(node).flatMap((child) =>
    isValidElement<Record<string, unknown>>(child)
      ? [child, ...elements(child.props.children as ReactNode)]
      : [],
  )
const props: Parameters<typeof QuestionnairePageRowLabel>[0] = {
  blockType: 'page',
  rowLabel: 'Page',
  rowNumber: 1,
  field: { name: 'survey', blocks: [{ slug: 'page', fields: [] }] },
}

beforeEach(() => {
  state.fields = {}
  state.missingTranslations = false
  state.status = 'ok'
  state.tooltip = ''
})

it('renders the current page title error beside its title control', () => {
  state.fields['survey.1.blockName'] = { value: 'Long title', errorMessage: 'Title is too long.' }
  state.fields['survey.0.blockName'] = { value: '', errorMessage: 'Another page error.' }
  const output = elements(QuestionnairePageRowLabel(props))
  expect(output.find((element) => element.props.role === 'alert')?.props.children).toBe(
    'Title is too long.',
  )
})

it.each([
  [1, 1, '1 question', ' · 1 condition group'],
  [2, 2, '2 questions', ' · 2 condition groups'],
])(
  'pluralises the header counts for %i questions and %i groups',
  (questions, groups, questionText, groupText) => {
    state.fields['survey.1.questions'] = { value: questions }
    state.fields['survey.1.conditionGroups'] = { value: groups }
    const summary = elements(QuestionnairePageRowLabel(props)).find(
      (element) => element.type === 'span' && Array.isArray(element.props.children),
    )
    expect(summary?.props.children).toEqual([questionText, groupText])
  },
)

it('uses English counts when the host has no plugin translations', () => {
  state.missingTranslations = true
  state.fields['survey.1.questions'] = { value: 2 }
  state.fields['survey.1.conditionGroups'] = { value: 1 }
  const summary = elements(QuestionnairePageRowLabel(props)).find(
    (element) => element.type === 'span' && Array.isArray(element.props.children),
  )
  expect(summary?.props.children).toEqual(['2 questions', ' · 1 condition group'])
})

it('omits the title error when the field is valid or block names are disabled', () => {
  expect(
    elements(QuestionnairePageRowLabel(props)).some((element) => element.props.role === 'alert'),
  ).toBe(false)
  state.fields['survey.1.blockName'] = { value: 'Long title', errorMessage: 'Title is too long.' }
  const disabled: typeof props = {
    ...props,
    field: {
      name: 'survey',
      blocks: [{ slug: 'page', fields: [], admin: { disableBlockName: true } }],
    },
  }
  expect(
    elements(QuestionnairePageRowLabel(disabled)).some((element) => element.props.role === 'alert'),
  ).toBe(false)
})

const pill = () =>
  elements(QuestionnairePageRowLabel(props)).find((element) => element.props['data-status'])
const usedBy = () =>
  elements(QuestionnairePageRowLabel(props)).find((element) => element.props['data-used-by'])

describe('page status pill', () => {
  it('renders nothing for a healthy page', () => {
    expect(pill()).toBeUndefined()
  })

  it.each([
    ['root', '⚠️ Unreachable', 'var(--theme-error-500)'],
    ['blocked:5', '⚠️ Blocked by Page 5', 'var(--theme-warning-500)'],
    ['incomplete', '⚠️ Incomplete', 'var(--theme-warning-500)'],
  ])('renders %s as "%s"', (status, text, color) => {
    state.status = status
    state.tooltip = 'Because of reasons'
    const element = pill()
    expect(element?.props.children).toBe(text)
    expect(element?.props.title).toBe('Because of reasons')
    expect((element?.props.style as { color: string }).color).toBe(color)
  })

  it('reads the page id from the form to look up its status', () => {
    state.status = 'root'
    state.fields['survey.1.id'] = { value: 'p2' }
    expect(pill()?.props['data-status']).toBe('root')
  })
})

describe('used by pages', () => {
  it('renders nothing when no later page references this page', () => {
    expect(usedBy()).toBeUndefined()
  })

  it.each([
    [[3], 'Used by 1 page', 'Page 4'],
    [[3, 11, 41], 'Used by 3 pages', 'Page 4, Page 12, Page 42'],
  ])('lists pages %j in the tooltip', (pages, text, title) => {
    state.fields['survey.1.questions'] = { rows: [{ id: 'q1' }], value: 1 }
    state.fields['survey.1.questions.0.id'] = { value: 'q1' }
    pages.forEach((page, index) => {
      const base = `survey.${page}.conditionGroups.0.conditions.${index}`
      state.fields[`${base}.questionId`] = { value: 'q1' }
    })
    const element = usedBy()
    expect(element?.props.children).toBe(`· ${text}`)
    expect(element?.props.title).toBe(title)
  })
})
