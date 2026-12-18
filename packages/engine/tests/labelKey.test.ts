import { describe, expect, it } from 'vitest'
import { labelKey } from '../src/index.js'

describe('labelKey', () => {
  it('trims, case-folds and normalizes to NFC', () => {
    expect(labelKey('  Red  ')).toBe('red')
    expect(labelKey('Cafe\u0301')).toBe(labelKey('CAF\u00c9'))
  })
})
