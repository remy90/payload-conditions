import type { FormState, OptionObject } from 'payload'
import {
  labelQuestionOptions,
  operatorOptionsFor,
  operatorStateFor,
} from '../src/condition/options.js'
import {
  answerFingerprint,
  answerOptionsFrom,
  operatorFingerprint,
  operatorsFrom,
  questionChoicesFrom,
  questionFingerprint,
} from '../src/condition/selectors.js'
import type { TranslationContext } from '../src/translations/index.js'

// These compose the same selector and option functions the condition components call.
export const questionOptionsFor = (
  fields: FormState,
  path: string,
  context: TranslationContext = {},
): OptionObject[] =>
  labelQuestionOptions(questionChoicesFrom(questionFingerprint(fields, path)), context)

export const answerOptionsFor = (fields: FormState, path: string): OptionObject[] =>
  answerOptionsFrom(answerFingerprint(fields, path))

export const operatorOptionsAt = (fields: FormState, path: string): OptionObject[] =>
  operatorOptionsFor(operatorsFrom(operatorFingerprint(fields, path)))

export const operatorStateAt = (
  fields: FormState,
  path: string,
  value: string | null | undefined,
) => operatorStateFor(operatorsFrom(operatorFingerprint(fields, path)), value)
