import { checkQuestionnaire } from '@remy90/payload-conditions-engine'
import {
  fromPayloadQuestionnaire,
  type StoredQuestionnaire,
} from '@remy90/payload-conditions-engine/payload'
import { ValidationError, type CollectionBeforeChangeHook } from 'payload'
import { normalizeQuestionnaire } from '../condition/normalizeQuestionnaire.js'
import { hasInvalidQuestionnaireArrays } from '../condition/storedShape.js'
import { issueErrors } from './issueErrors.js'
import { equalIgnoringUndefined } from './equalIgnoringUndefined.js'
import { fillQuestionNames } from '../fields/names.js'

export const questionnaireBeforeChange =
  (blocksField = 'pages'): CollectionBeforeChangeHook =>
  async ({ data, originalDoc, collection, req }) => {
    if (data[blocksField] === undefined && data._status === undefined) return data
    // Replay generated ids so repairs alone do not make unchanged pages look edited.
    const ids: string[] = []
    const normalize = (value: typeof data) => {
      fillQuestionNames(value, blocksField)
      let index = 0
      return value[blocksField] === undefined
        ? value
        : (normalizeQuestionnaire(
            value,
            () => {
              ids[index] ??= crypto.randomUUID()
              return ids[index++]
            },
            {
              blocksField,
              originalDoc: req.context.isRestoringVersion ? undefined : originalDoc,
            },
          ) as typeof data)
    }
    const normalized = normalize(data)
    const document = { ...originalDoc, ...normalized }
    if (originalDoc && document._status === originalDoc._status) {
      // Blocks equal to the stored ones are already normalized, so the stored document needs
      // no clone. Otherwise it may only differ because it needs repair, so compare after repair.
      const storedBlocks = () => normalize(structuredClone(originalDoc))[blocksField]
      if (
        (data[blocksField] !== undefined &&
          equalIgnoringUndefined(normalized[blocksField], originalDoc[blocksField])) ||
        equalIgnoringUndefined(document[blocksField], storedBlocks())
      )
        return normalized
    }
    const versions = collection.versions
    const drafts = versions && typeof versions === 'object' && versions.drafts
    const validateDrafts = drafts && typeof drafts === 'object' && drafts.validate
    if (drafts && !validateDrafts && document._status !== 'published') return normalized
    const stored: StoredQuestionnaire = { ...document, pages: document[blocksField] }
    if (hasInvalidQuestionnaireArrays(stored)) return normalized
    const issues = checkQuestionnaire(fromPayloadQuestionnaire(stored))
    const errors = issueErrors(stored, issues, { req }, blocksField)
    if (errors.length)
      throw new ValidationError({ collection: collection.slug, errors, req }, req.t)
    return normalized
  }
