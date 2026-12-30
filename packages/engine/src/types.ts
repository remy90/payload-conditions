export const operators = [
  'equals',
  'not_equals',
  'in',
  'not_in',
  'is_answered',
  'is_empty',
] as const
export type Operator = (typeof operators)[number]
export const unaryOperators = ['is_answered', 'is_empty'] as const
export type UnaryOperator = (typeof unaryOperators)[number]
export function isUnaryOperator(operator: unknown): operator is UnaryOperator {
  return unaryOperators.some((known) => known === operator)
}
export const matchModes = ['all', 'any'] as const
export type Match = (typeof matchModes)[number]
export type Option = { id: string; label: string }
export type Answer =
  | { type: 'yesNo'; yes: Option; no: Option }
  | { type: 'choice'; hasMany: boolean; options: Option[] }
  | { type: 'text'; placeholder?: string; maxLength: number; multiline?: boolean }
export type Question = {
  id: string
  name: string
  label: string
  required: boolean
  answer: Answer
}
// Unary operators (is_answered, is_empty) take no answerId and ignore one if present.
export type Condition = { id?: string; questionId: string; operator: Operator; answerId?: string }
export type ConditionGroup = { id?: string; match: Match; conditions: Condition[] }
export type Page = {
  id: string
  title?: string
  skippable: boolean
  questions: Question[]
  match: Match
  conditionGroups: ConditionGroup[]
}
export type Questionnaire = { id: string; title: string; pages: Page[] }
export type Answers = ReadonlyMap<string, readonly string[]>
export type AnswerIssue = {
  questionId: string
  pageId?: string
  issue:
    | 'required'
    | 'unknownOption'
    | 'tooManySelections'
    | 'tooLong'
    | 'unknownQuestion'
    | 'hiddenQuestion'
}

export const questionnaireIssueCodes = [
  'noPages',
  'emptyPage',
  'emptyGroup',
  'duplicateId',
  'duplicateName',
  'invalidName',
  'blankText',
  'duplicateOptionLabel',
  'unknownQuestion',
  'samePageQuestion',
  'laterQuestion',
  'unsupportedSource',
  'unknownAnswer',
  'operatorMismatch',
  'contradiction',
  'unreachablePage',
] as const
export type QuestionnaireIssueCode = (typeof questionnaireIssueCodes)[number]
export type UnreachableCause =
  | {
      kind: 'blockedByPage'
      /** Immediate upstream unreachable page IDs referenced by this page's conditions. */
      blockingPageIds: string[]
      /** Root unreachable page IDs at the top of the cascade chain. */
      rootPageIds: string[]
    }
  | {
      kind: 'conflict'
      /** The question whose constraints cannot simultaneously hold. */
      questionId: string
      /** Page IDs whose conditions introduce the conflicting constraints (including this page if applicable). */
      conflictingPageIds: string[]
    }
  | {
      kind: 'impossibleEmpty'
      /** Required question on an always-shown, non-skippable page used with `is_empty`. */
      questionId: string
      groupId?: string
      conditionId?: string
    }
  | {
      kind: 'allOptionsExcluded'
      /** Single-select question whose options are all excluded by `not_equals`. */
      questionId: string
      conflictingPageIds: string[]
    }
  | {
      /** Unreachable solely because a required `all` group on this page already has a `contradiction`. */
      kind: 'contradiction'
    }
export type QuestionnaireIssue = {
  code: QuestionnaireIssueCode
  message: string
  pageId?: string
  questionId?: string
  optionId?: string
  groupId?: string
  conditionId?: string
  cause?: UnreachableCause
}

const singleOperators = ['equals', 'not_equals', 'is_answered', 'is_empty'] as const
const multipleOperators = ['in', 'not_in', 'is_answered', 'is_empty'] as const
export function operatorsFor(answer: Answer): readonly Operator[] {
  if (answer.type === 'text') return unaryOperators
  if (answer.type !== 'yesNo' && answer.type !== 'choice') return []
  return answer.type === 'choice' && answer.hasMany ? multipleOperators : singleOperators
}
