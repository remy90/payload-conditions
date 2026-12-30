# Changelog

## 0.5.0 - 2026-12-20

Depends on engine `^0.5.0` through `workspace:^`.

### Added

- Add a live `LogicHealthBanner` at the top of the questionnaire edit view. It shows root logic issues, how many pages each one blocks and incomplete conditions, with a "Jump to Page N" button for each. The `logicHealth` UI field sits before `pages` and adds no database column. Run `payload generate:importmap` after upgrading.
- Add `⚠️` pills on page rows (`Unreachable`, `Blocked by Page N`, `Incomplete`) and `Used by N pages` badges on page and question rows.
- Add admin translations for the new strings in `en`, `de`, `es`, `fr`, `nl`, `pt` and `ja`. The six non-English packs were drafted by a model and need a native-speaker review.

### Changed

- Publish errors name the root cause once. Pages that are unreachable only because of an earlier page are folded into the root error ("Also blocks N later pages."), and a page whose group already has a `contradiction` gets no second error.
- An `is_empty` condition that can never match now errors on that condition's operator. Conflicts and fully excluded options say which question and pages are involved.
- A page with an unfinished condition shows as Incomplete, not Unreachable.
- "Also blocks N later pages." appears once per root page, on its unreachable error. The banner lists the first two blocked pages under each root ("Blocks Page 3, Page 4, +18 more"). A conflict between two groups on one page now reads "within this page".
- Each questionnaire edit view keeps its own logic diagnostics, so a document drawer no longer shares pills with the page behind it.
- Jump to Page scrolls to and highlights the row. It does not expand a collapsed row.

## 0.4.0 - 2026-12-18

Depends on engine `^0.4.0` through `workspace:^`.

### Added

- Add `localized?: boolean` to `questionnairePlugin`. It localizes `title`, page titles, question labels, Yes and No labels, option labels and placeholders. Ids, names, conditions and settings stay shared, so one logic graph serves every locale. Tested against SQLite with draft and publish under `en`, `de` and `ja`.
- Export `createQuestionnairePage({ localized })` and `createQuestionnairesCollection({ localized })`. `QuestionnairePage` and `Questionnaires` stay exported and non-localized.
- Add `collectionOverrides`, which runs after `preview`, `livePreview` and `localized` and returns the final collection.
- Add the `is_answered` and `is_empty` operators in the admin. Choosing one hides the answer select and clears its value. The server validators accept a condition without an `answerId`.
- Add a `multiline` checkbox to the Free text block.
- Bundle admin translations for `de`, `es`, `fr`, `nl`, `pt` and `ja`. The plugin merges the bundled strings for each supported language, falls back to English, and applies your `i18n.translations` on top.

### Changed

- Subscribe each condition select to the rows it reads. Typing in a title or placeholder no longer re-renders every condition select, and translated question options are cached.
- Cut quadratic work on save and publish: `questionnaireBeforeChange` compares documents without cloning them, `validateName` counts names once per request, and `issueErrors` uses indexed lookups.
- Compare option labels after Unicode NFC normalization, trimming and locale lowercasing. Questions with labels in non-Latin scripts get names `question`, `question_2` and so on.
- Widen the peer range for `payload` and `@payloadcms/ui` to `^3.90.0`, the oldest release the suite passes on. Drop the `engines` field so Payload's own Node range applies. TypeScript stays a development tool with no version demand on consumers.
- `versions.drafts.localizeStatus` stays unsupported.

### Fixed

- Resolve plural admin strings in languages without a `_one` form, such as Japanese. The old probe fell back to English.
- Publishing now rejects pages that can never show because they conflict with the conditions of an earlier page they depend on. The engine's `unreachablePage` check also combines constraints across groups. Existing published questionnaires with such pages fail on their next publish.

## 0.3.0

This entry covers changes since 0.2.2. Version 1.0.0 was published briefly and withdrawn.

### Schema and API

- Add `questionnairePlugin`, built with Payload's `definePlugin` and slug `questionnaire`. It accepts `enabled`, `preview` and `livePreview`; disabled plugins leave the host config unchanged.
- Export the `Questionnaires` collection with slug `questionnaires`, the `QuestionnairePage` block and `questionnaireBeforeChange(blocksField = 'pages')`. Collections embedding the page block can install this hook with their own top-level blocks field name.
- Use block slugs `page`, `yesNo`, `choice` and `text`. Generated block interfaces are `QuestionnairePage`, `YesNoAnswer`, `ChoiceAnswer` and `TextAnswer`.
- Store question rows under `questions`, with `name`, `label`, `required` and one `answer` block. Questions are required by default. Choice answers use `hasMany` and `options: { id, label }[]`. Yes / No answers have flat `yesLabel`, `yesId`, `noLabel` and `noId` fields. Text answers have an optional `placeholder` and a `maxLength` of 2000 by default.
- Store visibility rules under `conditionGroups`, with `match` on pages and groups. Both default to `all`. Conditions use `questionId`, `operator` and `answerId`.
- Use Payload operator names `equals`, `not_equals`, `in` and `not_in`. The editor labels remain “is”, “is not”, “includes” and “excludes”. Equivalent operators map when selection settings change.
- Keep database table and enum names short, including names for version tables.
- Depend on engine `^0.3.0` through `workspace:^` and re-export its stored types. Remove `payloadConditions`, `normalizeBooleanIdsHook` and the `/types` subpath.

### Validation and saves

- Trim authored text before validation. Apply length limits to titles, question labels, names, option labels and placeholders. Require a page, a question per page, a condition per group and two options per choice answer.
- Generate missing question names from nonblank labels in snake_case, including in host-composed collections. Add numeric suffixes for uniqueness, validate the name format and enforce uniqueness across the questionnaire.
- Require distinct option labels after trimming and ignoring case. Yes and No labels must differ. Limit Free text `maxLength` to an integer from 1 to 10000.
- Normalize missing and duplicate Yes / No answer ids while preserving stored ownership across reordered copies. Update condition references throughout the document. Restored versions use their own id ownership.
- Run the engine's structural checks when publishing, saving a collection without drafts or enabling `drafts.validate`. Report issues through Payload's inline field errors. Field validation remains skipped for ordinary drafts.
- Localised publication status (`versions.drafts.localizeStatus`) is unsupported in 0.3.
- Validate selected operators and current answer options on the server. Offer earlier Yes / No and choice questions as condition sources. Changing the source clears its selected answer and keeps compatible operators.
- Share a form-state index between condition selects and cache source questions per request for server field validation. Unchanged normalization preserves object references.

### Admin and packaging

- Put authored admin labels and validation messages under the `plugin-questionnaire` translation namespace, with English defaults. Host overrides use Payload's `i18n.translations`.
- Keep Pages, Questions, Yes / No, Multiple choice and Free text as editor labels. Pages have numbered headers, editable titles and reactive counts. Page headers honour `admin.disableBlockName`, including referenced blocks.
- Rename client exports `StandardPageRowLabel` to `QuestionnairePageRowLabel` and `QuestionAnswerRowLabel` to `QuestionRowLabel`.
- Split server exports from `/client`. Ship side-effect-free ESM and declarations without source maps. Guard the client bundle against Payload server imports.
- Require Payload and `@payloadcms/ui` `^3.94.0` with React 19. Match Payload's Node support: `^22.23.5 || ^24.22.3 || >=26.13.1`. Workspace development uses Node 26.13.1 and TypeScript 7.1 beta.
- Remove SWC, rimraf and the unused React DOM dependency. Move development and tests into the pnpm workspace.
