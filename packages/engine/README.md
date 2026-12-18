# Payload conditions engine

Conditional questionnaires without a framework. The engine decides which pages a respondent sees, validates answers, explains why a page shows or hides, and serializes answers by question name. Version 0.4.0 ships ESM. The root and `/payload` entries have no runtime dependencies and never import React. React is an optional peer, needed only for `/react`.

- Evaluate page conditions with `equals`, `not_equals`, `in`, `not_in`, `is_answered` and `is_empty`.
- Check a definition before publishing: contradictions, unreachable pages, bad references.
- `useQuestionnaire`, a headless React hook, from `@remy90/payload-conditions-engine/react`.
- `explainPages` and `answerLabels` for a live logic panel, with `defaultOperatorLabels` as the default label map.
- `answersToRecord` and `answersFromRecord` for JSON keyed by question name.

## Install

```sh
pnpm add @remy90/payload-conditions-engine@^0.4.0
```

Use the matching `@remy90/payload-conditions-plugin@^0.4.0` to author questionnaires in Payload:

```ts
import { questionnairePlugin } from '@remy90/payload-conditions-plugin'

// In your Payload config:
plugins: [questionnairePlugin()]
```

## Load a stored questionnaire

```ts
import { fromPayloadQuestionnaire } from '@remy90/payload-conditions-engine/payload'
import { applyAnswer, resolveVisibility, validateAnswers } from '@remy90/payload-conditions-engine'

// doc is a questionnaire document loaded through Payload's Local API.
const questionnaire = fromPayloadQuestionnaire(doc)
const initial = resolveVisibility(questionnaire, new Map())
const next = applyAnswer(questionnaire, initial.answers, 'travel', ['plane'])
const issues = validateAnswers(questionnaire, next.answers)
```

The plugin stores documents in `questionnaires`. `pages` contains `page` blocks with `id`, `blockName`, `skippable`, `questions`, `match` and `conditionGroups`. Each question has `{ id, name, label, required, answer }`. `required` defaults to true. The `answer` blocks field contains exactly one supported block:

| `blockType` | Stored fields |
| --- | --- |
| `yesNo` | `id`, `yesId`, `yesLabel`, `noId`, `noLabel` |
| `choice` | `id`, `hasMany` (default false), `options: [{ id, label }]` |
| `text` | `id`, `placeholder`, `maxLength` (default 2000), `multiline` (default false) |

A condition group stores `{ id, match, conditions }`. Conditions store `{ id, questionId, operator, answerId }`. `answerId` is absent for `is_answered` and `is_empty`. References use row ids and Yes / No option ids. A question's `name` is a stable key for consumers; conditions reference its `id`.

The adapter returns `{ id, title, pages }`. Domain pages use `title` for `blockName`. Domain answers use `{ type: 'yesNo', yes, no }`, `{ type: 'choice', hasMany, options }` or `{ type: 'text', placeholder?, maxLength, multiline? }`; each option is `{ id, label }`.

Stored fields accept null and missing values. Numeric ids become strings. The adapter skips unknown blocks and rows without ids. Questions use their first supported answer block; Yes / No needs both option ids. Id-bearing incomplete conditions remain as failing conditions. Empty condition groups are omitted. Missing match modes default to `all`, `required` to true, and `skippable` and `hasMany` to false. A missing questionnaire id becomes an empty string.

## Conditions

`operators` is `['equals', 'not_equals', 'in', 'not_in', 'is_answered', 'is_empty']`; `matchModes` is `['all', 'any']`.

| Operator | Editor label | Sources | `answerId` |
| --- | --- | --- | --- |
| `equals` | is | Yes / No, single choice | required |
| `not_equals` | is not | Yes / No, single choice | required |
| `in` | includes | Multiple choice with `hasMany: true` | required |
| `not_in` | excludes | Multiple choice with `hasMany: true` | required |
| `is_answered` | is answered | Yes / No, choice, Free text | none |
| `is_empty` | is empty | Yes / No, choice, Free text | none |

`operatorsFor(answer)` returns the supported operators. Free text supports only `is_answered` and `is_empty`, so you can branch on an optional note. Conditions require a question on an earlier page. Missing answers fail every binary operator, including negative ones. `is_empty` matches a missing answer. `equals` and `not_equals` require exactly one value. A negative operator can match a stale option id, so check definitions before accepting externally authored data.

