import { checkQuestionnaire } from '@remy90/payload-conditions-engine'
import { fromPayloadQuestionnaire } from '@remy90/payload-conditions-engine/payload'
import type { CollectionBeforeChangeHook } from 'payload'
import { expect, it } from 'vitest'
import { validateName } from '../src/fields/validation.js'
import { issueErrors } from '../src/hooks/issueErrors.js'
import { questionnaireBeforeChange } from '../src/hooks/questionnaireBeforeChange.js'

const questionsPerPage = 10

const questionnaire = (pageCount: number) => ({
  title: 'Survey',
  _status: 'published',
  pages: Array.from({ length: pageCount }, (_, p) => ({
    id: `p${p}`,
    blockType: 'page',
    questions: Array.from({ length: questionsPerPage }, (_, q) => {
      const id = `q${p}_${q}`
      return {
        id,
        name: id,
        label: id,
        required: true,
        answer: [
          { blockType: 'yesNo', yesId: `${id}y`, noId: `${id}n`, yesLabel: 'Yes', noLabel: 'No' },
        ],
      }
    }),
    // Every page after the first asks about the previous page, and each condition is unknown.
    conditionGroups:
      p === 0
        ? []
        : [
            {
              id: `g${p}`,
              conditions: [
                {
                  id: `c${p}`,
                  questionId: `q${p - 1}_0`,
                  operator: 'equals',
                  answerId: `q${p - 1}_0y`,
                },
                { id: `d${p}`, questionId: 'missing', operator: 'equals', answerId: 'gone' },
              ],
            },
          ],
  })),
})

const smallPages = 50
const largePages = 200
const growth = (largePages * questionsPerPage) / (smallPages * questionsPerPage)
// Linear work grows by `growth`. Quadratic work grows by `growth ** 2`.
const limit = growth * 2.5

const fastest = (run: () => void, rounds = 5): number => {
  run()
  let best = Infinity
  for (let round = 0; round < rounds; round++) {
    const start = performance.now()
    run()
    best = Math.min(best, performance.now() - start)
  }
  return best
}

const ratio = (work: (pageCount: number) => () => void) =>
  fastest(work(largePages)) / Math.max(fastest(work(smallPages)), 0.01)

it('validates question names in linear time', () => {
  const ratioOfNames = ratio((pageCount) => {
    const data = questionnaire(pageCount)
    const req = { context: {} }
    return () => {
      data.pages.forEach((page, p) =>
        page.questions.forEach((question, q) =>
          validateName(question.name, {
            data,
            req,
            path: ['pages', p, 'questions', q, 'name'],
            siblingData: question,
          }),
        ),
      )
    }
  })
  expect(ratioOfNames).toBeLessThan(limit)
})

it('keeps the duplicate name check correct while caching', () => {
  const data = questionnaire(2)
  data.pages[1].questions[3].name = data.pages[0].questions[2].name
  const req = { context: {} }
  const check = (p: number, q: number) =>
    validateName(data.pages[p].questions[q].name, {
      data,
      req,
      path: ['pages', p, 'questions', q, 'name'],
    })
  expect(check(1, 3)).toBe('Question names must be unique.')
  expect(check(0, 2)).toBe('Question names must be unique.')
  expect(check(0, 1)).toBe(true)
})

it('maps issues to field errors in linear time', () => {
  const ratioOfIssues = ratio((pageCount) => {
    const data = questionnaire(pageCount)
    const issues = checkQuestionnaire(fromPayloadQuestionnaire(data as never))
    expect(issues.length).toBeGreaterThan(pageCount / 2)
    return () => {
      expect(issueErrors(data as never, issues).length).toBeGreaterThan(0)
    }
  })
  expect(ratioOfIssues).toBeLessThan(limit)
})

it('runs the before change hook on an unchanged save in linear time', () => {
  const ratioOfSaves = ratio((pageCount) => {
    const original = questionnaire(pageCount)
    const hook = questionnaireBeforeChange()
    return () => {
      void hook({
        data: structuredClone(original),
        originalDoc: original,
        collection: { slug: 'questionnaires', versions: { drafts: true } },
        req: { context: {} },
      } as unknown as Parameters<CollectionBeforeChangeHook>[0])
    }
  })
  expect(ratioOfSaves).toBeLessThan(limit)
})
