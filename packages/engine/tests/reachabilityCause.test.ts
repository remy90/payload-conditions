import { expect, it } from 'vitest'
import {
  checkQuestionnaire,
  type Condition,
  type Page,
  type Questionnaire,
  type QuestionnaireIssue,
} from '../src/index.js'

const yesNo = (id: string, required = false) => ({
  id,
  name: id,
  label: id,
  required,
  answer: {
    type: 'yesNo' as const,
    yes: { id: `${id}_yes`, label: 'Yes' },
    no: { id: `${id}_no`, label: 'No' },
  },
})
const is = (question: string, value: 'yes' | 'no'): Condition => ({
  questionId: question,
  operator: 'equals',
  answerId: `${question}_${value}`,
})
const makePage = (
  id: string,
  conditions: Condition[] = [],
  options: { required?: boolean; skippable?: boolean } = {},
): Page => ({
  id,
  skippable: options.skippable ?? false,
  questions: [yesNo(`q_${id}`, options.required)],
  match: 'all',
  conditionGroups: conditions.length ? [{ id: `g_${id}`, match: 'all', conditions }] : [],
})
const survey = (...pages: Page[]): Questionnaire => ({ id: 's', title: 'Survey', pages })
const unreachable = (q: Questionnaire): QuestionnaireIssue[] =>
  checkQuestionnaire(q).filter((issue) => issue.code === 'unreachablePage')
const only = (q: Questionnaire, pageId: string): QuestionnaireIssue => {
  const found = unreachable(q).filter((issue) => issue.pageId === pageId)
  expect(found).toHaveLength(1)
  return found[0]
}

it('explains a 25-page chain by the one conflicting root page', () => {
  const pages = [
    makePage('p0'),
    makePage('p1', [is('q_p0', 'yes')]),
    makePage('p2', [is('q_p1', 'yes'), is('q_p0', 'no')]),
  ]
  for (let n = 3; n <= 27; n++) pages.push(makePage(`p${n}`, [is(`q_p${n - 1}`, 'yes')]))
  const q = survey(...pages)
  const issues = unreachable(q)
  expect(issues.map((issue) => issue.pageId)).toEqual(
    Array.from({ length: 26 }, (_, i) => `p${i + 2}`),
  )
  expect(only(q, 'p2').cause).toEqual({
    kind: 'conflict',
    questionId: 'q_p0',
    conflictingPageIds: ['p1', 'p2'],
  })
  expect(only(q, 'p3').cause).toEqual({
    kind: 'blockedByPage',
    blockingPageIds: ['p2'],
    rootPageIds: ['p2'],
  })
  expect(only(q, 'p27').cause).toEqual({
    kind: 'blockedByPage',
    blockingPageIds: ['p26'],
    rootPageIds: ['p2'],
  })
})

it('names both pages of a cross-page conflict', () => {
  const q = survey(
    makePage('p0'),
    makePage('p1', [is('q_p0', 'yes')]),
    makePage('p2'),
    makePage('p3'),
    makePage('p4', [is('q_p1', 'yes'), is('q_p0', 'no')]),
  )
  expect(only(q, 'p4').cause).toEqual({
    kind: 'conflict',
    questionId: 'q_p0',
    conflictingPageIds: ['p1', 'p4'],
  })
})

it('names the page itself for a conflict between two groups', () => {
  const q = survey(makePage('p0'), {
    ...makePage('p1'),
    conditionGroups: [
      { id: 'a', match: 'all', conditions: [is('q_p0', 'yes')] },
      { id: 'b', match: 'all', conditions: [is('q_p0', 'no')] },
    ],
  })
  expect(only(q, 'p1').cause).toEqual({
    kind: 'conflict',
    questionId: 'q_p0',
    conflictingPageIds: ['p1'],
  })
})

it('locates is_empty on a required question that is always shown', () => {
  const q = survey(makePage('p0', [], { required: true }), {
    ...makePage('p1'),
    conditionGroups: [
      {
        id: 'grp',
        match: 'all',
        conditions: [{ id: 'cond', questionId: 'q_p0', operator: 'is_empty' }],
      },
    ],
  })
  const issue = only(q, 'p1')
  expect(issue.cause).toEqual({
    kind: 'impossibleEmpty',
    questionId: 'q_p0',
    groupId: 'grp',
    conditionId: 'cond',
  })
  expect(issue).toMatchObject({ questionId: 'q_p0', groupId: 'grp', conditionId: 'cond' })
})

it('reports a question whose every option is excluded', () => {
  const q = survey(makePage('p0'), {
    ...makePage('p1'),
    conditionGroups: [
      {
        match: 'all',
        conditions: [
          { questionId: 'q_p0', operator: 'not_equals', answerId: 'q_p0_yes' },
          { questionId: 'q_p0', operator: 'not_equals', answerId: 'q_p0_no' },
        ],
      },
    ],
  })
  expect(only(q, 'p1').cause).toEqual({
    kind: 'allOptionsExcluded',
    questionId: 'q_p0',
    conflictingPageIds: ['p1'],
  })
})

it('marks a page with a same-group contradiction', () => {
  const q = survey(makePage('p0'), makePage('p1', [is('q_p0', 'yes'), is('q_p0', 'no')]))
  expect(checkQuestionnaire(q).some((issue) => issue.code === 'contradiction')).toBe(true)
  expect(only(q, 'p1').cause).toEqual({ kind: 'contradiction' })
})

it('keeps an unreachablePage issue for every unreachable page', () => {
  const q = survey(
    makePage('p0'),
    makePage('p1', [is('q_p0', 'yes'), is('q_p0', 'no')]),
    makePage('p2', [is('q_p1', 'yes')]),
  )
  expect(unreachable(q).map((issue) => issue.pageId)).toEqual(['p1', 'p2'])
  expect(only(q, 'p2').cause).toEqual({
    kind: 'blockedByPage',
    blockingPageIds: ['p1'],
    rootPageIds: ['p1'],
  })
})
