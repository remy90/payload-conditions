import type { Condition, Page, Question, Questionnaire } from '../src/index.js'

// Mulberry32 keeps the generated questionnaires the same on every run.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function generate(seed: number): Questionnaire {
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
