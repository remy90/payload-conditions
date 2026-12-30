import type { CollectionConfig } from 'payload'
import { createQuestionnairePage } from '../blocks/questionnairePage.js'
import { questionnaireBeforeChange } from '../hooks/questionnaireBeforeChange.js'
import { textField } from '../fields/validation.js'
import { label } from '../translations/index.js'

export type QuestionnairesCollectionOptions = {
  localized?: boolean
}

export const createQuestionnairesCollection = ({
  localized = false,
}: QuestionnairesCollectionOptions = {}): CollectionConfig => ({
  slug: 'questionnaires',
  labels: { singular: label('questionnaire'), plural: label('questionnaires') },
  hooks: {
    beforeChange: [questionnaireBeforeChange()],
  },
  admin: { useAsTitle: 'title' },
  fields: [
    textField('title', 'title', 200, true, localized),
    {
      name: 'logicHealth',
      type: 'ui',
      admin: {
        components: { Field: '@remy90/payload-conditions-plugin/client#LogicHealthBanner' },
      },
    },
    {
      name: 'pages',
      type: 'blocks',
      blocks: [createQuestionnairePage({ localized })],
      minRows: 1,
      required: true,
      label: label('pages'),
      labels: { plural: label('pages'), singular: label('page') },
    },
  ],
  versions: { drafts: true },
})

export const Questionnaires: CollectionConfig = createQuestionnairesCollection()
