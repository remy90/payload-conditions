import {
  isUnaryOperator,
  operators,
  summarizeIssues,
  type QuestionnaireIssue,
  type QuestionnaireIssueCode,
} from '@remy90/payload-conditions-engine'
import {
  firstUsableAnswerIndex,
  type StoredQuestionnaire,
} from '@remy90/payload-conditions-engine/payload'
import type { ValidationFieldError } from 'payload'
import { reachabilityMessage, type IssueLabels } from '../condition/issueMessages.js'
import { hasInvalidQuestionnaireArrays } from '../condition/storedShape.js'
import { translate, type TranslationContext, type TranslationKey } from '../translations/index.js'

const codesReportedByFieldValidators = [
  'noPages',
  'emptyPage',
  'emptyGroup',
  'blankText',
  'duplicateOptionLabel',
  'invalidName',
  'duplicateName',
] as const satisfies readonly QuestionnaireIssueCode[]
const isReportedHere = (
  code: QuestionnaireIssueCode,
): code is Exclude<QuestionnaireIssueCode, (typeof codesReportedByFieldValidators)[number]> =>
  !codesReportedByFieldValidators.some((fieldCode) => fieldCode === code)

const conditionFields: Partial<Record<QuestionnaireIssueCode, string>> = {
  unknownQuestion: 'questionId',
  samePageQuestion: 'questionId',
  laterQuestion: 'questionId',
  unsupportedSource: 'questionId',
  unknownAnswer: 'answerId',
  operatorMismatch: 'operator',
  contradiction: 'operator',
}
type Location = {
  pageId?: string
  questionId?: string
  optionId?: string
  groupId?: string
  conditionId?: string
  path: string
  complete?: boolean
}
const conditionKey = (pageId: string, groupId?: string, conditionId?: string) =>
  JSON.stringify([pageId, groupId, conditionId])
const pageKey = (pageId: string, questionId?: string, optionId?: string) =>
  JSON.stringify([pageId, questionId, optionId])
const id = (value: unknown): string | undefined =>
  value == null || value === '' ? undefined : String(value)

const errorLabel = (path: string, blocksField: string, context: TranslationContext): string => {
  const rows: Record<string, TranslationKey> = {
    page: 'page',
    questions: 'question',
    conditionGroups: 'conditionGroup',
    conditions: 'condition',
    options: 'option',
  }
  const fields: Record<string, TranslationKey> = {
    questionId: 'question',
    answerId: 'answer',
    operator: 'operator',
    yesId: 'yesLabel',
    noId: 'noLabel',
  }
  const segments = ['page', ...path.slice(blocksField.length + 1).split('.')]
  const labels: string[] = []
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index]
    const row = rows[segment]
    if (row) {
      const number = segments[index + 1]
      if (/^\d+$/.test(number ?? '')) {
        labels.push(`${translate(context, row)} ${Number(number) + 1}`)
        index++
      } else if (segment === 'conditionGroups') {
        labels.push(translate(context, 'conditionGroups'))
      }
    } else if (fields[segment]) {
      labels.push(translate(context, fields[segment]))
    }
  }
  return labels.join(' > ')
}

