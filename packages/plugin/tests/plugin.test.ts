import type { Config } from 'payload'
import { describe, expect, it } from 'vitest'
import { ja } from '../src/translations/languages/ja.js'
import { questionnairePlugin, Questionnaires } from '../src/index.js'

const baseConfig: Config = {
  secret: 'test',
  db: {
    defaultIDType: 'text',
    init: () => {
      throw new Error('Unexpected database initialization')
    },
  },
}

describe('questionnairePlugin', () => {
  it('uses the definePlugin slug and leaves disabled config unchanged', async () => {
    const plugin = questionnairePlugin({ enabled: false })
    expect(plugin.slug).toBe('questionnaire')
    const config = Object.freeze({ ...baseConfig, collections: Object.freeze([]) as unknown as [] })
    expect(await plugin(config)).toBe(config)
  })

  it('appends the collection without changing the host config', async () => {
    const existing = { slug: 'existing', fields: [] }
    const collections = Object.freeze([existing])
    const config = Object.freeze({ ...baseConfig, collections: collections as unknown as [] })
    const result = await questionnairePlugin()(config)
    expect(result.collections).toEqual([existing, Questionnaires])
    expect(config.collections).toEqual([existing])
    expect(config.i18n).toBeUndefined()
  })

  it.each(['preview', 'livePreview', 'both'])(
    'accepts %s options without mutating defaults',
    async (mode) => {
      const options = {
        ...(mode !== 'livePreview' ? { preview: () => '/preview' } : {}),
        ...(mode !== 'preview' ? { livePreview: { url: '/live' } } : {}),
      }
      const result = await questionnairePlugin(options)(baseConfig)
      expect(result.collections?.[0]?.admin).toEqual({ ...Questionnaires.admin, ...options })
      expect(Questionnaires.admin?.preview).toBeUndefined()
      expect(Questionnaires.admin?.livePreview).toBeUndefined()
    },
  )

  it('merges English defaults with host translation overrides', async () => {
    const result = await questionnairePlugin()({
      ...baseConfig,
      i18n: {
        translations: { en: { 'plugin-questionnaire': { title: 'Survey title' } } },
      },
    })
    expect(result.i18n?.translations?.en).toMatchObject({
      'plugin-questionnaire': { title: 'Survey title', pages: 'Pages' },
    })
  })

  it('adds the bundled language for each supported language and English for the rest', async () => {
    const result = await questionnairePlugin()({
      ...baseConfig,
      i18n: {
        supportedLanguages: { en: {}, ja: {}, sv: {} } as never,
        translations: { ja: { 'plugin-questionnaire': { title: '題名' } } },
      },
    })
    const translations = result.i18n?.translations as Record<string, Record<string, any>>
    expect(translations.ja['plugin-questionnaire']).toMatchObject({
      title: '題名',
      pages: ja['plugin-questionnaire'].pages,
    })
    expect(translations.sv['plugin-questionnaire'].pages).toBe('Pages')
    expect(translations.en['plugin-questionnaire'].pages).toBe('Pages')
  })
})
