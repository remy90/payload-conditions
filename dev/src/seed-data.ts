import type { Questionnaire, QuestionnairePage } from './payload-types'
import type { Operator } from '@remy90/payload-conditions-engine'

type StoredQuestion = NonNullable<QuestionnairePage['questions']>[number]
type StoredConditionGroup = NonNullable<QuestionnairePage['conditionGroups']>[number]

const name = (id: string) => id.replaceAll('-', '_')
const bool = (id: string, label: string): StoredQuestion => ({
  id,
  name: name(id),
  label,
  required: true,
  answer: [
    {
      id: `${id}-answer`,
      blockType: 'yesNo',
      yesId: `${id}-yes`,
      yesLabel: 'Yes',
      noId: `${id}-no`,
      noLabel: 'No',
    },
  ],
})
const choice = (
  id: string,
  label: string,
  options: [string, string][],
  hasMany = false,
): StoredQuestion => ({
  id,
  name: name(id),
  label,
  required: true,
  answer: [
    {
      id: `${id}-answer`,
      blockType: 'choice',
      hasMany,
      options: options.map(([id, label]) => ({ id, label })),
    },
  ],
})
const text = (
  id: string,
  label: string,
  multiline = false,
  placeholder = 'Type your answer…',
): StoredQuestion => ({
  id,
  name: name(id),
  label,
  required: false,
  answer: [
    {
      id: `${id}-answer`,
      blockType: 'text',
      placeholder,
      maxLength: 500,
      multiline,
    },
  ],
})
const group = (
  id: string,
  conditions: [string, Operator, string?][],
  match: 'all' | 'any' = 'all',
): StoredConditionGroup => ({
  id,
  match,
  conditions: conditions.map(([questionId, operator, answerId], index) => ({
    id: `${id}-${index}`,
    questionId,
    operator,
    ...(answerId ? { answerId } : {}),
  })),
})
const page = (
  id: string,
  blockName: string,
  questions: StoredQuestion[],
  conditionGroups: StoredConditionGroup[] = [],
  skippable = false,
): QuestionnairePage => ({
  id,
  blockName,
  blockType: 'page',
  questions,
  conditionGroups,
  match: 'all',
  skippable,
})

export const trip: Pick<Questionnaire, 'title' | 'pages'> = {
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
      text(
        'notes',
        'Is there anything else we should know about your travel plans, preferred activities, dietary needs or special requests for this trip?',
        true,
      ),
    ]),
  ],
}

export const locales = ['en', 'de', 'ja'] as const
export type Locale = (typeof locales)[number]

const feedbackText = {
  en: {
    title: 'Customer feedback',
    rating: 'How was your stay?',
    great: 'Great',
    fine: 'Fine',
    poor: 'Poor',
    ratingPage: 'Your stay',
    commentPage: 'Tell us more',
    comment: 'What could we do better?',
    placeholder: 'Write as much as you like…',
    followUpPage: 'Follow up',
    contact: 'May we contact you about your comment?',
    yes: 'Yes',
    no: 'No',
  },
  de: {
    title: 'Kundenfeedback',
    rating: 'Wie war Ihr Aufenthalt?',
    great: 'Großartig',
    fine: 'In Ordnung',
    poor: 'Schlecht',
    ratingPage: 'Ihr Aufenthalt',
    commentPage: 'Erzählen Sie uns mehr',
    comment: 'Was können wir besser machen?',
    placeholder: 'Schreiben Sie so viel Sie möchten…',
    followUpPage: 'Rückfrage',
    contact: 'Dürfen wir Sie zu Ihrem Kommentar kontaktieren?',
    yes: 'Ja',
    no: 'Nein',
  },
  ja: {
    title: 'お客様アンケート',
    rating: 'ご滞在はいかがでしたか？',
    great: '素晴らしい',
    fine: '普通',
    poor: '不満',
    ratingPage: 'ご滞在について',
    commentPage: '詳しく教えてください',
    comment: '改善できる点はありますか？',
    placeholder: '自由にご記入ください…',
    followUpPage: '追加のご連絡',
    contact: 'ご意見についてご連絡してもよろしいですか？',
    yes: 'はい',
    no: 'いいえ',
  },
} satisfies Record<Locale, Record<string, string>>

// Ids, names and conditions are the same in every locale. Only display strings change.
export function feedback(locale: Locale): Pick<Questionnaire, 'title' | 'pages'> {
  const t = feedbackText[locale]
  const contact = bool('contact', t.contact)
  const contactAnswer = contact.answer[0]
  if (contactAnswer.blockType === 'yesNo') {
    contactAnswer.yesLabel = t.yes
    contactAnswer.noLabel = t.no
  }
  return {
    title: t.title,
    pages: [
      page('rating-page', t.ratingPage, [
        choice('rating', t.rating, [
          ['great', t.great],
          ['fine', t.fine],
          ['poor', t.poor],
        ]),
      ]),
      page('comment-page', t.commentPage, [text('comment', t.comment, true, t.placeholder)]),
      page(
        'follow-up-page',
        t.followUpPage,
        [contact],
        [group('follow-up-group', [['comment', 'is_answered']])],
      ),
    ],
  }
}
