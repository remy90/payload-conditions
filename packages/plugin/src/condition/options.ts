import type { FormState, OptionObject } from 'payload'
import { operatorsFor, type Operator } from '@remy90/payload-conditions-engine'
import { normalizeOperator } from './normalizeOperator.js'
import { selectedQuestion, type QuestionChoices } from './formIndex.js'
import { translate, type TranslationContext } from '../translations/index.js'

/** The operators the selected source question allows, or undefined when none is selected. */
export const allowedOperators = (
  fields: FormState,
  path: string,
): readonly Operator[] | undefined => {
  const question = selectedQuestion(fields, path)
  return question ? operatorsFor(question.answer) : undefined
}

export const operatorStateFor = (
  allowed: readonly Operator[] | undefined,
  value: string | null | undefined,
) => {
  const mapped = allowed ? normalizeOperator(value, allowed) : value
  return { value: mapped, update: mapped !== value ? mapped : undefined }
}

/** Questions without a label get a numbered fallback in the current language. */
export const labelQuestionOptions = (
  { options, labelled }: QuestionChoices,
  context: TranslationContext,
): OptionObject[] => {
  if (labelled.every(Boolean)) return options
  return options.map((option, index) =>
    labelled[index]
      ? option
      : { ...option, label: translate(context, 'questionNumber', { number: index + 1 }) },
  )
}

export const operatorOptionsFor = (
  allowed: readonly Operator[] | undefined,
  context: TranslationContext = {},
): OptionObject[] =>
  (allowed ?? []).map((value) => ({ value, label: translate(context, value) }))
