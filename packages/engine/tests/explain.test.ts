import { describe, expect, it } from 'vitest'
import {
  answerLabels,
  evaluatePage,
  explainPages,
  type Condition,
  type Operator,
  type Questionnaire,
} from '../src/index.js'
import { tripQuestionnaire } from './tripFixture.js'

const withAnythingCondition = (condition: Condition): Questionnaire => ({
  ...tripQuestionnaire,
  pages: tripQuestionnaire.pages.map((page) =>
    page.id === 'anything'
      ? { ...page, conditionGroups: [{ match: 'all' as const, conditions: [condition] }] }
      : page,
  ),
})

describe('explainPages', () => {
  it.each<[Operator, string, string | undefined, string[], string, boolean]>([
    ['equals', 'travel', 'plane', ['plane'], 'How are you travelling? is Plane', true],
    ['not_equals', 'travel', 'car', ['plane'], 'How are you travelling? is not Car', true],
    ['in', 'ages', 'under2', ['under2'], 'Which age groups? includes Under 2', true],
    ['not_in', 'ages', 'under2', ['2to11'], 'Which age groups? excludes Under 2', true],
    ['not_in', 'ages', 'under2', [], 'Which age groups? excludes Under 2', false],
    ['is_answered', 'travel', undefined, ['car'], 'How are you travelling? is answered', true],
    ['is_answered', 'travel', undefined, [], 'How are you travelling? is answered', false],
    ['is_empty', 'travel', undefined, [], 'How are you travelling? is empty', true],
    ['is_empty', 'travel', undefined, ['car'], 'How are you travelling? is empty', false],
  ])(
    'explains %s %s with the engine result',
    (operator, questionId, answerId, values, text, pass) => {
      const document = withAnythingCondition({
        questionId,
        operator,
        ...(answerId === undefined ? {} : { answerId }),
      })
      const explanation = explainPages(document)(new Map([[questionId, values]])).at(-1)
      expect(explanation?.pass).toBe(pass)
      expect(explanation?.groups[0].conditions).toEqual([{ text, pass }])
      expect(explanation?.pass).toBe(
        evaluatePage(document, 'anything', new Map([[questionId, values]])),
      )
    },
  )

  it('reports page, group and condition results for several groups', () => {
    const explanation = explainPages(tripQuestionnaire)(
      new Map([
        ['children', ['children-yes']],
        ['travel', ['car']],
      ]),
    )
    const seats = explanation.find((page) => page.id === 'car-seats')
    expect(seats).toEqual({
      id: 'car-seats',
      match: 'all',
      pass: true,
      groups: [
        {
          match: 'all',
          pass: true,
          conditions: [{ text: 'Are you travelling with children? is Yes', pass: true }],
        },
        {
          match: 'any',
          pass: true,
          conditions: [
            { text: 'How are you travelling? is Car', pass: true },
            { text: 'Which age groups? includes Under 2', pass: false },
          ],
        },
      ],
    })
  })

  it('does not match a condition on a later question and keeps the engine result', () => {
    const document = withAnythingCondition({ questionId: 'notes', operator: 'is_empty' })
    expect(explainPages(document)(new Map()).at(-1)?.pass).toBe(false)
  })

  it('falls back to the raw ids for unknown questions and options', () => {
    const document = withAnythingCondition({
      questionId: 'gone',
      operator: 'equals',
      answerId: 'missing',
    })
    expect(explainPages(document)(new Map()).at(-1)?.groups[0].conditions[0].text).toBe(
      'gone is missing',
    )
  })

  it('accepts custom operator labels and keeps English for the rest', () => {
    const document = withAnythingCondition({ questionId: 'travel', operator: 'is_empty' })
    const explain = explainPages(document, {
      operatorLabels: { is_empty: 'est vide', equals: 'est' },
    })
    expect(explain(new Map()).at(-1)?.groups[0].conditions[0].text).toBe(
      'How are you travelling? est vide',
    )
    const other = explainPages(tripQuestionnaire, { operatorLabels: { equals: 'est' } })
    const flight = other(new Map()).find((page) => page.id === 'flight')
    expect(flight?.groups[0].conditions[0].text).toBe('How are you travelling? est Plane')
  })

  it('leaves unconditioned pages passing with no groups', () => {
    expect(explainPages(tripQuestionnaire)(new Map())[0]).toEqual({
      id: 'about',
      match: 'all',
      pass: true,
      groups: [],
    })
  })
})

describe('answerLabels', () => {
  it('summarizes Yes / No, choice and Free text using question labels', () => {
    expect(
      answerLabels(
        tripQuestionnaire,
        new Map([
          ['children', ['children-yes']],
          ['travel', ['plane']],
          ['seat', ['Window, please']],
        ]),
      ),
    ).toEqual([
      { id: 'children', question: 'Are you travelling with children?', value: 'Yes' },
      { id: 'travel', question: 'How are you travelling?', value: 'Plane' },
      { id: 'seat', question: 'Seat preference', value: 'Window, please' },
    ])
  })

  it('joins several selections and keeps unknown ids as written', () => {
    expect(answerLabels(tripQuestionnaire, new Map([['ages', ['under2', 'odd']]]))).toEqual([
      { id: 'ages', question: 'Which age groups?', value: 'Under 2, odd' },
    ])
  })
})
