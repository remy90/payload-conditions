import { resolveVisibility } from './index.js'
import type { Answers, Question, Questionnaire } from './types.js'

export type AnswerRecord = Record<string, string | string[]>

function optionLabels(question: Question): ReadonlyMap<string, string> | undefined {
  const answer = question.answer
  if (answer.type === 'yesNo')
    return new Map([
      [answer.yes.id, answer.yes.label],
      [answer.no.id, answer.no.label],
    ])
  if (answer.type === 'choice') return new Map(answer.options.map((o) => [o.id, o.label]))
  return undefined
}

/**
 * Writes the answers to visible questions as JSON keyed by question name. Single answers
 * are strings and multi-select answers are arrays. Empty and unknown entries are left out.
 */
export function answersToRecord(
  questionnaire: Questionnaire,
  answers: Answers,
  options: { format?: 'ids' | 'labels' } = {},
): AnswerRecord {
  const { visiblePageIds, answers: visible } = resolveVisibility(questionnaire, answers)
  const record: AnswerRecord = {}
  const seen = new Set<string>()
  const pageIds = new Set<string>()
  for (const page of questionnaire.pages) {
    if (pageIds.has(page.id)) continue
    pageIds.add(page.id)
    if (!visiblePageIds.has(page.id)) continue
    for (const question of page.questions) {
      if (seen.has(question.id)) continue
      seen.add(question.id)
      const values = (visible.get(question.id) ?? []).filter((value) => value.trim().length > 0)
      if (!values.length || Object.hasOwn(record, question.name)) continue
      const labels = options.format === 'labels' ? optionLabels(question) : undefined
      const written = labels ? values.map((value) => labels.get(value) ?? value) : values
      const many = question.answer.type === 'choice' && question.answer.hasMany
      record[question.name] = many || written.length > 1 ? [...written] : written[0]
    }
  }
  return record
}

/** Reads a record keyed by question name back into answers keyed by question id. */
export function answersFromRecord(
  questionnaire: Questionnaire,
  record: Readonly<Record<string, string | readonly string[]>>,
): Answers {
  const answers = new Map<string, readonly string[]>()
  const names = new Set<string>()
  for (const page of questionnaire.pages) {
    for (const question of page.questions) {
      if (names.has(question.name)) continue
      names.add(question.name)
      if (!Object.hasOwn(record, question.name) || answers.has(question.id)) continue
      const value = record[question.name]
      const values = (typeof value === 'string' ? [value] : [...value]).filter(
        (item) => item.length > 0,
      )
      if (values.length) answers.set(question.id, values)
    }
  }
  return answers
}
