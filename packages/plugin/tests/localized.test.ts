import { buildConfig, getPayload, type Payload } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { questionnairePlugin } from '../src/index.js'

type Row = Record<string, any>
const ids = (doc: Row) =>
  doc.pages.map((page: Row) => ({
    page: page.id,
    questions: page.questions.map((question: Row) => ({
      id: question.id,
      name: question.name,
      answer: question.answer.map((answer: Row) => ({
        yes: answer.yesId,
        no: answer.noId,
        options: answer.options?.map((option: Row) => option.id),
      })),
    })),
    groups: page.conditionGroups.map((group: Row) => ({
      id: group.id,
      match: group.match,
      conditions: group.conditions.map(({ id, questionId, operator, answerId }: Row) => ({
        id,
        questionId,
        operator,
        answerId,
      })),
    })),
  }))
const labels = (doc: Row) => ({
  title: doc.title,
  pages: doc.pages.map((page: Row) => ({
    blockName: page.blockName,
    questions: page.questions.map((question: Row) => ({
      label: question.label,
      answer: question.answer.map((answer: Row) => ({
        yesLabel: answer.yesLabel,
        noLabel: answer.noLabel,
        options: answer.options?.map((option: Row) => option.label),
        placeholder: answer.placeholder,
      })),
    })),
  })),
})

describe('localized questionnaires', () => {
  let payload: Payload
  let autoGenerate: boolean | undefined
  beforeAll(async () => {
    const config = await buildConfig({
      secret: 'test',
      localization: { locales: ['en', 'de', 'ja'], defaultLocale: 'en' },
      db: sqliteAdapter({ client: { url: ':memory:' } }),
      plugins: [questionnairePlugin({ localized: true })],
      typescript: { autoGenerate: false },
    })
    autoGenerate = config.typescript.autoGenerate
    payload = await getPayload({ config })
  })
  afterAll(async () => {
    await payload.destroy()
  })

  // Payload spawns a detached generate:types child when this is on. It outlives the run.
  it('keeps type generation off so no child process leaks', () => {
    expect(autoGenerate).toBe(false)
  })

  const english = {
    title: 'Trip',
    pages: [
      {
        blockType: 'page',
        blockName: 'Basics',
        questions: [
          {
            label: 'Colour',
            name: 'colour',
            answer: [{ blockType: 'choice', options: [{ label: 'Red' }, { label: 'Blue' }] }],
          },
          {
            label: 'Sure',
            name: 'sure',
            answer: [{ blockType: 'yesNo', yesLabel: 'Yes', noLabel: 'No' }],
          },
        ],
      },
      {
        blockType: 'page',
        blockName: 'Details',
        questions: [
          {
            label: 'Notes',
            name: 'notes',
            required: false,
            answer: [{ blockType: 'text', placeholder: 'Type here', maxLength: 100 }],
          },
        ],
      },
    ],
  }

  it('keeps ids and conditions shared while labels differ, for drafts and publishing', async () => {
    const draft = await payload.create({
      collection: 'questionnaires',
      draft: true,
      locale: 'en',
      data: english as never,
    })
    const first = (await payload.findByID({
      collection: 'questionnaires',
      id: draft.id,
      draft: true,
      locale: 'en',
    })) as Row
    const condition = {
      questionId: first.pages[0].questions[0].id,
      operator: 'equals',
      answerId: first.pages[0].questions[0].answer[0].options[0].id,
    }
    const withCondition = structuredClone(first)
    withCondition.pages[1].conditionGroups = [{ match: 'all', conditions: [condition] }]
    await payload.update({
      collection: 'questionnaires',
      id: draft.id,
      draft: true,
      locale: 'en',
      data: withCondition,
    })
    const en = (await payload.findByID({
      collection: 'questionnaires',
      id: draft.id,
      draft: true,
      locale: 'en',
    })) as Row

    const translate = async (locale: string, text: Record<string, any>) => {
      const source = structuredClone(en)
      source.title = text.title
      source.pages[0].blockName = text.page
      source.pages[0].questions[0].label = text.colour
      source.pages[0].questions[0].answer[0].options[0].label = text.red
      source.pages[0].questions[0].answer[0].options[1].label = text.blue
      source.pages[0].questions[1].answer[0].yesLabel = text.yes
      source.pages[0].questions[1].answer[0].noLabel = text.no
      source.pages[1].questions[0].answer[0].placeholder = text.placeholder
      await payload.update({
        collection: 'questionnaires',
        id: draft.id,
        draft: true,
        locale: locale as never,
        data: source,
      })
    }
    await translate('de', {
      title: 'Reise',
      page: 'Grundlagen',
      colour: 'Farbe',
      red: 'Rot',
      blue: 'Blau',
      yes: 'Ja',
      no: 'Nein',
      placeholder: 'Hier tippen',
    })
    await translate('ja', {
      title: '旅行',
      page: '基本',
      colour: '色',
      red: '赤',
      blue: '青',
      yes: 'はい',
      no: 'いいえ',
      placeholder: 'ここに入力',
    })

    const read = (locale: string) =>
      payload.findByID({
        collection: 'questionnaires',
        id: draft.id,
        draft: true,
        locale: locale as never,
      }) as Promise<Row>
    const [enDoc, deDoc, jaDoc] = [await read('en'), await read('de'), await read('ja')]
    expect(ids(deDoc)).toEqual(ids(enDoc))
    expect(ids(jaDoc)).toEqual(ids(enDoc))
    expect(ids(enDoc)[1].groups[0].conditions[0]).toMatchObject(condition)
    expect(labels(enDoc).title).toBe('Trip')
    expect(labels(deDoc).title).toBe('Reise')
    expect(labels(jaDoc).title).toBe('旅行')
    expect(labels(deDoc).pages[0].questions[0].answer[0].options).toEqual(['Rot', 'Blau'])
    expect(labels(jaDoc).pages[0].questions[0].answer[0].options).toEqual(['赤', '青'])
    expect(labels(jaDoc).pages[1].questions[0].answer[0].placeholder).toBe('ここに入力')
    expect(labels(deDoc).pages[0].questions[1].answer[0]).toMatchObject({
      yesLabel: 'Ja',
      noLabel: 'Nein',
    })

    for (const locale of ['en', 'de', 'ja']) {
      await payload.update({
        collection: 'questionnaires',
        id: draft.id,
        draft: false,
        _status: 'published',
        locale: locale as never,
        data: { _status: 'published' },
      } as never)
    }
    const published = [
      (await payload.findByID({ collection: 'questionnaires', id: draft.id, locale: 'en' })) as Row,
      (await payload.findByID({ collection: 'questionnaires', id: draft.id, locale: 'de' })) as Row,
      (await payload.findByID({ collection: 'questionnaires', id: draft.id, locale: 'ja' })) as Row,
    ]
    expect(ids(published[1])).toEqual(ids(enDoc))
    expect(ids(published[2])).toEqual(ids(enDoc))
    expect(published.map((doc) => doc.title)).toEqual(['Trip', 'Reise', '旅行'])
    expect(published[2]._status).toBe('published')
  })
})
