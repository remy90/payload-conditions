import type { FormState, OptionObject } from 'payload'
import type { Operator } from '@remy90/payload-conditions-engine'
import { questionChoices, selectedQuestion, type QuestionChoices } from './formIndex.js'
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
