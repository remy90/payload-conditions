import { getPayload } from 'payload'
import config from './payload.config.js'
import { feedback, locales, trip } from './seed-data.js'
import { fromPayloadQuestionnaire } from '@remy90/payload-conditions-engine/payload'
import type { Questionnaire } from './payload-types.js'
import type { Locale } from './seed-data.js'
import assert from 'node:assert/strict'
import { validationFixtures } from './validation-fixtures.js'

function savedIds(value: unknown, path = ''): [string, unknown][] {
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, child]) => {
    const childPath = `${path}.${key}`
    // Unary conditions store no answerId, and the database reads it back as null.
    return ['id', 'yesId', 'noId', 'questionId', 'answerId'].includes(key)
      ? child == null
        ? []
        : [[childPath, child] as [string, unknown]]
      : savedIds(child, childPath)
  })
}

const payload = await getPayload({ config })
try {
  const users = await payload.find({
    collection: 'users',
    where: { email: { equals: 'demo@example.com' } },
  })
  if (!users.docs.length)
    await payload.create({
      collection: 'users',
      data: { email: 'demo@example.com', password: 'demo' },
    })
  const upsert = async (
    source: Pick<Questionnaire, 'title' | 'pages'>,
    findTitle: string,
    locale: Locale,
  ) => {
    const existing = await payload.find({
      collection: 'questionnaires',
      where: { title: { equals: findTitle } },
      draft: true,
      locale: 'en',
    })
    const data = { title: source.title, pages: source.pages, _status: 'published' as const }
    return existing.docs[0]
      ? payload.update({ collection: 'questionnaires', id: existing.docs[0].id, data, locale })
      : payload.create({ collection: 'questionnaires', data, locale })
  }
  const verify = async (
    id: number | string,
    source: Pick<Questionnaire, 'title' | 'pages'>,
    locale: Locale,
  ) => {
    const read = await payload.findByID({
      collection: 'questionnaires',
      id,
      draft: false,
      locale,
    })
    // Check every page, question, option and condition reference through the public adapter.
    assert.deepEqual(fromPayloadQuestionnaire(read).pages, fromPayloadQuestionnaire(source).pages)
    // The adapter omits group and condition row ids, so verify those on the stored tree too.
    assert.deepEqual(
      Object.fromEntries(savedIds(read.pages)),
      Object.fromEntries(savedIds(source.pages)),
    )
    assert.equal(read._status, 'published')
  }

  // The trip questionnaire has the same ids and conditions in every locale.
  const englishTrip = trip('en')
  let tripId: number | string | undefined
  for (const locale of locales) {
    const source = trip(locale)
    const doc = await upsert(source, englishTrip.title, locale)
    tripId = doc.id
    await verify(doc.id, source, locale)
  }
  payload.logger.info(`Seeded and verified in ${locales.join(', ')}: /q/${tripId}`)

  // The feedback questionnaire has the same ids and conditions in every locale.
  const english = feedback('en')
  let feedbackId: number | string | undefined
  for (const locale of locales) {
    const source = feedback(locale)
    const doc = await upsert(source, english.title, locale)
    feedbackId = doc.id
    await verify(doc.id, source, locale)
  }
  payload.logger.info(`Seeded and verified in ${locales.join(', ')}: /q/${feedbackId}`)
  if (process.env.DEMO_VALIDATION_FIXTURES === '1') {
    for (const fixture of validationFixtures()) {
      const existing = await payload.find({
        collection: 'questionnaires',
        where: { title: { equals: fixture.title } },
        draft: true,
      })
      const data = { ...fixture, _status: 'draft' as const }
      const saved = existing.docs[0]
        ? await payload.update({
            collection: 'questionnaires',
            id: existing.docs[0].id,
            data,
            draft: true,
          })
        : await payload.create({ collection: 'questionnaires', data, draft: true })
      payload.logger.info(`${fixture.title}: /admin/collections/questionnaires/${saved.id}`)
    }
  }
} finally {
  await payload.destroy()
}
