import { describe, expect, it, vi } from 'vitest'
import { ValidationError, type CollectionBeforeChangeHook } from 'payload'
import { equalIgnoringUndefined } from '../src/hooks/equalIgnoringUndefined.js'
import { questionnaireBeforeChange } from '../src/hooks/questionnaireBeforeChange.js'
import { issueErrors } from '../src/hooks/issueErrors.js'

const question = (
  id: string,
  answer: object = {
    blockType: 'yesNo',
    yesId: `${id}-yes`,
    noId: `${id}-no`,
    yesLabel: 'Yes',
    noLabel: 'No',
  },
) => ({
  id,
  name: id,
  label: id,
  required: true,
  answer: [answer],
})
const document = () => ({
  title: 'Survey',
  pages: [
    { id: 'p1', blockType: 'page', questions: [question('q1')] },
    {
      id: 'p2',
      blockType: 'page',
      questions: [question('q2')],
      conditionGroups: [
        {
          id: 'g',
          conditions: [{ id: 'c', questionId: 'missing', operator: 'equals', answerId: 'gone' }],
        },
      ],
    },
  ],
})
const run = (
  data: Record<string, unknown>,
  versions: unknown = { drafts: true },
  originalDoc?: object,
  blocksField = 'pages',
) =>
  questionnaireBeforeChange(blocksField)({
    data,
    originalDoc,
    collection: { slug: 'custom', versions },
    req: { context: {} },
  } as unknown as Parameters<CollectionBeforeChangeHook>[0])

it('maps condition issues without looking up the missing source question', () => {
  const data = document()
  expect(
    issueErrors(data, [
      {
        code: 'unknownAnswer',
        message: 'engine text',
        pageId: 'p2',
        groupId: 'g',
        conditionId: 'c',
        questionId: 'missing',
      },
    ]),
  ).toEqual([
    {
      path: 'pages.1.conditionGroups.0.conditions.0.answerId',
      label: 'Page 2 > Condition group 1 > Condition 1 > Answer',
      message: 'Select a current answer option for the selected question.',
    },
  ])
})

it('keeps every duplicate id path and reports second and subsequent occurrences', () => {
  const data = {
    pages: [{ id: 'same', blockType: 'page', questions: [question('same'), question('same')] }],
  }
  expect(
    issueErrors(data, [
      { code: 'duplicateId', message: '', pageId: 'same', questionId: 'same' },
      {
        code: 'duplicateId',
        message: '',
        pageId: 'same',
        questionId: 'same',
        optionId: 'same-yes',
      },
      { code: 'duplicateId', message: '', pageId: 'same', questionId: 'same', optionId: 'same-no' },
      { code: 'duplicateId', message: '', pageId: 'same', questionId: 'same' },
    ]).map((error) => error.path),
  ).toEqual([
    'pages.0.questions.0.id',
    'pages.0.questions.1.answer.0.yesId',
    'pages.0.questions.1.answer.0.noId',
    'pages.0.questions.1.id',
  ])
})

it('labels duplicate ids on hidden fields for the validation toast', async () => {
  const data = document()
  data.pages[0].questions.push(question('q1'))
  try {
    await run({ ...data, _status: 'published' })
    expect.fail('Expected validation')
  } catch (error) {
    expect(error).toBeInstanceOf(ValidationError)
    expect((error as ValidationError).data?.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'pages.0.questions.1.id',
          label: 'Page 1 > Question 2',
        }),
      ]),
    )
  }
})

it('maps label and title locations and drops field-validator issues and incomplete conditions', () => {
  const data = document()
  data.pages[1].conditionGroups![0].conditions[0].answerId = ''
  expect(
    issueErrors(data, [
      { code: 'blankText', message: '' },
      {
        code: 'duplicateOptionLabel',
        message: '',
        pageId: 'p1',
        questionId: 'q1',
        optionId: 'q1-yes',
      },
      { code: 'unknownQuestion', message: '', pageId: 'p2', groupId: 'g', conditionId: 'c' },
    ]),
  ).toEqual([])
})

it('drops incomplete conditions with invalid operators like the adapter', async () => {
  const data = document()
  data.pages[1].conditionGroups![0].conditions[0].operator = 'invalid'
  expect(
    issueErrors(data, [
      { code: 'unknownQuestion', message: '', pageId: 'p2', groupId: 'g', conditionId: 'c' },
    ]),
  ).toEqual([])
  await expect(run({ ...data, _status: 'published' })).resolves.toBeDefined()
})

it('maps unreachable pages and drops issues without a matching field mapping', () => {
  const data = document()
  expect(
    issueErrors(data, [
      { code: 'unknownAnswer', message: '', pageId: 'p1', questionId: 'q1' },
      { code: 'unreachablePage', message: '', pageId: 'p2' },
      { code: 'unmapped' as never, message: '', pageId: 'p1' },
      { code: 'unmapped' as never, message: '', pageId: 'p2', groupId: 'g', conditionId: 'c' },
    ]),
  ).toEqual([
    {
      path: 'pages.1.conditionGroups',
      label: 'Page 2 > Condition groups',
      message: 'This page can never become visible.',
    },
  ])
})

