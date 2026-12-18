import { describe, expect, it } from 'vitest'
import {
  checkQuestionnaire,
  evaluatePage,
  operators,
  operatorsFor,
  resolveVisibility,
  validateAnswers,
  type Answer,
  type Condition,
  type Question,
} from '../src/index.js'
import { fromPayloadQuestionnaire } from '../src/payload.js'
import { page as fixturePage, questionnaire, yesNoQuestion as fixtureYesNo } from './fixtures.js'

// checkQuestionnaire needs ids that are unique across the whole questionnaire.
const yesNoQuestion = (id: string): Question => ({
  ...fixtureYesNo(id),
  answer: {
    type: 'yesNo',
    yes: { id: `${id}_yes`, label: 'Yes' },
    no: { id: `${id}_no`, label: 'No' },
  },
})
const page = (...args: Parameters<typeof fixturePage>) => {
  const result = fixturePage(...args)
  if (!args[2]?.length) result.conditionGroups = []
  return result
}
const equalsYes = (questionId: string): Condition => ({
  questionId,
  operator: 'equals',
  answerId: `${questionId}_yes`,
})

const choiceQuestion = (id: string, hasMany: boolean): Question => ({
  ...yesNoQuestion(id),
  answer: {
    type: 'choice',
    hasMany,
    options: [
      { id: `${id}_a`, label: 'A' },
      { id: `${id}_b`, label: 'B' },
    ],
  },
})
const textQuestion = (id: string, required = true): Question => ({
  ...yesNoQuestion(id),
  required,
  answer: { type: 'text', maxLength: 20 },
})
const unary = (questionId: string, operator: 'is_answered' | 'is_empty'): Condition => ({
  questionId,
  operator,
})

describe('is_answered and is_empty', () => {
  it('are listed as operators and allowed on yesNo, choice and text', () => {
    expect(operators).toEqual(['equals', 'not_equals', 'in', 'not_in', 'is_answered', 'is_empty'])
    const answers: Answer[] = [
      yesNoQuestion('a').answer,
      choiceQuestion('b', false).answer,
      choiceQuestion('c', true).answer,
      textQuestion('d').answer,
    ]
    expect(answers.map((answer) => operatorsFor(answer))).toEqual([
      ['equals', 'not_equals', 'is_answered', 'is_empty'],
      ['equals', 'not_equals', 'is_answered', 'is_empty'],
      ['in', 'not_in', 'is_answered', 'is_empty'],
      ['is_answered', 'is_empty'],
    ])
  })

  it.each<['is_answered' | 'is_empty', string[] | undefined, boolean]>([
    ['is_answered', undefined, false],
    ['is_answered', [], false],
    ['is_answered', [''], false],
    ['is_answered', ['  '], false],
    ['is_answered', ['x'], true],
    ['is_answered', ['', 'x'], true],
    ['is_empty', undefined, true],
    ['is_empty', [], true],
    ['is_empty', [''], true],
    ['is_empty', ['  '], true],
    ['is_empty', ['x'], false],
  ])('%s with %j is %s on every answer type', (operator, values, expected) => {
    for (const source of [
      yesNoQuestion('a'),
      choiceQuestion('a', false),
      choiceQuestion('a', true),
      textQuestion('a'),
    ]) {
      const q = questionnaire(page('source', [source]), page('target', [], [unary('a', operator)]))
      const answers = values === undefined ? new Map() : new Map([['a', values]])
      expect(evaluatePage(q, 'target', answers)).toBe(expected)
    }
  })

  it('ignores an answerId on a unary condition', () => {
    const q = questionnaire(
      page('source', [yesNoQuestion('a')]),
      page('target', [], [{ ...unary('a', 'is_answered'), answerId: 'missing' }]),
    )
    expect(evaluatePage(q, 'target', new Map([['a', ['no']]]))).toBe(true)
  })

  it('is false for unknown, same-page and later sources', () => {
    for (const operator of ['is_answered', 'is_empty'] as const) {
      const q = questionnaire(
        page('first', [yesNoQuestion('a')]),
        page(
          'target',
          [yesNoQuestion('same')],
          [unary('missing', operator), unary('same', operator)],
        ),
        page('end', [yesNoQuestion('later')]),
      )
      q.pages[1].match = 'any'
      q.pages[1].conditionGroups[0].match = 'any'
      expect(evaluatePage(q, 'target', new Map())).toBe(false)
    }
  })

  it('treats a question on a hidden page as unanswered', () => {
    const q = questionnaire(
      page('gate', [yesNoQuestion('gate')]),
      page('hidden', [textQuestion('note')], [equalsYes('gate')]),
      page('answered', [], [unary('note', 'is_answered')]),
      page('empty', [], [unary('note', 'is_empty')]),
    )
    const answers = new Map([
      ['gate', ['gate_no']],
      ['note', ['stale']],
    ])
    expect(resolveVisibility(q, answers).visiblePageIds).toEqual(new Set(['gate', 'empty']))
    const shown = new Map([
      ['gate', ['gate_yes']],
      ['note', ['hello']],
    ])
    expect(resolveVisibility(q, shown).visiblePageIds).toEqual(
      new Set(['gate', 'hidden', 'answered']),
    )
  })

  it('branches on an optional text question end to end', () => {
    const q = questionnaire(
      page('ask', [textQuestion('why', false)]),
      page('follow', [yesNoQuestion('more')], [unary('why', 'is_answered')]),
    )
    expect(validateAnswers(q, new Map())).toEqual([])
    expect(validateAnswers(q, new Map([['why', ['because']]]))).toEqual([
      { questionId: 'more', pageId: 'follow', issue: 'required' },
    ])
  })
})

