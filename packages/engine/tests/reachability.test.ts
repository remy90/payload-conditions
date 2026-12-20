import { expect, it } from 'vitest'
import { checkQuestionnaire, resolveVisibility, type Questionnaire } from '../src/index.js'
import { generate } from './randomQuestionnaire.js'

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
