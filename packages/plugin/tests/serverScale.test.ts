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
const largePages = 800
const growth = largePages / smallPages
// Linear work grows by `growth` (16). Quadratic work grows by `growth ** 2` (256).
// The limit sits between the two, closer to linear, because GC cost grows with heap size and CPU load adds noise.
const limit = growth * 6

const minimumSampleMs = 20
const samples = 9
const warmUpMs = 100

// Time per call in ms. Each sample repeats the work until it lasts long enough to swamp timer noise.
const timePerCall = (run: () => void): number => {
  // Warm up so the JIT has optimised the code before anything is timed.
  for (const start = performance.now(); performance.now() - start < warmUpMs; ) run()
  let repeats = 1
  for (;;) {
    const start = performance.now()
    for (let i = 0; i < repeats; i++) run()
    if (performance.now() - start >= minimumSampleMs) break
    repeats *= 2
  }
  const times: number[] = []
  for (let sample = 0; sample < samples; sample++) {
    const start = performance.now()
    for (let i = 0; i < repeats; i++) run()
    times.push((performance.now() - start) / repeats)
  }
  return Math.min(...times)
}

const ratio = (work: (pageCount: number) => () => void) =>
  timePerCall(work(largePages)) / timePerCall(work(smallPages))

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
