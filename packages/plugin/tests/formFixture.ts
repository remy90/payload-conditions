import type { FormState } from 'payload'

export type FixtureCondition = {
  id: string
  questionId?: string
  operator?: string
  answerId?: string
}
export type FixtureQuestion = {
  id: string
  label: string
  type?: 'yesNo' | 'choice' | 'text'
  required?: boolean
  options?: { id: string; label: string }[]
  placeholder?: string
}
export type FixturePage = {
  id: string
  title?: string
  skippable?: boolean
  match?: 'all' | 'any'
  questions?: FixtureQuestion[]
  groups?: { id: string; match?: 'all' | 'any'; conditions: FixtureCondition[] }[]
}

/** Builds the flat FormState Payload holds for a questionnaire, one field per leaf. */
export const formState = (pages: FixturePage[], title = 'Survey'): FormState => {
  const fields: FormState = {
    title: { value: title },
    pages: { rows: pages.map(({ id }) => ({ id, blockType: 'page' })), value: pages.length },
  }
  pages.forEach((page, p) => {
    const base = `pages.${p}`
    fields[`${base}.id`] = { value: page.id }
    fields[`${base}.blockName`] = { value: page.title ?? '' }
    fields[`${base}.skippable`] = { value: page.skippable ?? false }
    fields[`${base}.match`] = { value: page.match ?? 'all' }
    const questions = page.questions ?? []
    fields[`${base}.questions`] = {
      rows: questions.map(({ id }) => ({ id })),
      value: questions.length,
    }
    questions.forEach((question, q) => {
      const path = `${base}.questions.${q}`
      const type = question.type ?? 'yesNo'
      fields[`${path}.id`] = { value: question.id }
      fields[`${path}.label`] = { value: question.label }
      fields[`${path}.required`] = { value: question.required ?? true }
      fields[`${path}.answer`] = { rows: [{ id: `${question.id}-a`, blockType: type }], value: 1 }
      const answer = `${path}.answer.0`
      if (type === 'yesNo') {
        fields[`${answer}.yesId`] = { value: `${question.id}-yes` }
        fields[`${answer}.yesLabel`] = { value: 'Yes' }
        fields[`${answer}.noId`] = { value: `${question.id}-no` }
        fields[`${answer}.noLabel`] = { value: 'No' }
      } else if (type === 'choice') {
        const options = question.options ?? []
        fields[`${answer}.hasMany`] = { value: false }
        fields[`${answer}.options`] = {
          rows: options.map(({ id }) => ({ id })),
          value: options.length,
        }
        options.forEach((option, o) => {
          fields[`${answer}.options.${o}.id`] = { value: option.id }
          fields[`${answer}.options.${o}.label`] = { value: option.label }
        })
      } else {
        fields[`${answer}.placeholder`] = { value: question.placeholder ?? '' }
      }
    })
    const groups = page.groups ?? []
    fields[`${base}.conditionGroups`] = {
      rows: groups.map(({ id }) => ({ id })),
      value: groups.length,
    }
    groups.forEach((group, g) => {
      const groupPath = `${base}.conditionGroups.${g}`
      fields[`${groupPath}.id`] = { value: group.id }
      fields[`${groupPath}.match`] = { value: group.match ?? 'all' }
      fields[`${groupPath}.conditions`] = {
        rows: group.conditions.map(({ id }) => ({ id })),
        value: group.conditions.length,
      }
      group.conditions.forEach((condition, c) => {
        const path = `${groupPath}.conditions.${c}`
        fields[`${path}.id`] = { value: condition.id }
        fields[`${path}.questionId`] = { value: condition.questionId ?? null }
        fields[`${path}.operator`] = { value: condition.operator ?? null }
        fields[`${path}.answerId`] = { value: condition.answerId ?? null }
      })
    })
  })
  return fields
}

const yesNo = (id: string, label = id): FixtureQuestion => ({ id, label, type: 'yesNo' })
const requires = (
  questionId: string,
  operator = 'equals',
  answerId = `${questionId}-yes`,
): FixturePage['groups'] => [
  {
    id: `g-${questionId}`,
    conditions: [{ id: `c-${questionId}`, questionId, operator, answerId }],
  },
]

/** Page 2 can never show because q1 would need to be both yes and no. Page 3 depends on page 2. */
export const brokenChain = (): FixturePage[] => [
  { id: 'p1', questions: [yesNo('q1', 'Children?')] },
  {
    id: 'p2',
    questions: [yesNo('q2', 'Pets?')],
    groups: [
      {
        id: 'g2',
        conditions: [
          { id: 'c2a', questionId: 'q1', operator: 'equals', answerId: 'q1-yes' },
          { id: 'c2b', questionId: 'q1', operator: 'equals', answerId: 'q1-no' },
        ],
      },
    ],
  },
  { id: 'p3', questions: [yesNo('q3')], groups: requires('q2') },
  { id: 'p4', questions: [yesNo('q4')], groups: requires('q2') },
]

export const healthyForm = (): FixturePage[] => [
  { id: 'p1', questions: [yesNo('q1', 'Children?')] },
  { id: 'p2', questions: [yesNo('q2')], groups: requires('q1') },
  { id: 'p3', questions: [yesNo('q3')], groups: requires('q2') },
]
