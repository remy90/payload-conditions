import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import type { FormState } from 'payload'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuestionRowLabel } from '../src/condition/QuestionRowLabel.js'
import { translate, type TranslationKey } from '../src/translations/index.js'

const state = vi.hoisted(() => ({ fields: {} as FormState }))
vi.mock('@payloadcms/ui', () => ({
  useRowLabel: () => ({
    path: 'pages.0.questions.0',
    rowNumber: 0,
    data: { id: 'q1', label: 'Pick one' },
  }),
  useFormFields: (selector: (args: [FormState]) => unknown) => selector([state.fields]),
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      translate({}, key.split(':')[1] as TranslationKey, options),
  }),
}))

const elements = (node: ReactNode): ReactElement<Record<string, unknown>>[] =>
  Children.toArray(node).flatMap((child) =>
    isValidElement<Record<string, unknown>>(child)
      ? [child, ...elements(child.props.children as ReactNode)]
      : [],
  )
const badge = () =>
  elements(QuestionRowLabel()).find((element) => element.props['data-used-by'] !== undefined)

const references = (...pages: number[]): FormState =>
  Object.fromEntries(
    pages.map((page) => [
      `pages.${page}.conditionGroups.0.conditions.0.questionId`,
      { value: 'q1' },
    ]),
  )

beforeEach(() => {
  state.fields = {}
})

describe('QuestionRowLabel used-by badge', () => {
  it('shows only the label when no page references the question', () => {
    expect(badge()).toBeUndefined()
    expect(
      elements(QuestionRowLabel()).find((element) => element.props.className === 'row-label')?.props
        .children,
    ).toBe('Pick one')
  })

  it.each([
    [[1], 'Used by 1 page', 'Page 2'],
    [[3, 11, 41], 'Used by 3 pages', 'Page 4, Page 12, Page 42'],
  ])('shows %j as "%s"', (pages, text, title) => {
    state.fields = references(...pages)
    expect(badge()?.props.children).toBe(text)
    expect(badge()?.props.title).toBe(title)
  })
})
