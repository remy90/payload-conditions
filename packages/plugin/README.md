# Payload questionnaire plugin

Conditional questionnaires for Payload CMS. Editors build pages that show or hide based on earlier answers, and publishing blocks logic that cannot work. Version 0.4.0 uses the matching conditions engine.

- Yes / No, multiple choice and Free text answers, with `is`, `is not`, `includes`, `excludes`, `is answered` and `is empty` conditions.
- Inline publish errors for contradictions and pages that can never show. Draft saves always succeed.
- Opt-in localization with shared ids, so one condition graph serves every locale.
- Admin UI in English, German, Spanish, French, Dutch, Portuguese and Japanese.
- `collectionOverrides` to adjust the collection without rebuilding it.
- A Live Preview friendly frontend hook in the engine package.

## Install

```sh
pnpm add @remy90/payload-conditions-plugin@^0.4.0 @remy90/payload-conditions-engine@^0.4.0
```

Use Payload and `@payloadcms/ui` `^3.94.0` with React 19 and matching `react-dom`. Payload 3.94 supports React `~19.0.9 || ~19.1.10 || ~19.2.9 || ^19.3.1`. Next 15.4 requires `>=15.4.11 <15.5.0`; Next 16 requires `>=16.4.5 <17.0.0`. Supported Node versions are `^22.23.5 || ^24.22.3 || >=26.13.1`.

### Why `^3.94.0`

The plugin is built with `definePlugin`, which first shipped in `payload@3.83.0`. It is missing in 3.81 and 3.82, so 3.83 is a hard lower bound. Releases 3.83 to 3.93 are untested. The test suite, including the SQLite localization and draft and publish tests, runs only against 3.94.0, so the peer range stays at `^3.94.0` instead of promising versions nobody checked. If you run an older 3.83+ release and it works, tell us in an issue.

## Configure

```ts
import { questionnairePlugin } from '@remy90/payload-conditions-plugin'

// Add to your existing Payload config:
plugins: [questionnairePlugin()]
```

The plugin registers the `questionnaires` collection with drafts enabled. It uses Payload's `definePlugin` with slug `questionnaire`.

| Option | Type | Purpose |
| --- | --- | --- |
| `enabled` | `boolean` | Pass `false` to leave the config unchanged. |
| `preview` | `CollectionAdminOptions['preview']` | Admin preview URL. |
| `livePreview` | `CollectionAdminOptions['livePreview']` | Live Preview URL and breakpoints. |
| `localized` | `boolean` | Localize display text. Default `false`. |
| `collectionOverrides` | `(collection) => collection` | Adjust the finished collection. |

Generate the admin import map and document types after configuration:

```sh
pnpm payload generate:importmap
pnpm payload generate:types
```

Keep `admin.importMap.baseDir` and your import-map location configured for your app. Restart after generating the map.

### Preview

```ts
questionnairePlugin({
  preview: (doc) => `/q/${doc.id}?preview=1`,
  livePreview: {
    url: ({ data }) => `/q/${data.id}?preview=1`,
    breakpoints: [
      { name: 'mobile', label: 'Mobile', width: 375, height: 667 },
      { name: 'desktop', label: 'Desktop', width: 1440, height: 900 },
    ],
  },
})
```

`preview` and `livePreview` use Payload's `CollectionAdminOptions` types. Your frontend authenticates draft access and subscribes through `@payloadcms/live-preview-react` for unsaved edits.

## Authoring and stored schema

`questionnaires` stores `title` and a `pages` blocks field. Each `page` block stores `{ id, blockName, skippable, questions, match, conditionGroups }`. Page titles are edited in their draggable headers. The label respects the block's `admin.disableBlockName` setting.

Questions store `{ id, name, label, required, answer }`. `required` defaults to true. Blank names fill from the question label in snake_case, with `_2`, `_3` suffixes to avoid collisions. Names are unique within the questionnaire and match `^[a-z][a-z0-9_]*$`. Conditions reference question row ids, so changing a name keeps those references intact.

`answer` contains exactly one answer block:

| Block | Fields |
| --- | --- |
| `yesNo` | `yesId`, `yesLabel`, `noId`, `noLabel` |
| `choice` | `hasMany` (default false), `options: [{ id, label }]` |
| `text` | `placeholder`, `maxLength` (default 2000), `multiline` (default false) |

Answer blocks also have row ids. Generated interfaces are `QuestionnairePage`, `YesNoAnswer`, `ChoiceAnswer` and `TextAnswer`.

A page's `match` combines `conditionGroups`. Each group has `{ id, match, conditions }`; each condition has `{ id, questionId, operator, answerId }`. `answerId` is empty for `is_answered` and `is_empty`. Both match modes default to `all`; `any` accepts one matching child. **Show this page when** controls the page mode. **This group matches when** controls its group.

