import { groupMatches, indexFor, conditionMatches, membership, pageMatches } from './conditions.js'
import type { Answers, Operator, Option, Question, Questionnaire } from './types.js'

export type OperatorLabels = Readonly<Record<Operator, string>>
export type ExplainOptions = { operatorLabels?: Partial<OperatorLabels> }
export type ConditionExplanation = { text: string; pass: boolean }
export type GroupExplanation = {
  match: 'all' | 'any'
  pass: boolean
  conditions: ConditionExplanation[]
}
export type PageExplanation = {
  id: string
  match: 'all' | 'any'
  pass: boolean
  groups: GroupExplanation[]
}
export type AnswerLabel = { id: string; question: string; value: string }

export const defaultOperatorLabels: OperatorLabels = {
  equals: 'is',
  not_equals: 'is not',
  in: 'includes',
  not_in: 'excludes',
  is_answered: 'is answered',
  is_empty: 'is empty',
}

function optionsOf(question: Question | undefined): Option[] {
  const answer = question?.answer
  if (answer?.type === 'yesNo') return [answer.yes, answer.no]
  if (answer?.type === 'choice') return answer.options
  return []
}

/**
 * Describes why each page is shown or hidden. The result for a page, group or condition
 * comes straight from the engine's own matching, so it never drifts from `evaluatePage`.
 */
export function explainPages(
  questionnaire: Questionnaire,
  options: ExplainOptions = {},
): (answers: Answers) => PageExplanation[] {
  const labels = { ...defaultOperatorLabels, ...options.operatorLabels }
  const index = indexFor(questionnaire)
  const text = (condition: Questionnaire['pages'][number]['conditionGroups'][number]['conditions'][number]) => {
    const question = index.questions.get(condition.questionId)?.question
    const subject = `${question?.label ?? condition.questionId} ${labels[condition.operator]}`
    if (condition.operator === 'is_answered' || condition.operator === 'is_empty') return subject
    const answerId = condition.answerId ?? ''
    return `${subject} ${optionsOf(question).find((option) => option.id === answerId)?.label ?? answerId}`
  }
  const rows = questionnaire.pages.map((page, position) => ({
    page,
    position,
    groups: page.conditionGroups.map((group) => ({
      group,
      conditions: group.conditions.map((condition) => ({ condition, text: text(condition) })),
    })),
  }))
  return (answers) => {
    const contains = membership()
    return rows.map(({ page, position, groups }) => ({
      id: page.id,
      match: page.match,
      pass: index.pagePositions.get(page.id) === position
        ? pageMatches(page, position, index, answers, contains)
        : false,
      groups: groups.map(({ group, conditions }) => ({
        match: group.match,
        pass: group.conditions.length === 0 || groupMatches(group, position, index, answers, contains),
        conditions: conditions.map(({ condition, text }) => ({
          text,
          pass: conditionMatches(condition, position, index, answers, contains),
        })),
      })),
    }))
  }
}

/** Lists each answered question with its label and the option labels the user picked. */
export function answerLabels(questionnaire: Questionnaire, answers: Answers): AnswerLabel[] {
  return questionnaire.pages.flatMap((page) =>
    page.questions.flatMap((question) => {
      const values = answers.get(question.id)
      if (!values?.length) return []
      const options = optionsOf(question)
      return [
        {
          id: question.id,
          question: question.label,
          value:
            question.answer.type === 'text'
              ? values.join(', ')
              : values
                  .map((value) => options.find((option) => option.id === value)?.label ?? value)
                  .join(', '),
        },
      ]
    }),
  )
}
