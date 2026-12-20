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
import { hasValue, optionsOf } from './answerValues.js'
import { buildFormulas, solve, sourcesOf, type Store } from './reachability.js'
import { indexFor, membership, pageMatches } from './conditions.js'
import type { AnswerIssue, Answers, Question, Questionnaire } from './types.js'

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

const sampleText = (maxLength: number) => 'Sample'.slice(0, Math.max(1, maxLength))

/** An answer that gives the question a value, whatever its type. */
function anyAnswer(question: Question): string[] {
  const answer = question.answer
  if (answer.type === 'text') return [sampleText(answer.maxLength)]
  return [optionsOf(answer)[0]?.id].filter((id): id is string => id !== undefined)
}

function answersFromStore(questionnaire: Questionnaire, store: Store): Map<string, string[]> {
  const sources = sourcesOf(questionnaire)
  const answers = new Map<string, string[]>()
  for (const [questionId, state] of store.states) {
    const question = sources.get(questionId)?.question
    if (!question || state.empty.size) continue
    if (state.positive.size) answers.set(questionId, [...state.positive.keys()])
    else if (state.negative.size) {
      const open = optionsOf(question.answer).find((option) => !state.negative.has(option.id))
      if (open) answers.set(questionId, [open.id])
    } else if (state.answered.size) answers.set(questionId, anyAnswer(question))
  }
  return answers
}

/**
 * Finds answers that make a page visible, or undefined when none exist. The answers cover
 * only what the page's own conditions need, so `resolveVisibility(questionnaire, answers)`
 * shows the page. They do not promise that validation passes. With
 * `fillRequired` every required question on a visible, non-skippable page before the target
 * also gets an answer. A required question that the target needs empty stays unanswered.
 * If filling would hide the target, the answers without the fill are returned.
 * Returns undefined when the page is missing, unreachable, or the search hits its step limit.
 */
export function findPathToPage(
  questionnaire: Questionnaire,
  pageId: string,
  options: { fillRequired?: boolean } = {},
): Answers | undefined {
  const target = questionnaire.pages.findIndex((page) => page.id === pageId)
  if (target < 0) return undefined
  const formulas = buildFormulas(questionnaire, sourcesOf(questionnaire), [])
  const { failuresByPage, solution } = solve(formulas, target)
  if (failuresByPage.has(target) || !solution) return undefined
  const base = answersFromStore(questionnaire, solution)
  if (!resolveVisibility(questionnaire, base).visiblePageIds.has(pageId)) return undefined
  if (!options.fillRequired) return base
  const filled = new Map(base)
  for (const page of questionnaire.pages.slice(0, target)) {
    if (page.skippable) continue
    if (!resolveVisibility(questionnaire, filled).visiblePageIds.has(page.id)) continue
    for (const question of page.questions) {
      if (!question.required || filled.has(question.id)) continue
      if (solution.states.get(question.id)?.empty.size) continue
      const values = anyAnswer(question)
      if (values.length) filled.set(question.id, values)
    }
  }
  return resolveVisibility(questionnaire, filled).visiblePageIds.has(pageId) ? filled : base
}
