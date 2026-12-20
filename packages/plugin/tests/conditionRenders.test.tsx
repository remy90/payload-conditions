// @vitest-environment jsdom
import type { FormState } from 'payload'
import { act, cleanup, render } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Store = {
  fields: FormState
  listeners: Set<() => void>
}
const store: Store = { fields: {}, listeners: new Set() }
const dispatch = {}
const renders = new Map<string, number>()
const shown = new Map<string, unknown>()
const labelRenders = { n: 0 }
const rowLabel = {
  current: {} as { path: string; rowNumber: number; data: Record<string, unknown> },
}

const setFields = (update: (fields: FormState) => FormState) => {
  act(() => {
    store.fields = update(store.fields)
    store.listeners.forEach((listener) => listener())
  })
}

vi.mock('@payloadcms/ui', () => ({
  // Mirrors use-context-selector: re-render only when the selected value changes by Object.is.
  useFormFields: (selector: (state: [FormState, object]) => unknown) => {
    const subscribe = (listener: () => void) => {
      store.listeners.add(listener)
      return () => store.listeners.delete(listener)
    }
    let last: { fields: FormState; selected: unknown } | undefined
    return useSyncExternalStore(subscribe, () => {
      if (last?.fields === store.fields) return last.selected
      const selected = selector([store.fields, dispatch])
      last = { fields: store.fields, selected }
      return selected
    })
  },
  useField: ({ potentiallyStalePath }: { potentiallyStalePath: string }) => ({
    path: potentiallyStalePath,
    value: store.fields[potentiallyStalePath]?.value ?? null,
    setValue: (value: unknown) => setValue(value),
    showError: false,
    disabled: false,
  }),
  useForm: () => ({
    dispatchFields: () => undefined,
    getFields: () => store.fields,
    setModified: () => undefined,
  }),
  useTranslation: () => ({ t: translator }),
  useConfig: () => ({ config: { blocksMap: {} } }),
  SectionTitle: () => null,
  // Both row labels call this once per render, so it counts their renders.
  useRowLabel: () => {
    labelRenders.n++
    return rowLabel.current
  },
  SelectInput: ({ path, options }: { path: string; options: unknown }) => {
    renders.set(path, (renders.get(path) ?? 0) + 1)
    shown.set(path, options)
    return null
  },
}))

// Echo the English text so label output is readable. Keys are `plugin-questionnaire:<key>`.
const translator = (key: string) => key
const setValue = vi.fn()

const { QuestionCondition } = await import('../src/condition/questionCondition/index.js')
const { OperatorCondition } = await import('../src/condition/operatorCondition/index.js')
const { AnswerCondition } = await import('../src/condition/answerCondition/index.js')
const { QuestionRowLabel } = await import('../src/condition/QuestionRowLabel.js')
const { QuestionnairePageRowLabel } = await import('../src/blocks/QuestionnairePageRowLabel.js')

const base = 'pages.1.conditionGroups.0.conditions.0'
const questionPath = `${base}.questionId`
const operatorPath = `${base}.operator`
const answerPath = `${base}.answerId`

const initial = (): FormState => ({
  title: { value: 'Survey' },
  pages: { rows: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }], value: 3 },
  'pages.0.questions': { rows: [{ id: 'q1' }], value: 1 },
  'pages.0.questions.0.id': { value: 'q1' },
  'pages.0.questions.0.label': { value: 'Pick one' },
  'pages.0.questions.0.answer': { rows: [{ id: 'a', blockType: 'choice' }], value: 1 },
  'pages.0.questions.0.answer.0.hasMany': { value: false },
  'pages.0.questions.0.answer.0.options': { rows: [{ id: 'o1' }], value: 1 },
  'pages.0.questions.0.answer.0.options.0.id': { value: 'o1' },
  'pages.0.questions.0.answer.0.options.0.label': { value: 'Red' },
  'pages.2.questions': { rows: [{ id: 'q3' }], value: 1 },
  'pages.2.questions.0.id': { value: 'q3' },
  'pages.2.questions.0.answer': { rows: [{ id: 'b', blockType: 'text' }], value: 1 },
  'pages.2.questions.0.answer.0.placeholder': { value: 'Type' },
  [questionPath]: { value: 'q1' },
  [operatorPath]: { value: 'equals' },
  [answerPath]: { value: 'o1' },
})