Questions on earlier pages can be sources. `is answered` and `is empty` work on Yes / No, choice and Free text, and need no answer. Choosing one hides the answer select and clears its value. `is empty` is true when the respondent left the question blank, so a Free text question can show or hide a later page. For `is` and `is not`, only Yes / No and choice sources work. Single-select sources offer `equals` (is) and `not_equals` (is not). Sources with `hasMany: true` offer `in` (includes) and `not_in` (excludes). Changing a condition's question clears its answer. Changing selection mode maps equivalent operators: `equals` ↔ `in` and `not_equals` ↔ `not_in`.

Yes / No ids initialize in the editor. The collection hook repairs missing or duplicate option ids and updates matching references. Existing ownership follows the stored question id when copies are reordered. Restoring a version uses that version's data and order.

## Validation

Required text is trimmed. Inline validators check fields when publishing. The limits in characters are:

| Field | Maximum |
| --- | --- |
| Questionnaire title | 200 |
| Question label | 500 |
| Option, Yes and No labels | 200 |
| Placeholder | 200 |
| Question name | 64 |
| Page title | 120 |

Choice option labels must be unique within a question, and Yes and No labels must differ. Option labels are compared after Unicode NFC normalization, trimming and locale lowercasing, so `é` written two ways counts as a duplicate. Free text `maxLength` is an integer from 1 to 10000. The `multiline` checkbox on Free text only changes the input a frontend renders. It has no effect on validation. Pages and questions need at least one row; condition groups need at least one condition, and choices need at least two options.

`questionnaireBeforeChange()` fills names and normalizes ids and operators before running the engine's `checkQuestionnaire` on publish. It throws Payload `ValidationError` with field paths, so structural errors appear beside their fields. Draft saves skip validation. A collection without drafts validates every save; `versions.drafts.validate: true` also validates drafts. An update to a published questionnaire with unchanged pages and status skips the structural check, so title-only updates succeed.

Structural issue codes are `noPages`, `emptyPage`, `emptyGroup`, `duplicateId`, `duplicateName`, `invalidName`, `blankText`, `duplicateOptionLabel`, `unknownQuestion`, `samePageQuestion`, `laterQuestion`, `unsupportedSource`, `unknownAnswer`, `operatorMismatch`, `contradiction` and `unreachablePage`. Field validators handle missing rows, text and names. Structural errors cover references, incompatible operators and impossible page logic. The `unreachablePage` check follows dependencies between pages: a page inherits the conditions of the pages its source questions sit on, so `foo is not Bar` followed further down by `foo is Bar` blocks publishing. See the engine README for its limits.

`versions.drafts.localizeStatus` is unsupported. The publish gate skips collections using it, and per-locale publish status is not tested. Publish status stays shared across locales.

## Localization

Turn on Payload localization, then pass `localized: true`:

```ts
export default buildConfig({
  localization: { locales: ['en', 'de', 'ja'], defaultLocale: 'en' },
  plugins: [questionnairePlugin({ localized: true })],
})
```

Conditions reference row and option ids, so only display text needs to differ. The plugin localizes strings and shares everything else.

| Localized | Shared across locales |
| --- | --- |
| `title`, page title (`blockName`), `question.label`, `yesLabel`, `noLabel`, `options[].label`, `text.placeholder` | `pages`, `questions`, `options`, `conditionGroups`, `conditions`, `name`, `required`, `skippable`, `hasMany`, `maxLength`, `multiline`, `yesId`, `noId`, `match`, `questionId`, `operator`, `answerId` |

Editors switch the admin locale and translate labels. The page, question, option and condition ids stay the same in every locale. Read a document with `locale` to get its text. Because ids are shared, an answer recorded in one locale means the same thing in the others.

Question names derive from the label only for Latin text. A label in another script, such as Japanese or Arabic, gets `question`, `question_2` and so on. Edit the name if you want something readable.

Limits:

- `versions.drafts.localizeStatus` is unsupported. Draft and publish status is shared across locales. Publishing validates the document as a whole.
- Missing translations fall back through Payload's `fallbackLocale`, as for any localized field.
- `localized` changes the database schema. Plan a migration if you turn it on for an existing database.

`createQuestionnairePage({ localized })` and `createQuestionnairesCollection({ localized })` build the same pieces for host-composed collections. `QuestionnairePage` and `Questionnaires` stay exported and non-localized.

## Collection overrides

`collectionOverrides` runs last, after `preview`, `livePreview` and `localized`. Change the slug, access, admin group, fields or hooks without rebuilding the collection:

```ts
questionnairePlugin({
  collectionOverrides: (collection) => ({
    ...collection,
    slug: 'surveys',
    access: { read: () => true },
    admin: { ...collection.admin, group: 'Content' },
    fields: [...collection.fields, { name: 'slug', type: 'text', unique: true }],
  }),
})
```

If you change the slug, update your `preview` URLs and regenerate types and the import map. Keep the existing `beforeChange` hook in `collection.hooks` when you add your own.

## Compose your own collection

