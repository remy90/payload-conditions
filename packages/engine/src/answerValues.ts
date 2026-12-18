import type { Answer, Option } from './types.js'

/** The selectable options of an answer. Text answers have none. */
export function optionsOf(answer: Answer | undefined): readonly Option[] {
  if (answer?.type === 'yesNo') return [answer.yes, answer.no]
  if (answer?.type === 'choice') return answer.options
  return []
}

/** True when at least one value has non-blank text. */
export function hasValue(values: readonly string[] | undefined): boolean {
  return values?.some((value) => value.trim().length > 0) ?? false
}