const mountAll = () => {
  const props = (path: string) =>
    ({ path, field: { name: path.split('.').at(-1) }, readOnly: false }) as never
  render(
    <>
      <QuestionCondition {...props(questionPath)} />
      <OperatorCondition {...props(operatorPath)} />
      <AnswerCondition {...props(answerPath)} />
    </>,
  )
}
const count = (path: string) => renders.get(path) ?? 0
const with_ = (path: string, value: unknown) => (fields: FormState) => ({
  ...fields,
  [path]: { ...fields[path], value },
})

beforeEach(() => {
  store.fields = initial()
  store.listeners.clear()
  renders.clear()
  shown.clear()
  setValue.mockClear()
})
afterEach(cleanup)

describe('condition selects subscribe to their own data', () => {
  it.each([
    ['questionnaire title', 'title', 'Survey, renamed'],
    ['a later page text placeholder', 'pages.2.questions.0.answer.0.placeholder', 'Type here'],
  ])('does not re-render when %s changes', (_name, path, value) => {
    mountAll()
    const before = [questionPath, operatorPath, answerPath].map(count)
    const options = [questionPath, operatorPath, answerPath].map((p) => shown.get(p))
    setFields(with_(path, value))
    expect([questionPath, operatorPath, answerPath].map(count)).toEqual(before)
    expect([questionPath, operatorPath, answerPath].map((p) => shown.get(p))).toEqual(options)
  })

  it('updates the question select when a source label changes', () => {
    mountAll()
    expect(shown.get(questionPath)).toEqual([{ value: 'q1', label: 'Pick one' }])
    setFields(with_('pages.0.questions.0.label', 'Favourite colour'))
    expect(shown.get(questionPath)).toEqual([{ value: 'q1', label: 'Favourite colour' }])
  })

  it('updates the operator select when the source hasMany changes', () => {
    mountAll()
    const values = () => (shown.get(operatorPath) as { value: string }[]).map((o) => o.value)
    expect(values()).toEqual(['equals', 'not_equals', 'is_answered', 'is_empty'])
    setFields(with_('pages.0.questions.0.answer.0.hasMany', true))
    expect(values()).toEqual(['in', 'not_in', 'is_answered', 'is_empty'])
  })

  it('updates the answer select when a source option changes', () => {
    mountAll()
    expect(shown.get(answerPath)).toEqual([{ value: 'o1', label: 'Red' }])
    setFields(with_('pages.0.questions.0.answer.0.options.0.label', 'Crimson'))
    expect(shown.get(answerPath)).toEqual([{ value: 'o1', label: 'Crimson' }])
  })

  it('keeps the numbered fallback label for a question without a label', () => {
    store.fields = { ...initial(), 'pages.0.questions.0.label': { value: '' } }
    mountAll()
    expect(shown.get(questionPath)).toEqual([{ value: 'q1', label: 'Question 1' }])
  })
})

describe('answer select with a unary operator', () => {
  it.each(['is_answered', 'is_empty'])('renders nothing for %s', (operator) => {
    store.fields = with_(operatorPath, operator)(store.fields)
    store.fields = with_(answerPath, null)(store.fields)
    mountAll()
    expect(count(answerPath)).toBe(0)
    expect(setValue).not.toHaveBeenCalled()
  })

  it('clears a stored answerId once, without looping', () => {
    store.fields = with_(operatorPath, 'is_answered')(store.fields)
    mountAll()
    expect(count(answerPath)).toBe(0)
    expect(setValue).toHaveBeenCalledTimes(1)
    expect(setValue).toHaveBeenCalledWith(null)
  })

  it('shows the select again when the operator changes back', () => {
    store.fields = with_(operatorPath, 'is_empty')(store.fields)
    mountAll()
    setFields(with_(operatorPath, 'equals'))
    expect(count(answerPath)).toBeGreaterThan(0)
  })
})