```ts
import type { CollectionConfig } from 'payload'
import { QuestionnairePage, questionnaireBeforeChange } from '@remy90/payload-conditions-plugin'

export const Surveys: CollectionConfig = {
  slug: 'surveys',
  versions: { drafts: true },
  hooks: { beforeChange: [questionnaireBeforeChange('surveyPages')] },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'surveyPages', type: 'blocks', blocks: [QuestionnairePage], required: true, minRows: 1 },
  ],
}
```

Pass the top-level blocks field name to `questionnaireBeforeChange(blocksField = 'pages')`. The hook handles empty names as well as ids and validation. `Questionnaires` already includes it for `pages`. Generate the import map for host-composed collections too.

### Admin translations

The admin UI ships in `en`, `de`, `es`, `fr`, `nl`, `pt` and `ja`. The plugin merges the bundled strings under `plugin-questionnaire` for each language in `config.i18n.supportedLanguages`. Other languages fall back to English. A host-composed collection gets English through the built-in fallback even when `questionnairePlugin()` is absent. Your own `config.i18n.translations` merge on top, so override individual strings in Payload's config:

```ts
i18n: {
  translations: {
    en: {
      'plugin-questionnaire': {
        questions: 'Prompts',
        requiredText: 'Enter a value for this prompt.',
      },
    },
  },
}
```

Supply overrides under each language key you use. Plural strings such as `questionCount` follow each language's rules, so Japanese needs only `questionCount_other`.

## Frontend and API

```ts
import { fromPayloadQuestionnaire } from '@remy90/payload-conditions-engine/payload'
import { resolveVisibility, validateAnswers } from '@remy90/payload-conditions-engine'

// doc is a questionnaire document loaded through Payload's Local API.
const questionnaire = fromPayloadQuestionnaire(doc)
const { visiblePageIds, answers } = resolveVisibility(questionnaire, new Map())
const issues = validateAnswers(questionnaire, answers)
```

In React, use the hook from the engine's `/react` subpath. It manages answers, visible pages, navigation, validation and Live Preview swaps:

```tsx
'use client'
import { useMemo } from 'react'
import { useQuestionnaire } from '@remy90/payload-conditions-engine/react'

const questionnaire = useMemo(() => fromPayloadQuestionnaire(doc), [doc])
const { currentPage, setAnswer, next, back, canContinue, finished } = useQuestionnaire(questionnaire)
```

Also from the engine root: `explainPages(questionnaire)` returns a function from answers to per-page, per-group and per-condition results for a logic panel. `answerLabels(questionnaire, answers)` lists answered questions with option labels. `answersToRecord(questionnaire, answers, { format })` and `answersFromRecord(questionnaire, record)` convert between answers and JSON keyed by question name, with ids or labels. The engine README has the details.

The engine exports `operatorsFor`, `checkQuestionnaire`, `validatePageAnswers`, `validateAnswers`, `resolveVisibility`, `evaluatePage`, `applyAnswer`, `nextPageId` and `previousPageId`, with domain types. Answers use `ReadonlyMap<string, readonly string[]>`; Free text uses a single string. Visibility clears hidden answers in page order. Drop empty-array answers before calling `validateAnswers`. Respondent issue codes are `required`, `unknownOption`, `tooManySelections`, `tooLong`, `unknownQuestion` and `hiddenQuestion`. See the engine README for signatures and semantics.

The server entry exports `questionnairePlugin`, type `QuestionnairePluginOptions`, collection `Questionnaires`, block `QuestionnairePage`, factories `createQuestionnairesCollection` and `createQuestionnairePage`, hook factory `questionnaireBeforeChange`, and the engine's `Stored*` types.

`@remy90/payload-conditions-plugin/client` exports `QuestionCondition`, `OperatorCondition`, `AnswerCondition`, `QuestionnairePageRowLabel` and `QuestionRowLabel`. The block registers these components through Payload's import map.

## Upgrading to 0.4

There is no data migration for existing databases. The new `multiline` column and nullable `answerId` are additive. Regenerate the import map and types after upgrading. If you switch on `localized: true`, the database schema changes, so plan a migration. Code that switches over `Operator` needs cases for `is_answered` and `is_empty`.

## Upgrading to 0.3

Use `questionnairePlugin` in place of `payloadConditions`. The collection is `questionnaires`, the page block is `page`, and questions live in `questions`. Answer blocks are `yesNo`, `choice` and `text`. Questions use `name`, `label` and `required`; choices use `hasMany` and `options`. Operators are `equals`, `not_equals`, `in`, `not_in`.

Compose collections with `QuestionnairePage` and `questionnaireBeforeChange()`. The old `normalizeBooleanIdsHook` is removed. Stored answer types are `StoredYesNo`, `StoredChoice` and `StoredText`. Import types from the package root or the engine's `/payload` entry. There is no data migration. The briefly published 1.0.0 plugin release was withdrawn.
