import { describe, expect, it } from 'vitest'
import {
  answersFromRecord,
  answersToRecord,
  type Page,
  type Question,
  type Questionnaire,
} from '../src/index.js'

const question = (id: string, name: string, answer: Question['answer']): Question => ({
  id,
  name,
  label: id,
  required: false,
  answer,
})
const page = (id: string, questions: Question[], questionId?: string): Page => ({
  id,
  skippable: false,
  questions,
  match: 'all',
  conditionGroups: questionId
    ? [{ match: 'all', conditions: [{ questionId, operator: 'equals', answerId: 'q-yes' }] }]
    : [],
})
const trip: Questionnaire = {
  id: 'trip',
  title: 'Trip',
  pages: [
    page('one', [
      question('q-id', 'has_kids', {
        type: 'yesNo',
        yes: { id: 'q-yes', label: 'Yes please' },
        no: { id: 'q-no', label: 'No thanks' },
      }),
      question('t-id', 'transport', {
        type: 'choice',
        hasMany: false,
        options: [
          { id: 'car', label: 'Car' },
          { id: 'train', label: 'Train' },
        ],
      }),
      question('a-id', 'ages', {
        type: 'choice',
        hasMany: true,
        options: [
          { id: 'u2', label: 'Under 2' },
          { id: 'u12', label: '2 to 11' },
        ],
      }),
    ]),
    page('two', [question('n-id', 'notes', { type: 'text', maxLength: 100 })], 'q-id'),
  ],
}
const answers = (...entries: [string, string[]][]) => new Map(entries)

describe('answersToRecord', () => {
  it('keys answers by question name with strings for single values and arrays for hasMany', () => {
    const record = answersToRecord(
      trip,
      answers(
        ['q-id', ['q-yes']],
        ['t-id', ['car']],
        ['a-id', ['u2', 'u12']],
        ['n-id', ['Window seat']],
      ),
    )
    expect(record).toEqual({
      has_kids: 'q-yes',
      transport: 'car',
      ages: ['u2', 'u12'],
      notes: 'Window seat',
    })
  })

  it('writes option labels with format labels and leaves text as typed', () => {
    const record = answersToRecord(
      trip,
      answers(['q-id', ['q-yes']], ['a-id', ['u2', 'u12']], ['n-id', ['hi']]),
      { format: 'labels' },
    )
    expect(record).toEqual({
      has_kids: 'Yes please',
      ages: ['Under 2', '2 to 11'],
      notes: 'hi',
    })
  })

  it('keeps an unknown option id as written when writing labels', () => {
    expect(answersToRecord(trip, answers(['t-id', ['gone']]), { format: 'labels' })).toEqual({
      transport: 'gone',
    })
  })

  it('omits empty, blank and unknown entries', () => {
    expect(
      answersToRecord(
        trip,
        answers(['q-id', []], ['t-id', ['']], ['a-id', ['  ']], ['missing', ['x']]),
      ),
    ).toEqual({})
  })

  it('omits answers to questions that are not visible', () => {
    const record = answersToRecord(trip, answers(['q-id', ['q-no']], ['n-id', ['stale']]))
    expect(record).toEqual({ has_kids: 'q-no' })
  })

  it('does not change the answers it reads', () => {
    const input = answers(['a-id', ['u2']])
    answersToRecord(trip, input)
    expect([...input]).toEqual([['a-id', ['u2']]])
  })

  it('serializes a single choice that holds several values as an array of its values', () => {
    expect(answersToRecord(trip, answers(['t-id', ['car', 'train']]))).toEqual({
      transport: ['car', 'train'],
    })
  })
})

describe('answersFromRecord', () => {
  it('maps names back to ids and normalizes strings to arrays', () => {
    const result = answersFromRecord(trip, {
      has_kids: 'q-yes',
      transport: 'car',
      ages: ['u2', 'u12'],
      notes: 'hi',
    })
    expect([...result]).toEqual([
      ['q-id', ['q-yes']],
      ['t-id', ['car']],
      ['a-id', ['u2', 'u12']],
      ['n-id', ['hi']],
    ])
  })

  it('ignores unknown names and empty values', () => {
    const result = answersFromRecord(trip, {
      nope: 'x',
      transport: '',
      ages: [],
      has_kids: 'q-no',
    })
    expect([...result]).toEqual([['q-id', ['q-no']]])
  })

  it('uses the first question when a name repeats', () => {
    const q: Questionnaire = {
      ...trip,
      pages: [
        ...trip.pages,
        page('three', [question('dup', 'transport', { type: 'text', maxLength: 5 })]),
      ],
    }
    expect([...answersFromRecord(q, { transport: 'car' })]).toEqual([['t-id', ['car']]])
  })

  it('ignores names that only exist on the prototype', () => {
    expect([...answersFromRecord(trip, JSON.parse('{"__proto__": "x", "constructor": "y"}'))]).toEqual(
      [],
    )
  })

  it('round-trips visible answers through the record', () => {
    const original = answers(
      ['q-id', ['q-yes']],
      ['t-id', ['train']],
      ['a-id', ['u12']],
      ['n-id', ['Aisle']],
    )
    const restored = answersFromRecord(trip, answersToRecord(trip, original))
    expect(Object.fromEntries(restored)).toEqual(Object.fromEntries(original))
  })

  it('drops hidden answers on the round trip', () => {
    const restored = answersFromRecord(
      trip,
      answersToRecord(trip, answers(['q-id', ['q-no']], ['n-id', ['stale']])),
    )
    expect([...restored]).toEqual([['q-id', ['q-no']]])
  })
})
