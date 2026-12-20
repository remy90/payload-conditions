import { expect, it } from 'vitest'
import {
  checkQuestionnaire,
  findPathToPage,
  resolveVisibility,
  type Page,
  type Questionnaire,
} from '../src/index.js'
import { condition, page, questionnaire, yesNoQuestion } from './fixtures.js'
import { generate } from './randomQuestionnaire.js'

const visible = (q: Questionnaire, answers: ReadonlyMap<string, readonly string[]>, id: string) =>
  resolveVisibility(q, answers).visiblePageIds.has(id)

it('returns undefined for a missing page', () => {
  expect(findPathToPage(generate(1), 'nope')).toBeUndefined()
})

it('answers every reachable page and refuses every unreachable page', () => {
  let reachable = 0
  let unreachable = 0
  for (let seed = 1; seed <= 1500; seed++) {
    const q = generate(seed)
    const reported = new Set(
      checkQuestionnaire(q)
        .filter((issue) => issue.code === 'unreachablePage')
        .map((issue) => issue.pageId),
    )
    for (const { id } of q.pages) {
      const answers = findPathToPage(q, id)
      if (reported.has(id)) {
        unreachable++
        expect(answers, `seed ${seed} ${id}`).toBeUndefined()
        expect(findPathToPage(q, id, { fillRequired: true })).toBeUndefined()
        continue
      }
      reachable++
      expect(answers, `seed ${seed} ${id}`).toBeDefined()
      expect(visible(q, answers!, id), `seed ${seed} ${id}`).toBe(true)
      const filled = findPathToPage(q, id, { fillRequired: true })
      expect(filled, `seed ${seed} ${id} filled`).toBeDefined()
      expect(visible(q, filled!, id), `seed ${seed} ${id} filled`).toBe(true)
    }
  }
  expect(reachable).toBeGreaterThan(1000)
  expect(unreachable).toBeGreaterThan(300)
})

const text = (id: string, required = true) => ({
  ...yesNoQuestion(id),
  required,
  answer: { type: 'text' as const, maxLength: 3 },
})

it('answers the question a condition reads', () => {
  const q = questionnaire(
    page('a', [yesNoQuestion('qa')]),
    page('b', [yesNoQuestion('qb')], [condition('qa', 'no')]),
  )
  expect(findPathToPage(q, 'b')).toEqual(new Map([['qa', ['no']]]))
  expect(findPathToPage(q, 'a')).toEqual(new Map())
})

it('picks an answer that a not_equals condition leaves open', () => {
  const q = questionnaire(page('a', [yesNoQuestion('qa')]), {
    ...page('b', [yesNoQuestion('qb')]),
    conditionGroups: [
      { match: 'all', conditions: [{ questionId: 'qa', operator: 'not_equals', answerId: 'yes' }] },
    ],
  })
  expect(findPathToPage(q, 'b')).toEqual(new Map([['qa', ['no']]]))
})

it('gives a text answer that fits maxLength for is_answered', () => {
  const q = questionnaire(page('a', [text('qa')]), {
    ...page('b', [yesNoQuestion('qb')]),
    conditionGroups: [
      { match: 'all', conditions: [{ questionId: 'qa', operator: 'is_answered' }] },
    ],
  })
  const answers = findPathToPage(q, 'b')!
  expect(answers.get('qa')![0]).toHaveLength(3)
  expect(visible(q, answers, 'b')).toBe(true)
})

it('omits a question that must stay empty', () => {
  const q = questionnaire(page('a', [text('qa', false)]), {
    ...page('b', [yesNoQuestion('qb')]),
    conditionGroups: [{ match: 'all', conditions: [{ questionId: 'qa', operator: 'is_empty' }] }],
  })
  expect(findPathToPage(q, 'b')).toEqual(new Map())
})

it('returns undefined for an unreachable page', () => {
  const q = questionnaire(
    page('a', [yesNoQuestion('qa')]),
    page('b', [yesNoQuestion('qb')], [condition('qa'), condition('qa', 'no')]),
  )
  expect(findPathToPage(q, 'b')).toBeUndefined()
})

const required = (p: Page, id: string): Page => ({
  ...p,
  questions: [...p.questions, { ...yesNoQuestion(id), required: true }],
})

it('fills required questions on visible earlier pages only with fillRequired', () => {
  const q = questionnaire(
    page('a', [yesNoQuestion('qa')]),
    page('b', [yesNoQuestion('qb')], [condition('qa')]),
    page('c', [yesNoQuestion('qc')], [condition('qa')]),
    required(page('d', [], [condition('qa', 'no')]), 'qd'),
    page('e', [yesNoQuestion('qe')], [condition('qa')]),
  )
  const plain = findPathToPage(q, 'e')!
  expect([...plain.keys()]).toEqual(['qa'])
  const filled = findPathToPage(q, 'e', { fillRequired: true })!
  expect([...filled.keys()].sort()).toEqual(['qa', 'qb', 'qc'])
  // The page d is hidden, so its required question stays unanswered.
  expect(filled.has('qd')).toBe(false)
  expect(visible(q, filled, 'e')).toBe(true)
})

it('does not fill a required question on a skippable page', () => {
  const q = questionnaire(
    { ...page('a', [yesNoQuestion('qa')]), skippable: true },
    page('b', [yesNoQuestion('qb')]),
  )
  expect(findPathToPage(q, 'b', { fillRequired: true })).toEqual(new Map())
})

it('skips a required question that the target needs empty', () => {
  const q = questionnaire(
    page('a', [yesNoQuestion('qa')]),
    {
      ...page('b', [yesNoQuestion('qb')]),
      conditionGroups: [
        { match: 'all', conditions: [{ questionId: 'qa', operator: 'equals', answerId: 'yes' }] },
      ],
    },
    {
      ...page('c', [yesNoQuestion('qc')]),
      conditionGroups: [
        { match: 'all', conditions: [{ questionId: 'qb', operator: 'is_empty' }] },
      ],
    },
  )
  const filled = findPathToPage(q, 'c', { fillRequired: true })!
  expect(filled.has('qb')).toBe(false)
  expect(visible(q, filled, 'c')).toBe(true)
})

it('keeps the target visible when a filled answer would hide it', () => {
  // Filling qb with its first option "yes" would hide page c, which needs qb to be "no".
  // The target condition sets qb, so the store answers it first and no fill is needed.
  const q = questionnaire(
    page('a', [yesNoQuestion('qa')]),
    page('b', [yesNoQuestion('qb')]),
    page('c', [yesNoQuestion('qc')], [condition('qb', 'no')]),
  )
  const filled = findPathToPage(q, 'c', { fillRequired: true })!
  expect(filled.get('qb')).toEqual(['no'])
  expect(visible(q, filled, 'c')).toBe(true)
})
