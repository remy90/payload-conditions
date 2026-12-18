import type { Questionnaire, QuestionnairePage } from './payload-types'
import type { Operator } from '@remy90/payload-conditions-engine'

type StoredQuestion = NonNullable<QuestionnairePage['questions']>[number]
type StoredConditionGroup = NonNullable<QuestionnairePage['conditionGroups']>[number]

const name = (id: string) => id.replaceAll('-', '_')
const bool = (id: string, label: string, yes = 'Yes', no = 'No'): StoredQuestion => ({
  id,
  name: name(id),
  label,
  required: true,
  answer: [
    {
      id: `${id}-answer`,
      blockType: 'yesNo',
      yesId: `${id}-yes`,
      yesLabel: yes,
      noId: `${id}-no`,
      noLabel: no,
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

const tripLocales = ['en', 'de', 'ja'] as const
type TripLocale = (typeof tripLocales)[number]

const tripText = {
  en: {
    title: 'Plan a trip',
    yes: 'Yes',
    no: 'No',
    typeAnswer: 'Type your answer…',
    about: 'About you',
    children: 'Are you travelling with children?',
    travel: 'How are you travelling?',
    car: 'Car',
    train: 'Train',
    plane: 'Plane',
    childrenPage: 'Children',
    ages: 'Which age groups?',
    under2: 'Under 2',
    from2: '2 to 11',
    from12: '12 to 17',
    flight: 'Flight',
    baggage: 'Do you need extra baggage?',
    seat: 'Seat preference',
    carSeats: 'Car seats',
    seatHelp: 'Would you like help arranging a car seat?',
    accessibility: 'Accessibility',
    assistance: 'Do you need assistance at the station or airport?',
    anything: 'Anything else?',
    notes:
      'Is there anything else we should know about your travel plans, preferred activities, dietary needs or special requests for this trip?',
  },
  de: {
    title: 'Reise planen',
    yes: 'Ja',
    no: 'Nein',
    typeAnswer: 'Antwort eingeben…',
    about: 'Über Sie',
    children: 'Reisen Sie mit Kindern?',
    travel: 'Wie reisen Sie?',
    car: 'Auto',
    train: 'Zug',
    plane: 'Flugzeug',
    childrenPage: 'Kinder',
    ages: 'Welche Altersgruppen?',
    under2: 'Unter 2',
    from2: '2 bis 11',
    from12: '12 bis 17',
    flight: 'Flug',
    baggage: 'Benötigen Sie zusätzliches Gepäck?',
    seat: 'Sitzplatzwunsch',
    carSeats: 'Kindersitze',
    seatHelp: 'Möchten Sie Hilfe bei der Organisation eines Kindersitzes?',
    accessibility: 'Barrierefreiheit',
    assistance: 'Benötigen Sie Unterstützung am Bahnhof oder Flughafen?',
    anything: 'Noch etwas?',
    notes:
      'Gibt es noch etwas, das wir über Ihre Reisepläne, gewünschte Aktivitäten, Ernährungsbedürfnisse oder besondere Wünsche für diese Reise wissen sollten?',
  },
  ja: {
    title: '旅行の計画',
    yes: 'はい',
    no: 'いいえ',
    typeAnswer: 'ご回答を入力してください…',
    about: 'お客様について',
    children: 'お子様連れですか？',
    travel: '移動手段は何ですか？',
    car: '車',
    train: '電車',
    plane: '飛行機',
    childrenPage: 'お子様',
    ages: '年齢層を選んでください',
    under2: '2歳未満',
    from2: '2〜11歳',
    from12: '12〜17歳',
    flight: 'フライト',
    baggage: '追加の手荷物は必要ですか？',
    seat: 'ご希望の座席',
    carSeats: 'チャイルドシート',
    seatHelp: 'チャイルドシートの手配をお手伝いしましょうか？',
    accessibility: 'バリアフリー',
    assistance: '駅や空港でのサポートは必要ですか？',
    anything: 'その他',
    notes:
      'ご旅行の計画、希望するアクティビティ、食事のご要望、その他特別なご要望があればご記入ください。',
  },
} satisfies Record<TripLocale, Record<string, string>>

export function trip(locale: TripLocale = 'en'): Pick<Questionnaire, 'title' | 'pages'> {
  const t = tripText[locale]
  return {
  title: t.title,
  pages: [
    page('about', t.about, [
      bool('children', t.children, t.yes, t.no),
      choice('travel', t.travel, [
        ['car', t.car],
        ['train', t.train],
        ['plane', t.plane],
      ]),
    ]),
    page(
      'children-page',
      t.childrenPage,
      [
        choice(
          'ages',
          t.ages,
          [
            ['under2', t.under2],
            ['2to11', t.from2],
            ['12to17', t.from12],
          ],
          true,
        ),
      ],
      [group('children-group', [['children', 'equals', 'children-yes']])],
    ),
    page(
      'flight',
      t.flight,
      [bool('baggage', t.baggage, t.yes, t.no), text('seat', t.seat, false, t.typeAnswer)],
      [group('flight-group', [['travel', 'equals', 'plane']])],
    ),
    page(
      'car-seats',
      t.carSeats,
      [bool('seat-help', t.seatHelp, t.yes, t.no)],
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
      t.accessibility,
      [bool('assistance', t.assistance, t.yes, t.no)],
      [group('access-group', [['travel', 'not_equals', 'car']])],
      true,
    ),
    page('anything', t.anything, [
      text(
        'notes',
        t.notes,
        true,
        t.typeAnswer,
      ),
    ]),
  ],
}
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
