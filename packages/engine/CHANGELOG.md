# Changelog

## 0.5.0 - 2026-12-20

### Added

- Add an optional `cause` to `QuestionnaireIssue` and export the `UnreachableCause` type. Each `unreachablePage` issue says why: `blockedByPage` (with `blockingPageIds` and `rootPageIds`), `conflict`, `allOptionsExcluded`, `impossibleEmpty` or `contradiction`. An `impossibleEmpty` issue also sets `questionId`, `groupId` and `conditionId`. The engine still emits one `unreachablePage` issue for every unreachable page.
- Add `summarizeIssues(issues)` and the `IssueSummary` type. It returns the root issues and a map from each root page id to the later pages it blocks.
- Add `findPathToPage(questionnaire, pageId, { fillRequired })`. It returns answers that make a page visible, or `undefined` for a missing or unreachable page. With `fillRequired`, required questions on earlier visible pages get an answer unless the path needs them empty.

### Changed

- The reachability search now records why each page failed during the same pass. Run time is about the same as 0.4.0.

## 0.4.0 - 2026-12-18

### Added

- Add `/react` with `useQuestionnaire(questionnaire)`: answers, visible pages, current page, page issues, navigation, restart and Live Preview answer pruning. `react` is an optional peer (`>=18.0.0`). The root and `/payload` entries never import it, and a test checks the built output.
- Add `explainPages(questionnaire, options?)` and `answerLabels(questionnaire, answers)`. `explainPages` reads the engine's own matching results and accepts an `operatorLabels` map for translation. `defaultOperatorLabels` is exported.
- Add `answersToRecord(questionnaire, answers, { format })` and `answersFromRecord(questionnaire, record)` to move between answers and JSON keyed by question name. `format: 'labels'` writes option labels. Only `hasMany` choice answers write arrays.
- Add `labelKey(label)`, the label normalization behind the duplicate option label check, and `firstUsableAnswerIndex(question)` from `/payload`, the answer block the adapter picks for a stored question.
- Add the `is_answered` and `is_empty` operators for Yes / No, choice and Free text. They take no `answerId`. `operatorsFor` lists them, and `isUnaryOperator` (now a guard for any value), `unaryOperators` and `UnaryOperator` are exported.
- Add `multiline?: boolean` to the Free text answer type and the stored type.

### Changed

- `checkQuestionnaire` understands the new operators: `is_answered` with `is_empty` on one question is a `contradiction`, `is_empty` conflicts with conditions that need a value, and `is_empty` on a required, always-shown question makes dependent pages unreachable. Condition `answerId` is now optional in the type.
- Duplicate option labels compare with `normalize('NFC').trim().toLocaleLowerCase()`, so Unicode variants count as duplicates.
- Store allowed operators on the index entry and drop a redundant set allocation in `validatePageAnswers`.
- Operator unions grew, so exhaustive `switch` statements over `Operator` need two new cases.

### Fixed

- Make the `unreachablePage` check follow dependencies between pages. A page now inherits the conditions of the pages its source questions sit on, so `foo is not Bar` on one page followed by `foo is Bar` on a page that depends on it is reported. The check also combines constraints across groups and reports conditions that rule out every option. Questionnaires with such pages passed `checkQuestionnaire` before and fail now.

## 0.3.0

Version 1.0.0 was published briefly and withdrawn. That npm release is deprecated; use 0.3.0 or later.

- Adopt the 0.3 questionnaire schema: questions have submission names, labels and required flags. Answers use `yesNo`, `choice` and `text`, with text placeholders and length limits. Pages can have titles.
- Rename the operators to `equals`, `not_equals`, `in` and `not_in`. `operatorsFor` lists the operators each answer supports. Empty answers keep negative conditions false.
- Update the `./payload` adapter and its exported stored types for the new block slugs and fields. Preserve condition and group ids, and map page titles from `blockName`.
- Add `checkQuestionnaire`, `QuestionnaireIssue` and the `questionnaireIssueCodes` const array. Check structure, names, ids and labels, validate condition references and operators, detect contradictions, and flag pages that a conservative forward pass proves unreachable.
- Add `validateAnswers` to validate visible pages and report answers for hidden or unknown questions. Page validation trims text for required checks and reports `tooLong` when text exceeds its limit.
- Evaluate visibility with two levels of `all`/`any` matching. Applying answers clears hidden-page answers before evaluating dependent pages; navigation follows the visible pages in document order.
- Keep evaluation tolerant of repeated ids by using the first occurrence. Cache indexes per immutable questionnaire identity.
- Remove the Node engine restriction. The ES2022 build runs on modern runtimes, including Bun and Deno, with zero runtime dependencies.
- Mark the package as side-effect-free for bundlers and exclude source and declaration maps from releases.
- Build and typecheck with TypeScript 7.1.
- Update the test runner to Vitest 5.
