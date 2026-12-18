import type { FieldHook, TextField } from 'payload'
import {
  label,
  translate,
  type TranslationContext,
  type TranslationKey,
} from '../translations/index.js'

type Context = TranslationContext & {
  data?: unknown
  path?: (string | number)[]
  siblingData?: Record<string, unknown>
  req?: { context?: Record<string, unknown> }
}
const at = (data: unknown, path: (string | number)[]): unknown =>
  path.reduce<unknown>(
    (value, key) =>
      value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined,
    data,
  )

/** Same comparison as the engine's duplicate label check. */
export const labelKey = (value: string): string => value.normalize('NFC').trim().toLocaleLowerCase()

const isRow = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

// Offsets from the end of pages.N.questions.M.name.
const nameFieldPathOffsets = { pageIndex: -4, questionIndex: -2 } as const

// Offsets from the end of pages.N.questions.M.answer.K.options.L.label.
const optionLabelFieldPathOffsets = { optionIndex: -2 } as const

const rowArrays = (data: unknown, key: string): Record<string, unknown>[][] => {
  if (Array.isArray(data)) return data.flatMap((value) => rowArrays(value, key))
  if (!data || typeof data !== 'object') return []
  return Object.entries(data).flatMap(([name, value]) =>
    name === key && Array.isArray(value) ? [value.filter(isRow)] : rowArrays(value, key),
  )
}

const nameCountsKey = '__questionnairePluginNameCounts'

const countNames = (pages: unknown[]): Map<string, number> => {
  const counts = new Map<string, number>()
  for (const page of pages) {
    if (!isRow(page) || !Array.isArray(page.questions)) continue
    for (const question of page.questions) {
      if (!isRow(question) || typeof question.name !== 'string') continue
      const name = question.name.trim()
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return counts
}

// Payload runs this validator once per question. The counts live in the request, keyed by the
// pages array, so a publish reads every question once instead of once per question.
const requestNameCounts = (pages: unknown[], req: Context['req']): Map<string, number> => {
  if (!req?.context) return countNames(pages)
  let cache = req.context[nameCountsKey]
  if (!(cache instanceof WeakMap)) {
    cache = new WeakMap<object, Map<string, number>>()
    req.context[nameCountsKey] = cache
  }
  const counts = cache as WeakMap<object, Map<string, number>>
  let result = counts.get(pages)
  if (!result) {
    result = countNames(pages)
    counts.set(pages, result)
  }
  return result
}

export const validateName = (value: unknown, context: Context): true | string => {
  const valid = textValidator({ required: true, maxLength: 64 })(value, context)
  if (valid !== true) return valid
  const name = String(value).trim()
  if (!/^[a-z][a-z0-9_]*$/.test(name)) return translate(context, 'invalidName')
  if (!context.path) {
    return rowArrays(context.data, 'questions')
      .flat()
      .some(
        (question) =>
          question.id !== context.siblingData?.id &&
          typeof question.name === 'string' &&
          question.name.trim() === name,
      )
      ? translate(context, 'duplicateName')
      : true
  }
  const path = context.path
  const pages = at(context.data, path.slice(0, nameFieldPathOffsets.pageIndex))
  if (!Array.isArray(pages)) return true
  const own = at(pages, [
    String(path.at(nameFieldPathOffsets.pageIndex)),
    'questions',
    String(path.at(nameFieldPathOffsets.questionIndex)),
  ])
  const ownName = isRow(own) && typeof own.name === 'string' ? own.name.trim() : undefined
  const count = requestNameCounts(pages, context.req).get(name) ?? 0
  return count - (ownName === name ? 1 : 0) > 0 ? translate(context, 'duplicateName') : true
}

export const validateOptionLabel = (value: unknown, context: Context): true | string => {
  const valid = textValidator({ required: true, maxLength: 200 })(value, context)
  if (valid !== true) return valid
  const path = context.path
  const options = path
    ? at(context.data, path.slice(0, optionLabelFieldPathOffsets.optionIndex))
    : rowArrays(context.data, 'options').find((rows) =>
        rows.some((option) => option.id === context.siblingData?.id),
      )
  const label = labelKey(String(value))
  return Array.isArray(options) &&
    options.some(
      (option, index) =>
        isRow(option) &&
        (path
          ? String(index) !== String(path.at(optionLabelFieldPathOffsets.optionIndex))
          : option.id !== context.siblingData?.id) &&
        typeof option.label === 'string' &&
        labelKey(option.label) === label,
    )
    ? translate(context, 'duplicateOptionLabel')
    : true
}

export const validateYesNoLabel =
  (key: 'yesLabel' | 'noLabel') =>
  (value: unknown, context: Context): true | string => {
    const valid = textValidator({ required: true, maxLength: 200 })(value, context)
    if (valid !== true) return valid
    const other = context.siblingData?.[key === 'yesLabel' ? 'noLabel' : 'yesLabel']
    return typeof other === 'string' &&
      labelKey(other) === labelKey(String(value))
      ? translate(context, 'duplicateOptionLabel')
      : true
  }

export const validateMaxLength = (value: unknown, context: TranslationContext): true | string =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10000
    ? true
    : translate(context, 'invalidMaxLength')

export const textField = (
  name: string,
  key: TranslationKey,
  maxLength: number,
  required = false,
  localized = false,
): TextField => ({
  name,
  type: 'text',
  label: label(key),
  ...(localized ? { localized } : {}),
  required,
  maxLength,
  hooks: { beforeValidate: [trimText] },
  validate: textValidator({ required, maxLength }),
})

export const trimText: FieldHook = ({ value }) => (typeof value === 'string' ? value.trim() : value)

export const textValidator =
  ({ required = false, maxLength }: { required?: boolean; maxLength: number }) =>
  (value: unknown, context: TranslationContext): true | string => {
    if (value == null || value === '') return required ? translate(context, 'requiredText') : true
    if (typeof value !== 'string') return translate(context, 'invalidText')
    const text = value.trim()
    if (required && !text) return translate(context, 'requiredText')
    return text.length > maxLength ? translate(context, 'tooLong', { max: maxLength }) : true
  }
