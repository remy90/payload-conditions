import { expect, test } from 'vitest'
import {
  checkQuestionnaire,
  findPathToPage,
  resolveVisibility,
} from '@remy90/payload-conditions-engine'
import { fromPayloadQuestionnaire } from '@remy90/payload-conditions-engine/payload'
import type { StoredQuestionnaire } from '@remy90/payload-conditions-engine/payload'
import { trip } from './seed-data'

test('Jump here has a filled path to every reachable page of the trip questionnaire', () => {
  const questionnaire = fromPayloadQuestionnaire(trip('en') as StoredQuestionnaire)
  expect(checkQuestionnaire(questionnaire)).toEqual([])
  for (const page of questionnaire.pages) {
    const path = findPathToPage(questionnaire, page.id, { fillRequired: true })
    expect(path, page.id).toBeDefined()
    expect(resolveVisibility(questionnaire, path!).visiblePageIds.has(page.id)).toBe(true)
  }
})
