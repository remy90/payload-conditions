import type { Field } from 'payload'
import { createAnswer } from './answer.js'
import { label } from '../translations/index.js'
import { textField, validateName } from './validation.js'

export const createQuestions = (localized = false): Field => ({
  name: 'questions',
  dbName: ({ tableName }) => `${tableName}_q`,
  label: label('questions'),
  labels: { singular: label('question'), plural: label('questions') },
  type: 'array',
  minRows: 1,
  required: true,
  fields: [
    {
      ...textField('label', 'question', 500, true, localized),
      admin: { description: label('questionDescription') },
    },
    { ...textField('name', 'name', 64, true), validate: validateName },
    {
      name: 'required',
      type: 'checkbox',
      defaultValue: true,
      label: label('required'),
      admin: { description: label('requiredDescription') },
    },
    createAnswer(localized),
  ],
  admin: {
    components: { RowLabel: '@remy90/payload-conditions-plugin/client#QuestionRowLabel' },
  },
})

export const questions: Field = createQuestions()