describe('text source questions', () => {
  const withText = () => {
    store.fields = {
      ...initial(),
      'pages.0.questions': { rows: [{ id: 'q1' }, { id: 'q2' }], value: 2 },
      'pages.0.questions.1.id': { value: 'q2' },
      'pages.0.questions.1.label': { value: 'Your name' },
      'pages.0.questions.1.answer': { rows: [{ id: 'c', blockType: 'text' }], value: 1 },
      [questionPath]: { value: 'q2' },
      [operatorPath]: { value: 'is_answered' },
      [answerPath]: { value: null },
    }
  }

  it('lists the text question and offers only is answered and is empty', () => {
    withText()
    mountAll()
    expect(shown.get(questionPath)).toEqual([
      { value: 'q1', label: 'Pick one' },
      { value: 'q2', label: 'Your name' },
    ])
    expect((shown.get(operatorPath) as { value: string }[]).map((o) => o.value)).toEqual([
      'is_answered',
      'is_empty',
    ])
    expect(count(answerPath)).toBe(0)
  })

  it('updates the question select when the text label changes', () => {
    withText()
    mountAll()
    setFields(with_('pages.0.questions.1.label', 'Full name'))
    expect(shown.get(questionPath)).toContainEqual({ value: 'q2', label: 'Full name' })
  })
})

describe('row label badges subscribe to their own data', () => {
  const pageProps = {
    blockType: 'page',
    rowLabel: 'Page',
    rowNumber: 0,
    field: { name: 'pages', blocks: [{ slug: 'page', fields: [] }] },
  } as never
  const mountLabels = () => {
    rowLabel.current = { path: 'pages.0', rowNumber: 0, data: { blockType: 'page' } }
    const page = render(<QuestionnairePageRowLabel {...pageProps} />)
    const pageText = () => page.container.textContent
    const pageRenders = labelRenders.n
    rowLabel.current = {
      path: 'pages.0.questions.0',
      rowNumber: 0,
      data: { id: 'q1', label: 'Pick one' },
    }
    const question = render(<QuestionRowLabel />)
    return { pageText, questionText: () => question.container.textContent, pageRenders }
  }
  const usedBy = (fields: FormState): FormState => ({
    ...fields,
    'pages.1.conditionGroups.0.conditions.0.questionId': { value: 'q1' },
  })

  beforeEach(() => {
    labelRenders.n = 0
    store.fields = usedBy(initial())
  })

  it('shows Used by on the page row and the question row', () => {
    const { pageText, questionText } = mountLabels()
    expect(pageText()).toContain('Used by 1 page')
    expect(questionText()).toContain('Used by 1 page')
  })

  it.each([
    ['questionnaire title', 'title', 'Survey, renamed'],
    ['a text placeholder', 'pages.2.questions.0.answer.0.placeholder', 'Type here'],
    ['a page title', 'pages.1.blockName', 'Typed title'],
  ])('does not re-render either label when %s changes', (_name, path, value) => {
    mountLabels()
    const before = labelRenders.n
    setFields(with_(path, value))
    expect(labelRenders.n).toBe(before)
  })

  it('re-renders the labels when a dependent page changes', () => {
    mountLabels()
    const before = labelRenders.n
    setFields((fields) => ({
      ...fields,
      'pages.2.conditionGroups.0.conditions.0.questionId': { value: 'q1' },
    }))
    expect(labelRenders.n).toBeGreaterThan(before)
  })
})
