import type { FormState, OptionObject } from 'payload'
import { operatorsFor, type Operator } from '@remy90/payload-conditions-engine'
import { normalizeOperator } from './normalizeOperator.js'
import { questionChoices, selectedQuestion, type QuestionChoices } from './formIndex.js'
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

export const operatorState = (
  fields: FormState,
  path: string,
  value: string | null | undefined,
) => operatorStateFor(allowedOperators(fields, path), value)

const translatedChoices = new WeakMap<object, WeakMap<object, OptionObject[]>>()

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

export const buildQuestionOptions = (
  fields: FormState,
  path: string,
  context: TranslationContext = {},
): OptionObject[] => {
  const choices = questionChoices(fields, path)
  const t = context.t ?? context.req?.t
  if (!t || choices.labelled.every(Boolean)) return choices.options
  let byTranslator = translatedChoices.get(choices)
  if (!byTranslator) translatedChoices.set(choices, (byTranslator = new WeakMap()))
  let options = byTranslator.get(t)
  if (!options) byTranslator.set(t, (options = labelQuestionOptions(choices, context)))
  return options
}
export const buildAnswerOptions = (fields: FormState, path: string): OptionObject[] =>
  selectedQuestion(fields, path)?.options ?? []
export const operatorOptionsFor = (
  allowed: readonly Operator[] | undefined,
  context: TranslationContext = {},
): OptionObject[] =>
  (allowed ?? []).map((value) => ({ value, label: translate(context, value) }))

export const buildOperatorOptions = (
  fields: FormState,
  path: string,
  context: TranslationContext = {},
): OptionObject[] => operatorOptionsFor(allowedOperators(fields, path), context)