`checkQuestionnaire` reports `is_answered` and `is_empty` on the same question inside one `all` group as a `contradiction`. It also treats `is_empty` as conflicting with any condition that needs a value, and flags `is_empty` on a required question that is always shown as unreachable.

A group's `match` combines conditions. A page's `match` combines groups. Empty groups are ignored during evaluation, and a page with no remaining groups is visible. An unknown page id evaluates false.

## API

All functions preserve their inputs. `Answers` is `ReadonlyMap<string, readonly string[]>`; text uses one string value. Keep questionnaire definitions immutable. The engine caches its index by questionnaire identity.

- `checkQuestionnaire(questionnaire): QuestionnaireIssue[]` checks a definition before publishing.
- `evaluatePage(questionnaire, pageId, answers): boolean` evaluates a page directly against the supplied answers.
- `resolveVisibility(questionnaire, answers)` returns `{ visiblePageIds, answers }`. It walks pages in order and clears hidden answers before evaluating later dependencies. It preserves the answer map reference when nothing is cleared.
- `applyAnswer(questionnaire, answers, questionId, values)` copies values, updates the answer and resolves visibility. Empty values delete an answer. Unknown question ids are ignored.
- `nextPageId(questionnaire, visiblePageIds, currentPageId?)` returns the next visible id. Omit the current id to start at the first visible page.
- `previousPageId(questionnaire, visiblePageIds, currentPageId?)` returns the preceding visible id. Navigation returns `undefined` at an edge; a hidden current page uses its position in the definition.
- `validatePageAnswers(questionnaire, pageId, answers): AnswerIssue[]` validates a page, including a hidden page if requested. An unknown page returns no issues.
- `validateAnswers(questionnaire, answers): AnswerIssue[]` validates every visible page and reports submitted answers for unknown or hidden questions. Drop empty-array entries before calling it. Issues for visible questions include `pageId`.

`AnswerIssue.issue` is `required`, `unknownOption`, `tooManySelections`, `tooLong`, `unknownQuestion` or `hiddenQuestion`. Required answers need trimmed, nonempty content. `required: false` and `skippable: true` suppress the required check. Choice ids must exist and single-choice answers accept at most one value. Text values longer than `maxLength` report `tooLong`; callers retain control over trimming stored responses. A question can produce several issues.

### Explain a page

`explainPages(questionnaire, options?)` returns a function from answers to one `PageExplanation` per page. Each has `id`, `match`, `pass` and `groups`. Groups hold `{ match, pass, conditions }`, and each condition is `{ text, pass }`. The results come from the same matching code as `evaluatePage`, so they cannot drift. Pass `{ operatorLabels }` to translate the operator words. The default labels are exported as `defaultOperatorLabels`.

```ts
import { explainPages, answerLabels } from '@remy90/payload-conditions-engine'

const explain = explainPages(questionnaire, { operatorLabels: { equals: 'ist' } })
const pages = explain(answers)
// pages[1].groups[0].conditions[0] is { text: 'How are you travelling? ist Plane', pass: true }
const summary = answerLabels(questionnaire, answers)
// [{ id, question: 'How are you travelling?', value: 'Plane' }]
```

`answerLabels(questionnaire, answers)` lists each answered question with the option labels the respondent picked.

### Serialize answers by name

Consumers usually store JSON keyed by `question.name`.

```ts
import { answersToRecord, answersFromRecord } from '@remy90/payload-conditions-engine'

const record = answersToRecord(questionnaire, answers)
// { children: 'children-yes', travel: 'plane', ages: ['under2'] }
const readable = answersToRecord(questionnaire, answers, { format: 'labels' })
// { children: 'Yes', travel: 'Plane', ages: ['Under 2'] }
const restored = answersFromRecord(questionnaire, record)
```

`answersToRecord` writes only answered questions on visible pages. Single answers are strings. Choice answers with `hasMany: true` are arrays. Empty and unknown entries are left out. `answersFromRecord` maps names back to question ids, accepts a string or an array for each name and ignores unknown names.

## React

`@remy90/payload-conditions-engine/react` exports `useQuestionnaire(questionnaire)`. Install `react` 18 or later. The hook is client-only.