describe('is_answered and is_empty in checkQuestionnaire', () => {
  const codes = (q: ReturnType<typeof questionnaire>) =>
    checkQuestionnaire(q).map((issue) => issue.code)
  const base = (...conditions: Condition[]) =>
    questionnaire(
      page('A', [{ ...yesNoQuestion('a'), required: false }, textQuestion('t', false)]),
      { ...page('B', [yesNoQuestion('b')], conditions), title: 'B' },
    )

  it('accepts unary conditions without an answerId on every answer type', () => {
    expect(codes(base(unary('a', 'is_answered'), unary('t', 'is_empty')))).toEqual([])
  })

  it('still rejects value operators on a text source', () => {
    expect(codes(base({ questionId: 't', operator: 'equals', answerId: 'x' }))).toEqual([
      'unsupportedSource',
    ])
  })

  it('reports is_answered and is_empty on the same question in an all group', () => {
    const q = base(unary('a', 'is_answered'), unary('a', 'is_empty'))
    q.pages[1].conditionGroups[0].conditions[1].id = 'c1'
    expect(checkQuestionnaire(q)).toContainEqual(
      expect.objectContaining({
        code: 'contradiction',
        pageId: 'B',
        questionId: 'a',
        conditionId: 'c1',
      }),
    )
    q.pages[1].conditionGroups[0].match = 'any'
    expect(codes(q)).not.toContain('contradiction')
  })

  it('reports unreachablePage when is_empty meets a value constraint on the same question', () => {
    const equals: Condition = equalsYes('a')
    const notEquals: Condition = { ...equalsYes('a'), operator: 'not_equals' }
    for (const other of [equals, notEquals, unary('a', 'is_answered')]) {
      expect(codes(base(unary('a', 'is_empty'), other))).toContain('unreachablePage')
      expect(codes(base(other, unary('a', 'is_empty')))).toContain('unreachablePage')
    }
    expect(codes(base(unary('a', 'is_empty'), unary('a', 'is_empty')))).toEqual([])
  })

  it('combines is_empty with a value constraint across groups', () => {
    const q = base(unary('a', 'is_empty'))
    q.pages[1].conditionGroups.push({
      match: 'all',
      conditions: [equalsYes('a')],
    })
    expect(codes(q)).toContain('unreachablePage')
    q.pages[1].match = 'any'
    expect(codes(q)).not.toContain('unreachablePage')
  })

  it('inherits a source page requirement through is_answered', () => {
    const q = questionnaire(
      page('A', [yesNoQuestion('a')]),
      { ...page('B', [textQuestion('t', false)], [equalsYes('a')]), title: 'B' },
      page(
        'C',
        [yesNoQuestion('c')],
        [unary('t', 'is_answered'), { ...equalsYes('a'), answerId: 'a_no' }],
      ),
    )
    expect(codes(q)).toEqual(['unreachablePage'])
  })

  it('reports is_empty on a required question that is always shown and cannot be skipped', () => {
    const required = (skippable: boolean, optional: boolean) => {
      const q = questionnaire(
        { ...page('A', [textQuestion('t', !optional)]), skippable },
        page('B', [yesNoQuestion('b')], [unary('t', 'is_empty')]),
      )
      return codes(q)
    }
    expect(required(false, false)).toEqual(['unreachablePage'])
    expect(required(true, false)).toEqual([])
    expect(required(false, true)).toEqual([])
  })

  it('keeps is_empty reachable when the required question sits on a conditional page', () => {
    const q = questionnaire(
      page('A', [yesNoQuestion('a')]),
      page('B', [textQuestion('t')], [equalsYes('a')]),
      page('C', [yesNoQuestion('c')], [unary('t', 'is_empty')]),
    )
    expect(codes(q)).toEqual([])
  })
})

describe('is_answered and is_empty from Payload data', () => {
  const source = {
    id: 'source',
    blockType: 'page' as const,
    questions: [{ id: 'a', answer: [{ blockType: 'text' as const }] }],
  }
  it.each([undefined, null])('accept a unary operator with answerId %s', (answerId) => {
    for (const operator of ['is_answered', 'is_empty']) {
      const q = fromPayloadQuestionnaire({
        pages: [
          source,
          {
            id: 'target',
            blockType: 'page',
            conditionGroups: [
              { id: 'g', conditions: [{ id: 'c', questionId: 'a', operator, answerId }] },
            ],
          },
        ],
      })
      expect(q.pages[1].conditionGroups[0].conditions).toEqual([
        { id: 'c', questionId: 'a', operator },
      ])
    }
  })

  it('still fails a unary row that has no question', () => {
    const q = fromPayloadQuestionnaire({
      pages: [
        source,
        {
          id: 'target',
          blockType: 'page',
          conditionGroups: [{ id: 'g', conditions: [{ id: 'c', operator: 'is_empty' }] }],
        },
      ],
    })
    expect(evaluateTarget(q)).toBe(false)
  })

  it('carries multiline on text answers only when present', () => {
    const read = (extra: object) =>
      fromPayloadQuestionnaire({
        pages: [
          {
            id: 'p',
            blockType: 'page',
            questions: [{ id: 'a', answer: [{ blockType: 'text', ...extra }] }],
          },
        ],
      }).pages[0].questions[0].answer
    expect(read({ multiline: true })).toEqual({ type: 'text', maxLength: 2000, multiline: true })
    expect(read({ multiline: false })).toEqual({ type: 'text', maxLength: 2000, multiline: false })
    expect(read({ multiline: null })).toEqual({ type: 'text', maxLength: 2000 })
    expect(read({})).toEqual({ type: 'text', maxLength: 2000 })
  })
})

function evaluateTarget(q: ReturnType<typeof fromPayloadQuestionnaire>) {
  return evaluatePage(q, 'target', new Map())
}