describe('publish gating and inline ValidationError', () => {
  it('saves drafts and blocks publishing with field errors', async () => {
    const data = document()
    expect(await run({ ...data, _status: 'draft' })).toEqual({ ...data, _status: 'draft' })
    try {
      await run({ ...data, _status: 'published' })
      expect.fail('Expected validation')
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError)
      expect((error as ValidationError).status).toBe(400)
      expect((error as ValidationError).data).toMatchObject({
        collection: 'custom',
        errors: [
          {
            path: 'pages.1.conditionGroups.0.conditions.0.questionId',
            message: 'The source question does not exist.',
          },
        ],
      })
    }
  })

  it.each([false, undefined, {}, { drafts: false }, { drafts: { validate: true } }])(
    'validates without drafts or with drafts.validate: %j',
    async (versions) => {
      const settings = versions === undefined ? null : versions
      await expect(run(document(), settings)).rejects.toBeInstanceOf(ValidationError)
    },
  )

  it('uses original status on partial updates and supports a custom blocks field', async () => {
    const data = document()
    await expect(
      run(
        { survey: data.pages },
        { drafts: true },
        { title: 'Survey', _status: 'published' },
        'survey',
      ),
    ).rejects.toBeInstanceOf(ValidationError)
    expect(await run({ title: 'Changed', _status: 'draft' }, { drafts: true }, data)).toEqual({
      title: 'Changed',
      _status: 'draft',
    })
  })

  it('skips unrelated partial updates and validates a status-only publish', async () => {
    const originalDoc = { ...document(), _status: 'published' }
    const data = { deletedAt: '2026-11-17T00:00:00.000Z' }
    expect(await run(data, { drafts: true }, originalDoc)).toEqual(data)
    expect(await run(data, false, originalDoc)).toEqual(data)
    await expect(
      run({ _status: 'published' }, { drafts: true }, { ...originalDoc, _status: 'draft' }),
    ).rejects.toBeInstanceOf(ValidationError)
  })

  it('normalizes ids, then maps operators before structural validation', async () => {
    const data = document()
    data.pages[1].conditionGroups![0].conditions[0] = {
      id: 'c',
      questionId: 'q1',
      operator: 'in',
      answerId: 'q1-yes',
    }
    const result = await run({ ...data, _status: 'published' })
    expect(result.pages[1].conditionGroups[0].conditions[0].operator).toBe('equals')
  })
})

describe('equalIgnoringUndefined', () => {
  it.each([
    [{ a: 1, b: undefined }, { a: 1 }, true],
    [{ a: 1 }, { a: 1, b: undefined }, true],
    [{ a: [{ b: undefined, c: 2 }] }, { a: [{ c: 2 }] }, true],
    [{ a: 1 }, { a: 2 }, false],
    [{ a: 1 }, { a: 1, b: null }, false],
    [{ a: 1, b: 0 }, { a: 1 }, false],
    [[1, 2], [1, 2, undefined], false],
    [[1, 2], { 0: 1, 1: 2 }, false],
    [null, {}, false],
    [{ a: null }, { a: undefined }, false],
    [NaN, NaN, true],
  ])('compares %j with %j', (a, b, expected) => {
    expect(equalIgnoringUndefined(a, b)).toBe(expected)
  })
})

describe('unary conditions without an answerId', () => {
  const unaryDocument = () => ({
    title: 'Survey',
    pages: [
      {
        id: 'p1',
        blockType: 'page',
        questions: [
          question('q1'),
          question('q2', { blockType: 'text', placeholder: '', maxLength: 100 }),
        ],
      },
      {
        id: 'p2',
        blockType: 'page',
        questions: [question('q3')],
        conditionGroups: [
          {
            id: 'g',
            match: 'all',
            conditions: [
              { id: 'c1', questionId: 'q2', operator: 'is_answered' },
              { id: 'c2', questionId: 'q2', operator: 'is_empty', answerId: null },
            ],
          },
        ],
      },
    ],
  })

  it('maps the engine contradiction to the operator field of the second condition', async () => {
    const data = unaryDocument()
    await expect(run({ ...data, _status: 'published' })).rejects.toMatchObject({
      data: {
        errors: expect.arrayContaining([
          expect.objectContaining({
            path: 'pages.1.conditionGroups.0.conditions.1.operator',
            message: 'These conditions cannot all match.',
          }),
        ]),
      },
    })
  })

  it('maps unreachablePage for an is_empty condition on a required question', () => {
    const data = unaryDocument()
    data.pages[1].conditionGroups![0].conditions = [
      { id: 'c1', questionId: 'q2', operator: 'is_empty' },
    ]
    expect(
      issueErrors(data, [{ code: 'unreachablePage', message: '', pageId: 'p2' }]).map(
        (error) => error.path,
      ),
    ).toEqual(['pages.1.conditionGroups'])
  })

  it('accepts valid unary conditions on publish and saves drafts', async () => {
    const data = unaryDocument()
    data.pages[1].conditionGroups![0].conditions = [{ id: 'c1', questionId: 'q2', operator: 'is_answered' }]
    await expect(run({ ...data, _status: 'published' })).resolves.toBeDefined()
    await expect(run({ ...unaryDocument(), _status: 'draft' })).resolves.toBeDefined()
  })
})

describe('unchanged saves', () => {
  it('does not clone the stored document when the blocks are unchanged', async () => {
    const original = document()
    const spy = vi.spyOn(globalThis, 'structuredClone')
    try {
      await run(JSON.parse(JSON.stringify(original)), { drafts: true }, original)
      expect(spy.mock.calls.filter(([value]) => value === original)).toHaveLength(0)
    } finally {
      spy.mockRestore()
    }
  })

  it('still compares against the repaired stored document when the blocks differ raw', async () => {
    const original = document()
    delete (original.pages[0].questions[0].answer[0] as Record<string, unknown>).yesId
    const incoming = JSON.parse(JSON.stringify(original))
    incoming.pages[0].questions[0].answer[0].yesId = 'q1-yes'
    const spy = vi.spyOn(globalThis, 'structuredClone')
    try {
      await run(incoming, { drafts: true }, original)
      expect(spy.mock.calls.filter(([value]) => value === original)).toHaveLength(1)
    } finally {
      spy.mockRestore()
    }
  })
})
