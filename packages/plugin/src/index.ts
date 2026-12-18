import { definePlugin, type CollectionAdminOptions, type CollectionConfig } from 'payload'
import { deepMergeSimple } from 'payload/shared'
import {
  Questionnaires,
  createQuestionnairesCollection,
  type QuestionnairesCollectionOptions,
} from './collections/Questionnaires.js'
import { bundledTranslations } from './translations/languages/index.js'
import { en } from './translations/languages/en.js'

export type QuestionnairePluginOptions = {
  enabled?: boolean
  preview?: CollectionAdminOptions['preview']
  livePreview?: CollectionAdminOptions['livePreview']
  /** Localize titles, labels, option labels and placeholders. Ids and conditions stay shared. */
  localized?: boolean
  /** Runs last, after preview, livePreview and localized are applied. */
  collectionOverrides?: (collection: CollectionConfig) => CollectionConfig
}

const defineQuestionnairePlugin = definePlugin<QuestionnairePluginOptions>({
  slug: 'questionnaire',
  plugin: ({
    config,
    enabled = true,
    preview,
    livePreview,
    localized = false,
    collectionOverrides,
  }) => {
    if (!enabled) return config
    const languages = config.i18n?.supportedLanguages
      ? Object.keys(config.i18n.supportedLanguages)
      : ['en']
    const translations = Object.fromEntries(
      languages.map((language) => [
        language,
        Object.hasOwn(bundledTranslations, language)
          ? bundledTranslations[language as keyof typeof bundledTranslations]
          : en,
      ]),
    )
    const base = localized ? createQuestionnairesCollection({ localized }) : Questionnaires
    const withAdmin: CollectionConfig =
      preview === undefined && livePreview === undefined
        ? base
        : {
            ...base,
            admin: {
              ...base.admin,
              ...(preview !== undefined ? { preview } : {}),
              ...(livePreview !== undefined ? { livePreview } : {}),
            },
          }
    const collection = collectionOverrides ? collectionOverrides(withAdmin) : withAdmin
    return {
      ...config,
      collections: [...(config.collections ?? []), collection],
      i18n: {
        ...config.i18n,
        translations: deepMergeSimple(translations, config.i18n?.translations ?? {}),
      },
    }
  },
})

export const questionnairePlugin = (options: QuestionnairePluginOptions = {}) =>
  defineQuestionnairePlugin(options)

export { Questionnaires, createQuestionnairesCollection, type QuestionnairesCollectionOptions }
export { QuestionnairePage, createQuestionnairePage } from './blocks/questionnairePage.js'
export { questionnaireBeforeChange } from './hooks/questionnaireBeforeChange.js'
export type * from '@remy90/payload-conditions-engine/payload'