```tsx
'use client'
import { useMemo } from 'react'
import { fromPayloadQuestionnaire } from '@remy90/payload-conditions-engine/payload'
import { useQuestionnaire } from '@remy90/payload-conditions-engine/react'

function Respondent({ doc }) {
  const questionnaire = useMemo(() => fromPayloadQuestionnaire(doc), [doc])
  const q = useQuestionnaire(questionnaire)
  // q.currentPage, q.visiblePages, q.answers, q.pageIssues,
  // q.canContinue, q.canGoBack, q.finished,
  // q.setAnswer(questionId, values), q.next(), q.back(), q.restart()
}
```

`next()` stays on the page while it has validation issues. `setAnswer` clears answers on pages that become hidden. When you pass a different questionnaire object, for example from Live Preview, the hook keeps answers whose question and answer type still exist and drops stale option ids. Memoize the questionnaire so the hook does not see a new object every render.

## Exports

The root exports the types `Questionnaire`, `Page`, `Question`, `Answer`, `Option`, `Condition`, `ConditionGroup`, `Operator`, `Match`, `Answers`, `AnswerIssue`, `QuestionnaireIssue` and `QuestionnaireIssueCode`, `UnaryOperator`, plus `questionnaireIssueCodes`, `operators`, `unaryOperators`, `isUnaryOperator`, `matchModes`, `operatorsFor` and `labelKey`. The explain and record helpers export `PageExplanation`, `GroupExplanation`, `ConditionExplanation`, `AnswerLabel`, `ExplainOptions`, `OperatorLabels` and `AnswerRecord`.

The `/payload` entry exports `fromPayloadQuestionnaire`, `firstUsableAnswerIndex` and `StoredQuestionnaire`, `StoredPage`, `StoredQuestion`, `StoredAnswer`, `StoredYesNo`, `StoredChoice`, `StoredText`, `StoredOption`, `StoredConditionGroup`, `StoredCondition`, `StoredUnknownBlock` and `StoredId`.

## Definition validation

`QuestionnaireIssue` contains `code` and `message`, with row ids such as `pageId`, `questionId`, `optionId`, `groupId` and `conditionId` where available. The codes are:

| Codes | Meaning |
| --- | --- |
| `noPages`, `emptyPage`, `emptyGroup` | Missing required rows |
| `duplicateId`, `duplicateName`, `invalidName` | Invalid identity or question name |
| `blankText`, `duplicateOptionLabel` | Blank labels or repeated option labels |
| `unknownQuestion`, `samePageQuestion`, `laterQuestion`, `unsupportedSource` | Invalid condition source |
| `unknownAnswer`, `operatorMismatch` | Invalid answer reference or operator |
| `contradiction`, `unreachablePage` | Conditions cannot match, or a page cannot become visible |

The `unreachablePage` check searches for answers that make each page visible. A condition matches only while its source page is visible, so a page inherits the conditions of every page it reads from. The search combines constraints across groups and knows when the conditions rule out every option of a question. `contradiction` still marks opposing conditions inside one `all` group. A condition with a reference error is reported on its own and leaves reachability open. The search stops after a fixed number of steps, and a page that runs out is left unflagged; in testing this took ten `any` groups of nine conditions each, all competing for the same questions.

Names match `^[a-z][a-z0-9_]*$` and must be unique across the questionnaire. Option labels must be unique within a question, compared after Unicode NFC normalization, trimming and locale lowercasing. Yes and No labels must differ. The plugin also enforces field limits: title 200, question label 500, option labels 200, placeholder 200, name 64 and page title 120 characters. Free text `maxLength` must be an integer from 1 to 10000. Collections require pages and questions; groups require conditions, and choices require at least two options. See the plugin README for Payload's draft and publish gates.

## Upgrading to 0.4

There is no data migration. The new operators, `multiline` and the helpers are additive. `Operator` now includes `is_answered` and `is_empty`, so exhaustive `switch` statements over operators need two more cases. `Condition.answerId` is optional in the domain type. `TextAnswer` gains `multiline?: boolean`. The new `react` peer is optional.

## Upgrading to 0.3

Use collection `questionnaires`, block `page`, array `questions` and answer blocks `yesNo`, `choice`, `text`. Operators are `equals`, `not_equals`, `in`, `not_in`. Replace old `question`/`optional` fields with `label`/`required`, add question names, and replace `allowMultipleSelection` with `hasMany`. There is no data migration. The briefly published 1.0.0 engine release is deprecated; use 0.3.0.