export const issueErrors = (
  document: StoredQuestionnaire,
  issues: QuestionnaireIssue[],
  context: TranslationContext = {},
  blocksField = 'pages',
): ValidationFieldError[] => {
  if (hasInvalidQuestionnaireArrays(document)) return []
  const locations: Location[] = []
  const labels = {
    questions: new Map<string, { label: string; pageNumber: number }>(),
    pages: new Map<string, { pageNumber: number; title?: string }>(),
  } satisfies IssueLabels
  const ids = new Map<string, string[]>()
  const addId = (value: string, path: string) => ids.set(value, [...(ids.get(value) ?? []), path])
  for (const [p, page] of (document.pages ?? []).entries()) {
    if (page.blockType !== 'page' || id(page.id) === undefined) continue
    const pageId = String(page.id)
    const path = `${blocksField}.${p}`
    locations.push({ pageId, path })
    labels.pages.set(pageId, { pageNumber: p + 1, title: page.blockName ?? undefined })
    addId(pageId, `${path}.id`)
    for (const [q, question] of (page.questions ?? []).entries()) {
      const answerIndex = firstUsableAnswerIndex(question)
      if (answerIndex === -1) continue
      const questionId = String(question.id)
      const questionPath = `${path}.questions.${q}`
      locations.push({ pageId, questionId, path: questionPath })
      addId(questionId, `${questionPath}.id`)
      labels.questions.set(questionId, { label: question.label ?? questionId, pageNumber: p + 1 })
      const answer = question.answer![answerIndex]
      const answerPath = `${questionPath}.answer.${answerIndex}`
      if (answer.blockType === 'yesNo') {
        for (const key of ['yes', 'no'] as const) {
          const optionId = String(answer[`${key}Id`])
          locations.push({ pageId, questionId, optionId, path: `${answerPath}.${key}Label` })
          addId(optionId, `${answerPath}.${key}Id`)
        }
      } else if (answer.blockType === 'choice') {
        for (const [o, option] of (answer.options ?? []).entries()) {
          if (id(option.id) === undefined) continue
          const optionId = String(option.id)
          locations.push({ pageId, questionId, optionId, path: `${answerPath}.options.${o}.label` })
          addId(optionId, `${answerPath}.options.${o}.id`)
        }
      }
    }
    for (const [g, group] of (page.conditionGroups ?? []).entries()) {
      const groupId = id(group.id)
      if (groupId === undefined) continue
      const groupPath = `${path}.conditionGroups.${g}`
      locations.push({ pageId, groupId, path: groupPath })
      for (const [c, condition] of (group.conditions ?? []).entries()) {
        const conditionId = id(condition.id)
        if (conditionId === undefined) continue
        locations.push({
          pageId,
          groupId,
          conditionId,
          path: `${groupPath}.conditions.${c}`,
          complete: !!(
            condition.questionId &&
            operators.includes(condition.operator) &&
            (isUnaryOperator(condition.operator) || condition.answerId)
          ),
        })
      }
    }
  }
  const byCondition = new Map<string, Location>()
  const byPage = new Map<string, Location>()
  for (const location of locations) {
    if (location.pageId === undefined) continue
    if (location.groupId !== undefined) {
      const key = conditionKey(location.pageId, location.groupId, location.conditionId)
      if (!byCondition.has(key)) byCondition.set(key, location)
    } else {
      const key = pageKey(location.pageId, location.questionId, location.optionId)
      if (!byPage.has(key)) byPage.set(key, location)
    }
  }
  const duplicates = new Map([...ids].map(([id, paths]) => [id, paths.slice(1)]))
  const errors: ValidationFieldError[] = []
  const { rootIssues, cascadesByRootPageId } = summarizeIssues(issues)
  const suffixedContradictionPages = new Set<string>()
  for (const issue of rootIssues) {
    if (!isReportedHere(issue.code)) continue
    let path: string | undefined
    if (issue.code === 'duplicateId') {
      const target = issue.optionId ?? issue.questionId ?? issue.pageId
      path = target === undefined ? undefined : duplicates.get(target)?.shift()
    } else if (issue.conditionId !== undefined || issue.groupId !== undefined) {
      const location =
        issue.pageId === undefined
          ? undefined
          : byCondition.get(conditionKey(issue.pageId, issue.groupId, issue.conditionId))
      if (location?.complete === false) continue
      const field =
        issue.code === 'unreachablePage'
          ? issue.cause?.kind === 'impossibleEmpty'
            ? 'operator'
            : undefined
          : conditionFields[issue.code]
      if (!field) continue
      path = location && `${location.path}.${field}`
    } else if (issue.code === 'unreachablePage') {
      const location =
        issue.pageId === undefined
          ? undefined
          : byPage.get(pageKey(issue.pageId, issue.questionId, issue.optionId))
      path = location && `${location.path}.conditionGroups`
    }
    if (path) {
      let blockedPageCount = 0
      if (issue.pageId !== undefined) {
        const downstream = cascadesByRootPageId.get(issue.pageId)?.length ?? 0
        if (issue.code === 'unreachablePage') {
          blockedPageCount = downstream
        } else if (
          issue.code === 'contradiction' &&
          !suffixedContradictionPages.has(issue.pageId)
        ) {
          suffixedContradictionPages.add(issue.pageId)
          blockedPageCount = downstream
        }
      }
      errors.push({
        path,
        label: errorLabel(path, blocksField, context),
        message: reachabilityMessage(context, issue, labels, blockedPageCount),
      })
    }
  }
  return errors
}
