'use client'

import { useState } from 'react'
import { QuestionnaireDemo } from '../../../src/demo-ui/QuestionnaireDemo'
import { feedback, locales, trip, type Locale } from '../../../src/seed-data'

export function ShowcaseQuestionnaire({ slug }: { slug: 'trip' | 'feedback' }) {
  const [locale, setLocale] = useState<Locale>('en')
  const source = slug === 'trip' ? trip : feedback(locale)
  return (
    <>
      {slug === 'feedback' && (
        <nav aria-label="Language" style={{ fontFamily: 'system-ui', padding: '12px 24px' }}>
          {locales.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={code === locale}
              onClick={() => setLocale(code)}
              style={{ marginRight: 8, fontWeight: code === locale ? 700 : 400 }}
            >
              {code}
            </button>
          ))}
        </nav>
      )}
      <QuestionnaireDemo key={locale} document={source} logicOpen />
    </>
  )
}
