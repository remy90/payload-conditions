import { expect, it } from 'vitest'
import {
  checkQuestionnaire,
  resolveVisibility,
  type Condition,
  type Page,
  type Question,
  type Questionnaire,
} from '../src/index.js'

// Mulberry32 keeps the generated questionnaires the same on every run.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function generate(seed: number): Questionnaire {
  const next = random(seed)
  const pick = (count: number) => Math.floor(next() * count)
  const sources: Question[] = []
  const pages: Page[] = []
  const pageCount = 3 + pick(3)
  for (let p = 0; p < pageCount; p++) {
    const id = `q${p}`
    const kind = pick(3)
    const question: Question = {
      id,
      name: id,
      label: id,
      required: false,
      answer:
        kind === 0
          ? {
              type: 'yesNo',
              yes: { id: `${id}_0`, label: 'Yes' },
              no: { id: `${id}_1`, label: 'No' },
            }
          : {
              type: 'choice',
              hasMany: kind === 2,
              options: Array.from({ length: 2 + pick(2) }, (_, o) => ({
                id: `${id}_${o}`,
                label: `${o}`,
              })),
            },
    }
    const condition = (): Condition => {
      const source = sources[pick(sources.length)]
      const answer = source.answer
      const many = answer.type === 'choice' && answer.hasMany
      const options = answer.type === 'choice' ? answer.options.length : 2
      return {
        questionId: source.id,
        operator: many ? (pick(2) ? 'in' : 'not_in') : pick(2) ? 'equals' : 'not_equals',
        answerId: `${source.id}_${pick(options)}`,
      }
    }
    pages.push({
      id: `p${p}`,
      skippable: false,
      questions: [question],
      match: pick(2) ? 'all' : 'any',
      conditionGroups: sources.length
        ? Array.from({ length: pick(4) }, () => ({
            match: pick(2) ? ('all' as const) : ('any' as const),
            conditions: Array.from({ length: 1 + pick(3) }, condition),
          }))
        : [],
    })
    sources.push(question)
  }
  return { id: 'survey', title: 'Survey', pages }
}

/** Tries every valid set of answers and collects the pages that some set makes visible. */
function reachablePages(questionnaire: Questionnaire): Set<string> {
  const choices = questionnaire.pages.flatMap((page) =>
    page.questions.map((question) => {
      const answer = question.answer
      if (answer.type === 'text') return { id: question.id, values: [[]] as string[][] }
      const ids =
        answer.type === 'yesNo'
          ? [answer.yes.id, answer.no.id]
          : answer.options.map((option) => option.id)
      const values: string[][] =
        answer.type === 'choice' && answer.hasMany
          ? Array.from({ length: 1 << ids.length }, (_, mask) =>
              ids.filter((_, bit) => mask & (1 << bit)),
            )
          : [[], ...ids.map((id) => [id])]
      return { id: question.id, values }
    }),
  )
  const reachable = new Set<string>()
  const answers = new Map<string, readonly string[]>()
  const visit = (index: number) => {
    if (index === choices.length) {
      for (const id of resolveVisibility(questionnaire, answers).visiblePageIds) reachable.add(id)
      return
    }
    const { id, values } = choices[index]
    for (const value of values) {
      if (value.length) answers.set(id, value)
      else answers.delete(id)
      visit(index + 1)
    }
  }
  visit(0)
  return reachable
}

it('reports exactly the pages that no answers can make visible', () => {
  let unreachable = 0
  for (let seed = 1; seed <= 1500; seed++) {
    const questionnaire = generate(seed)
    const reachable = reachablePages(questionnaire)
    const expected = questionnaire.pages.map((page) => page.id).filter((id) => !reachable.has(id))
    const reported = checkQuestionnaire(questionnaire)
      .filter((issue) => issue.code === 'unreachablePage')
      .map((issue) => issue.pageId)
    expect(reported, `seed ${seed}`).toEqual(expected)
    unreachable += expected.length
  }
  // The generator has to produce both outcomes often for the comparison to mean anything.
  expect(unreachable).toBeGreaterThan(300)
})
