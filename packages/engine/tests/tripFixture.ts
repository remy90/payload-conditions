import type { Condition, Page, Question, Questionnaire } from '../src/index.js'

const bool = (id: string, label: string): Question => ({
  id,
  name: id.replaceAll('-', '_'),
  label,
  required: true,
  answer: {
    type: 'yesNo',
    yes: { id: `${id}-yes`, label: 'Yes' },
    no: { id: `${id}-no`, label: 'No' },
  },
})
const choice = (
  id: string,
  label: string,
  options: [string, string][],
  hasMany = false,
): Question => ({
  id,
  name: id.replaceAll('-', '_'),
  label,
  required: true,
  answer: { type: 'choice', hasMany, options: options.map(([id, label]) => ({ id, label })) },
})
const text = (id: string, label: string): Question => ({
  id,
  name: id.replaceAll('-', '_'),
  label,
  required: false,
  answer: { type: 'text', placeholder: 'Type your answer…', maxLength: 500 },
})
const group = (
  id: string,
  conditions: [string, Condition['operator'], string][],
  match: 'all' | 'any' = 'all',
) => ({
  id,
  match,
  conditions: conditions.map(([questionId, operator, answerId], index) => ({
    id: `${id}-${index}`,
    questionId,
    operator,
    answerId,
  })),
})
const page = (
  id: string,
  title: string,
  questions: Question[],
  conditionGroups: Page['conditionGroups'] = [],
  skippable = false,
): Page => ({ id, title, questions, conditionGroups, match: 'all', skippable })

/** A copy of the demo questionnaire, so engine tests do not import from dev/. */
export const tripQuestionnaire: Questionnaire = {
  id: 'trip',
  title: 'Plan a trip',
  pages: [
    page('about', 'About you', [
      bool('children', 'Are you travelling with children?'),
      choice('travel', 'How are you travelling?', [
        ['car', 'Car'],
        ['train', 'Train'],
        ['plane', 'Plane'],
      ]),
    ]),
    page(
      'children-page',
      'Children',
      [
        choice(
          'ages',
          'Which age groups?',
          [
            ['under2', 'Under 2'],
            ['2to11', '2 to 11'],
            ['12to17', '12 to 17'],
          ],
          true,
        ),
      ],
      [group('children-group', [['children', 'equals', 'children-yes']])],
    ),
    page(
      'flight',
      'Flight',
      [bool('baggage', 'Do you need extra baggage?'), text('seat', 'Seat preference')],
      [group('flight-group', [['travel', 'equals', 'plane']])],
    ),
    page(
      'car-seats',
      'Car seats',
      [bool('seat-help', 'Would you like help arranging a car seat?')],
      [
        group('seats-children', [['children', 'equals', 'children-yes']]),
        group(
          'seats-route',
          [
            ['travel', 'equals', 'car'],
            ['ages', 'in', 'under2'],
          ],
          'any',
        ),
      ],
    ),
    page(
      'accessibility',
      'Accessibility',
      [bool('assistance', 'Do you need assistance at the station or airport?')],
      [group('access-group', [['travel', 'not_equals', 'car']])],
      true,
    ),
    page('anything', 'Anything else?', [
      text('notes', 'Is there anything else we should know about your travel plans?'),
    ]),
  ],
}
