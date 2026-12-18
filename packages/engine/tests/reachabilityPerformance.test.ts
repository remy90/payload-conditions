import { expect, it } from 'vitest'
import {
  checkQuestionnaire,
  resolveVisibility,
  type Page,
  type Question,
  type Questionnaire,
} from '../src/index.js'
import { condition, page, questionnaire, yesNoQuestion } from './fixtures.js'

const countConditions = (q: Questionnaire) =>
  q.pages.reduce(
    (total, page) =>
      total + page.conditionGroups.reduce((sum, group) => sum + group.conditions.length, 0),
    0,
  )

// Best of many runs avoids scheduler pauses; the median shows the typical cost.
function time(run: () => void) {
  for (let warmUp = 0; warmUp < 20; warmUp++) run()
  const samples: number[] = []
  for (let sample = 0; sample < 50; sample++) {
    const start = performance.now()
    run()
    samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  return { best: samples[0], median: samples[samples.length >> 1] }
}

const single = (id: string): Question => ({
  ...yesNoQuestion(id),
  answer: {
    type: 'yesNo',
    yes: { id: `${id}_yes`, label: 'Yes' },
    no: { id: `${id}_no`, label: 'No' },
  },
})
const multiple = (id: string): Question => ({
  ...yesNoQuestion(id),
  answer: {
    type: 'choice',
    hasMany: true,
    options: ['x', 'y', 'z'].map((option) => ({ id: `${id}_${option}`, label: option })),
  },
})
const yes = (id: string) => condition(id, `${id}_yes`)

/** Page n depends on page n - 1, so the last page inherits 200 conditions. */
function sequential(): Questionnaire {
  return questionnaire(
    ...Array.from({ length: 201 }, (_, p) =>
      p === 0
        ? { ...page('p0', [single('q0')]), conditionGroups: [] }
        : page(`p${p}`, [single(`q${p}`)], [yes(`q${p - 1}`)]),
    ),
  )
}

/**
 * Each page has a lone condition, an `any` group and a second `all` group. They point at
 * the previous page and at pages a half and a third of the way back, so dependencies nest
 * through both kinds of group. Page match alternates between `all` and `any`. The `any`
 * alternatives conflict with conditions elsewhere, which forces the check to track them.
 */
function nested(): Questionnaire {
  const pages: Page[] = Array.from({ length: 41 }, (_, p) => {
    const questions = [single(`a${p}`), multiple(`b${p}`)]
    if (p === 0) return { ...page('p0', questions), conditionGroups: [] }
    const half = `b${p >> 1}`
    const third = `a${Math.floor(p / 3)}`
    const previous = `b${p - 1}`
    return {
      ...page(`p${p}`, questions),
      match: p % 2 ? 'all' : 'any',
      conditionGroups: [
        { match: 'all', conditions: [yes(`a${p - 1}`)] },
        {
          match: 'any',
          conditions: [
            { questionId: half, operator: 'in', answerId: `${half}_x` },
            { questionId: third, operator: 'equals', answerId: `${third}_no` },
            { questionId: previous, operator: 'not_in', answerId: `${previous}_x` },
          ],
        },
        {
          match: 'all',
          conditions: [{ questionId: previous, operator: 'in', answerId: `${previous}_y` }],
        },
      ],
    }
  })
  return questionnaire(...pages)
}

/** Every page of both fixtures shows when each question takes its first listed answers. */
const everyPageVisible = (q: Questionnaire) =>
  new Map<string, readonly string[]>(
    q.pages.flatMap((page) =>
      page.questions.map((question) => [
        question.id,
        question.answer.type === 'yesNo'
          ? [`${question.id}_yes`]
          : [`${question.id}_x`, `${question.id}_y`],
      ]),
    ),
  )

it.each([
  ['sequential', sequential],
  ['nested', nested],
])('checks 200 %s conditions in under 5 ms', (name, build) => {
  const q = build()
  expect(countConditions(q)).toBe(200)
  expect(resolveVisibility(q, everyPageVisible(q)).visiblePageIds.size).toBe(q.pages.length)
  expect(checkQuestionnaire(q)).toEqual([])
  const timing = time(() => checkQuestionnaire(q))
  console.info(`checkQuestionnaire, 200 ${name} conditions (ms)`, timing)
  expect(timing.best).toBeLessThan(5)
})
