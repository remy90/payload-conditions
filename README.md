# Payload conditions

Conditional questionnaires for Payload CMS. Editors build pages that show or hide based on earlier answers. Your frontend runs the same rules with a small, dependency-free engine.

![Editing a conditional questionnaire in Payload and watching the frontend update](docs/media/demo-preview.gif)

<details>
<summary>Watch full 40s walkthrough (live rule editing + localization)</summary>

<https://github.com/user-attachments/assets/8d2a662b-7b7f-4546-9c82-f6581b502848>

[Open the MP4 in the repo](https://github.com/remy90/payload-conditions/blob/main/docs/media/demo-40s-captioned.mp4) if the player doesn't load.

</details>

## Features

- Pages show only when their conditions match earlier answers. Answers on hidden pages clear themselves.
- Yes / No, multiple choice and free text answers. Conditions use `equals`, `not_equals`, `in`, `not_in`, `is_answered` and `is_empty`.
- Publishing checks the definition and blocks contradictions and pages that can never show. The errors appear inline next to the field.
- Publish errors name the root cause once. One broken page gives one error ("Also blocks 19 later pages."), not twenty.
- A live logic banner in the editor flags conflicts and unfinished conditions while you edit, with `⚠️` pills and `Used by N pages` badges on collapsed rows. Draft saves still go through.
- Opt-in localization. Labels, option text and placeholders translate per locale. Ids and conditions stay shared, so one logic graph serves every locale.
- A headless React hook, `useQuestionnaire`, and plain functions for logic explanations and answer serialization.
- Admin UI in English, German, Spanish, French, Dutch, Portuguese and Japanese.
- `collectionOverrides` changes the slug, access, extra fields and hooks without rebuilding the collection.

## Packages

- [Plugin](packages/plugin/README.md): the Payload editor, collection, validation and stored schema.
- [Engine](packages/engine/README.md): framework-free evaluation, answer validation, navigation and the React hook, with a Payload document adapter.

## For AI coding agents

<details>
<summary>Show the agent instructions</summary>

Copy the block below with its copy button and paste it into your project's `AGENTS.md`, or straight into your agent's prompt.

```md
## Conditional questionnaires (@remy90/payload-conditions)

There are two packages. Do not mix them up.

- `@remy90/payload-conditions-plugin` goes in the Payload app. Add `questionnairePlugin()` to `plugins` in `payload.config.ts`.
- `@remy90/payload-conditions-engine` goes in the frontend. It turns a questionnaire document into pages and answers.

Setup steps, in order:

1. In the Payload app, run `npm install @remy90/payload-conditions-plugin`.
2. Add `plugins: [questionnairePlugin()]` to `buildConfig`, importing it from `@remy90/payload-conditions-plugin`.
3. Run `npx payload generate:importmap` and `npx payload generate:types`, then restart the dev server.
4. In the frontend app, run `npm install @remy90/payload-conditions-engine`.
5. Fetch a document from the `questionnaires` collection.
6. Convert it with `fromPayloadQuestionnaire(doc)` from `@remy90/payload-conditions-engine/payload`.
7. In React, pass the result to `useQuestionnaire` from `@remy90/payload-conditions-engine/react`. Wrap the conversion in `useMemo` keyed on `doc`. The component needs `'use client'`.
8. Render `currentPage.questions`. Call `setAnswer(question.id, [value])` on change, `next()` and `back()` for navigation, and stop when `finished` is true.
9. Save answers with `answersToRecord(questionnaire, answers)` from `@remy90/payload-conditions-engine`.

Rules:

- Answers are always arrays of strings, even for one value.
- Free text answers are one string inside an array.
- Conditions point at question `id`s. Use `question.name` only as a key for saved data.
- Never import `/react` from server code. The root and `/payload` entries are safe anywhere.
- When a publish fails, read the inline field errors in the Payload admin. They name the broken page or condition.
- After changing plugin options, run step 3 again.
```

</details>

## Quick start

The two packages usually live in different `package.json` files. Install the plugin where your Payload config lives:

```sh
npm install @remy90/payload-conditions-plugin
```

Install the engine in the app that shows questionnaires to respondents:

```sh
npm install @remy90/payload-conditions-engine
```

If Payload and your frontend share one Next.js app, install both there. The plugin already depends on the engine, so a separate engine install there only pins the version your frontend code imports.

```ts
// payload.config.ts
import { questionnairePlugin } from '@remy90/payload-conditions-plugin'

export default buildConfig({
  // ...
  plugins: [questionnairePlugin()],
})
```

Then generate the import map and read a document in your frontend:

```tsx
'use client'
import { useMemo } from 'react'
import { fromPayloadQuestionnaire } from '@remy90/payload-conditions-engine/payload'
import { useQuestionnaire } from '@remy90/payload-conditions-engine/react'

export function Questionnaire({ doc }) {
  const questionnaire = useMemo(() => fromPayloadQuestionnaire(doc), [doc])
  const { currentPage, answers, setAnswer, next, back, canContinue } =
    useQuestionnaire(questionnaire)
  // Render currentPage?.questions and call setAnswer(question.id, [value]).
}
```

The plugin README covers configuration, localization and the stored schema. The engine README covers every function.

## Compatibility

| Package                    | Needs                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| Plugin                     | Payload and `@payloadcms/ui` `^3.90.0`, React 19. Node follows Payload's own `engines` field. |
| Engine root and `/payload` | Any ES2022 runtime: Node, Bun, etc                                                            |
| Engine `/react`            | React 18 or 19.                                                                               |

Payload 4 is in beta. The engine needs no changes for it. The plugin needs a small port for the new `definePlugin` options shape and admin field types, which will ship as a new major once v4 is stable.

## Demo

The `dev/` workspace is an example trip planner with a localized feedback questionnaire. See [dev/README.md](dev/README.md).

## Development

Contributors use Node 26.13 and pnpm 10.34.

```sh
pnpm install
pnpm build && pnpm typecheck && pnpm test
```

Those commands cover `packages/*`. The demo has its own scripts: `pnpm --filter dev typecheck`, `test` and `build`.

## License

MIT
