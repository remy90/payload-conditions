import { operatorsFor, type Answers, type Condition,
  type ConditionGroup, type Operator, type Page, type Question, type Questionnaire } from './types.js'

export type Entry = {
  question: Question
  pagePosition: number
  optionIds: ReadonlySet<string>
  allowedOperators: readonly Operator[]
}
export type Index = { questions: Map<string, Entry>; pagePositions: Map<string, number> }
const indexes = new WeakMap<Questionnaire, Index>()

export function indexFor(questionnaire: Questionnaire): Index {
  const cached = indexes.get(questionnaire)
  if (cached) return cached
  const questions = new Map<string, Entry>()
  const pagePositions = new Map<string, number>()
  questionnaire.pages.forEach((page, pagePosition) => {
    if (pagePositions.has(page.id)) return
    pagePositions.set(page.id, pagePosition)
    for (const question of page.questions) {
      if (questions.has(question.id)) continue
      const answer = question.answer
      const optionIds = new Set(
        answer.type === 'yesNo'
          ? [answer.yes.id, answer.no.id]
          : answer.type === 'choice'
            ? answer.options.map((option) => option.id)
            : [],
      )
      questions.set(question.id, {
        question,
        pagePosition,
        optionIds,
        allowedOperators: operatorsFor(answer),
      })
    }
  })
  const index = { questions, pagePositions }
  indexes.set(questionnaire, index)
  return index
}

// Membership sets live for one evaluation, so caller-owned arrays are never cached.
export function membership() {
  const sets = new Map<readonly string[], Set<string>>()
  return (values: readonly string[], value: string): boolean => {
    if (values.length <= 8) {
      for (const selected of values) if (selected === value) return true
      return false
    }
    let set = sets.get(values)
    if (!set) {
      set = new Set(values)
      sets.set(values, set)
    }
    return set.has(value)
  }
}
export type Contains = ReturnType<typeof membership>

export function hasValue(values: readonly string[] | undefined): boolean {
  return values?.some((value) => value.trim().length > 0) ?? false
}

export function conditionMatches(
  condition: Condition,
  pagePosition: number,
  index: Index,
  answers: Answers,
  contains: Contains,
): boolean {
  const entry = index.questions.get(condition.questionId)
  if (!entry || entry.pagePosition >= pagePosition) return false
  if (!entry.allowedOperators.includes(condition.operator)) return false
  if (!condition.questionId) return false
  const values = answers.get(condition.questionId)
  if (condition.operator === 'is_answered') return hasValue(values)
  if (condition.operator === 'is_empty') return !hasValue(values)
  if (!condition.answerId) return false
  if (!values?.length) return false
  switch (condition.operator) {
    case 'equals':
      return values.length === 1 && values[0] === condition.answerId
    case 'not_equals':
      return values.length === 1 && values[0] !== '' && values[0] !== condition.answerId
    case 'in':
      return contains(values, condition.answerId)
    case 'not_in':
      return values.some((value) => value !== '') && !contains(values, condition.answerId)
    default:
      return false
  }
}

export function groupMatches(
  group: ConditionGroup,
  pagePosition: number,
  index: Index,
  answers: Answers,
  contains: Contains,
): boolean {
  for (const condition of group.conditions) {
    const result = conditionMatches(condition, pagePosition, index, answers, contains)
    if (group.match === 'all' && !result) return false
    if (group.match === 'any' && result) return true
  }
  return group.match === 'all'
}

export function pageMatches(
  page: Page,
  position: number,
  index: Index,
  answers: Answers,
  contains: Contains,
): boolean {
  let hasGroup = false
  for (const group of page.conditionGroups) {
    if (group.conditions.length === 0) continue
    hasGroup = true
    const matched = groupMatches(group, position, index, answers, contains)
    if (page.match === 'all' && !matched) return false
    if (page.match === 'any' && matched) return true
  }
  // ohme threw PrerequisiteConditionNotSupported for an unknown page match mode.
  // With nonempty groups, the engine returns false and fails closed.
  return !hasGroup || page.match === 'all'
}

