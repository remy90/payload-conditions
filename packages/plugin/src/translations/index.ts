import type { LabelFunction } from 'payload'
import { en } from './languages/en.js'

const pluralKeys = {
  questionCount: ['questionCount_one', 'questionCount_other'],
  groupCount: ['groupCount_one', 'groupCount_other'],
  alsoBlocksPages: ['alsoBlocksPages_one', 'alsoBlocksPages_other'],
  logicIssueCount: ['logicIssueCount_one', 'logicIssueCount_other'],
  blockingPagesCount: ['blockingPagesCount_one', 'blockingPagesCount_other'],
  incompleteConditionCount: ['incompleteConditionCount_one', 'incompleteConditionCount_other'],
  usedByPages: ['usedByPages_one', 'usedByPages_other'],
} as const

type EnglishKey = keyof (typeof en)['plugin-questionnaire']
export type TranslationKey = EnglishKey | keyof typeof pluralKeys
type Translator = (key: never, options?: Record<string, unknown>) => string
export type TranslationContext = { req?: { t?: Translator }; t?: Translator }

// Payload 3.94 throws for a count lookup when the namespace is absent. A plural key is
// probed through a non-plural key, because some locales have no `_one` form.
const lookup = (
  t: Translator,
  translationKey: string,
  plural: boolean,
  options: Record<string, unknown>,
): string | undefined => {
  try {
    const probeKey = 'plugin-questionnaire:page'
    if (plural && t(probeKey as never) === probeKey) return undefined
    return t(translationKey as never, options)
  } catch {
    return undefined
  }
}

export const translate = (
  context: TranslationContext,
  key: TranslationKey,
  options: Record<string, unknown> = {},
): string => {
  const t = context.t ?? context.req?.t
  const translationKey = `plugin-questionnaire:${key}`
  const englishKey =
    key in pluralKeys
      ? pluralKeys[key as keyof typeof pluralKeys][options.count === 1 ? 0 : 1]
      : (key as EnglishKey)
  const translated = t ? lookup(t, translationKey, key in pluralKeys, options) : undefined
  if (translated !== undefined && translated !== translationKey) return translated
  return en['plugin-questionnaire'][englishKey].replace(/{{(\w+)}}/g, (_, name: string) =>
    String(options[name] ?? ''),
  )
}

export const label =
  (key: TranslationKey): LabelFunction =>
  ({ t }) =>
    translate({ t }, key)
