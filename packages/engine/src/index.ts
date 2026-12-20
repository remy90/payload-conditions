export * from './types.js'
export { labelKey } from './labelKey.js'
export { checkQuestionnaire } from './checkQuestionnaire.js'
export { summarizeIssues, type IssueSummary } from './summarizeIssues.js'
export { answersFromRecord, answersToRecord, type AnswerRecord } from './records.js'
export {
  answerLabels,
  defaultOperatorLabels,
  explainPages,
  type AnswerLabel,
  type ConditionExplanation,
  type ExplainOptions,
  type GroupExplanation,
  type OperatorLabels,
  type PageExplanation,
} from './explain.js'
import { hasValue } from './answerValues.js'
import { indexFor, membership, pageMatches } from './conditions.js'
import type { AnswerIssue, Answers, Questionnaire } from './types.js'

export function resolveVisibility(
  questionnaire: Questionnaire,
  answers: Answers,
): { visiblePageIds: ReadonlySet<string>; answers: Answers } {
  const index = indexFor(questionnaire)
  const contains = membership()
  const visiblePageIds = new Set<string>()
  let cleared: Map<string, readonly string[]> | undefined
  questionnaire.pages.forEach((page, position) => {
    if (index.pagePositions.get(page.id) !== position) return
    if (pageMatches(page, position, index, cleared ?? answers, contains)) {
      visiblePageIds.add(page.id)
    } else {
      for (const question of page.questions) {
        if (index.questions.get(question.id)?.pagePosition !== position) continue
        if ((cleared ?? answers).has(question.id)) {
          cleared ??= new Map(answers)
          cleared.delete(question.id)
        }
      }
    }
  })
  return { visiblePageIds, answers: cleared ?? answers }
}

export function applyAnswer(
  questionnaire: Questionnaire,
  answers: Answers,
  questionId: string,
  values: readonly string[],
): { visiblePageIds: ReadonlySet<string>; answers: Answers } {
  if (!indexFor(questionnaire).questions.has(questionId))
    return resolveVisibility(questionnaire, answers)
  const updated = new Map(answers)
  if (values.length === 0) updated.delete(questionId)
  else updated.set(questionId, [...values])
  return resolveVisibility(questionnaire, updated)
}

export function nextPageId(
  questionnaire: Questionnaire,
  visiblePageIds: ReadonlySet<string>,
  currentPageId?: string,
): string | undefined {
  const index = indexFor(questionnaire)
  const position = currentPageId === undefined ? undefined : index.pagePositions.get(currentPageId)
  for (let i = (position ?? -1) + 1; i < questionnaire.pages.length; i++) {
    const id = questionnaire.pages[i].id
    if (index.pagePositions.get(id) === i && visiblePageIds.has(id)) return id
  }
  return undefined
}

export function previousPageId(
  questionnaire: Questionnaire,
  visiblePageIds: ReadonlySet<string>,
  currentPageId?: string,
): string | undefined {
  const index = indexFor(questionnaire)
  const position = currentPageId === undefined ? undefined : index.pagePositions.get(currentPageId)
  if (position === undefined) return undefined
  for (let i = position - 1; i >= 0; i--) {
    const id = questionnaire.pages[i].id
    if (index.pagePositions.get(id) === i && visiblePageIds.has(id)) return id
  }
  return undefined
}

export function validatePageAnswers(
  questionnaire: Questionnaire,
  pageId: string,
  answers: Answers,
): AnswerIssue[] {
  const index = indexFor(questionnaire)
  const position = index.pagePositions.get(pageId)
  if (position === undefined) return []
  const page = questionnaire.pages[position]
  const issues: AnswerIssue[] = []
  for (const question of page.questions) {
    const entry = index.questions.get(question.id)!
    if (entry.question !== question || entry.pagePosition !== position) continue
    const values = answers.get(question.id) ?? []
    if (!page.skippable && question.required && !hasValue(values)) {
      issues.push({ questionId: question.id, issue: 'required' })
    }
    if (question.answer.type === 'yesNo' || question.answer.type === 'choice') {
      if (values.some((value) => !entry.optionIds.has(value)))
        issues.push({ questionId: question.id, issue: 'unknownOption' })
      if (values.length > 1 && (question.answer.type === 'yesNo' || !question.answer.hasMany)) {
        issues.push({ questionId: question.id, issue: 'tooManySelections' })
      }
    } else if (question.answer.type === 'text') {
      const maxLength = question.answer.maxLength
      if (values.some((value) => value.length > maxLength)) {
        issues.push({ questionId: question.id, issue: 'tooLong' })
      }
    }
  }
  return issues
}

export function validateAnswers(questionnaire: Questionnaire, answers: Answers): AnswerIssue[] {
  const index = indexFor(questionnaire)
  const resolved = resolveVisibility(questionnaire, answers)
  const issues: AnswerIssue[] = []
  for (const [position, page] of questionnaire.pages.entries()) {
    if (index.pagePositions.get(page.id) !== position || !resolved.visiblePageIds.has(page.id))
      continue
    for (const issue of validatePageAnswers(questionnaire, page.id, resolved.answers)) {
      issues.push({ ...issue, pageId: page.id })
    }
  }
  for (const questionId of answers.keys()) {
    const entry = index.questions.get(questionId)
    if (!entry) issues.push({ questionId, issue: 'unknownQuestion' })
    else {
      const pageId = questionnaire.pages[entry.pagePosition].id
      if (!resolved.visiblePageIds.has(pageId))
        issues.push({ questionId, pageId, issue: 'hiddenQuestion' })
    }
  }
  return issues
}

export function evaluatePage(
  questionnaire: Questionnaire,
  pageId: string,
  answers: Answers,
): boolean {
  const index = indexFor(questionnaire)
  const position = index.pagePositions.get(pageId)
  return (
    position !== undefined &&
    pageMatches(questionnaire.pages[position], position, index, answers, membership())
  )
}
