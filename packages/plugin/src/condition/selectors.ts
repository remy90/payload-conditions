import type { FormState, OptionObject } from 'payload'
import type { Operator } from '@remy90/payload-conditions-engine'
import {
  formIndex,
  questionChoices,
  questionIdsOnPage,
  selectedQuestion,
  type QuestionChoices,
} from './formIndex.js'
import { allowedOperators } from './options.js'

/**
 * Each selector returns a string. `useFormFields` compares selector results with `Object.is`,
 * so a select only re-renders when its own fingerprint changes.
 */

export const questionFingerprint = (fields: FormState, path: string): string => {
  const { options, labelled } = questionChoices(fields, path)
  return JSON.stringify(options.map(({ value, label }, index) => [value, label, labelled[index]]))
}

export const questionChoicesFrom = (fingerprint: string): QuestionChoices => {
  const rows = JSON.parse(fingerprint) as [string, string, boolean][]
  return {
    options: rows.map(([value, label]) => ({ value, label })),
    labelled: rows.map(([, , labelled]) => labelled),
  }
}

export const operatorFingerprint = (fields: FormState, path: string): string =>
  allowedOperators(fields, path)?.join(',') ?? '-'

export const operatorsFrom = (fingerprint: string): Operator[] | undefined =>
  fingerprint === '-' ? undefined : (fingerprint.split(',').filter(Boolean) as Operator[])

export const answerFingerprint = (fields: FormState, path: string): string =>
  JSON.stringify(
    (selectedQuestion(fields, path)?.options ?? []).map(({ value, label }) => [value, label]),
  )

export const answerOptionsFrom = (fingerprint: string): OptionObject[] =>
  (JSON.parse(fingerprint) as [string, string][]).map(([value, label]) => ({ value, label }))

/** `'3,11,41'`: 0-based pages whose conditions reference the question. `''` when none. */
export const questionDependentsFingerprint = (fields: FormState, questionId: string): string =>
  (formIndex(fields).dependentsByQuestionId.get(questionId) ?? []).join(',')

/** Same format, merged over every question on the page row at `pagePath`. */
export const pageDependentsFingerprint = (fields: FormState, pagePath: string): string => {
  const { dependentsByQuestionId } = formIndex(fields)
  const pages = new Set<number>()
  for (const id of questionIdsOnPage(fields, pagePath))
    for (const page of dependentsByQuestionId.get(id) ?? []) pages.add(page)
  return [...pages].sort((a, b) => a - b).join(',')
}

export const dependentPagesFrom = (fingerprint: string): number[] =>
  fingerprint === '' ? [] : fingerprint.split(',').map(Number)
