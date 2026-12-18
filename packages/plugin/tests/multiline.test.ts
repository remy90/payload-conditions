import { describe, expect, it } from 'vitest'
import { textAnswerBlock } from '../src/blocks/Answers/text.js'
import { bundledTranslations } from '../src/translations/languages/index.js'
import { en } from '../src/translations/languages/en.js'

describe('text answer multiline', () => {
  it('adds a checkbox that defaults to false', () => {
    const field = textAnswerBlock.fields.find((item) => 'name' in item && item.name === 'multiline')
    expect(field).toMatchObject({ type: 'checkbox', defaultValue: false })
  })
  it('has a label in every language', () => {
    expect(en['plugin-questionnaire'].multiline).toBeTruthy()
    for (const [language, pack] of Object.entries(bundledTranslations))
      expect(pack['plugin-questionnaire'], language).toHaveProperty('multiline')
  })
})
