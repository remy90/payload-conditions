# Payload conditions

![Editing a conditional questionnaire in Payload and watching the frontend update](docs/media/demo-preview.gif)

**[Try the live demo](<LIVE_DEMO_URL>)**

<details>
<summary>Watch full 40s walkthrough (live rule editing + localization)</summary>

<!-- Replace this video src with the github.com/user-attachments URL GitHub gives you when you drag the MP4 into the web editor. -->
<video src="docs/media/demo-40s-captioned.mp4" controls muted playsinline width="100%"></video>

[Download the MP4](docs/media/demo-40s-captioned.mp4) if the player doesn't load.

</details>

Conditional questionnaires for Payload CMS. Editors build pages that show or hide based on earlier answers. Your frontend runs the same rules with a small, dependency-free engine.

## Features

- Pages show only when their conditions match earlier answers. Answers on hidden pages clear themselves.
- Yes / No, multiple choice and free text answers. Conditions use `equals`, `not_equals`, `in`, `not_in`, `is_answered` and `is_empty`.
- Publishing checks the definition and blocks contradictions and pages that can never show. The errors appear inline next to the field.
- Opt-in localization. Labels, option text and placeholders translate per locale. Ids and conditions stay shared, so one logic graph serves every locale.
- A headless React hook, `useQuestionnaire`, and plain functions for logic explanations and answer serialization.
- Admin UI in English, German, Spanish, French, Dutch, Portuguese and Japanese.
- `collectionOverrides` changes the slug, access, extra fields and hooks without rebuilding the collection.

## Packages

- [Plugin](packages/plugin/README.md): the Payload editor, collection, validation and stored schema.
- [Engine](packages/engine/README.md): framework-free evaluation, answer validation, navigation and the React hook, with a Payload document adapter.

## Quick start

```sh
pnpm add @remy90/payload-conditions-plugin @remy90/payload-conditions-engine
```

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
  const { currentPage, answers, setAnswer, next, back, canContinue } = useQuestionnaire(questionnaire)
  // Render currentPage?.questions and call setAnswer(question.id, [value]).
}
```

The plugin README covers configuration, localization and the stored schema. The engine README covers every function.

## Demo

The private `dev/` workspace is a Payload 3.94 and Next 16 app with a seeded trip planner, a localized feedback questionnaire, an Embla frontend with a Live Logic panel, and a static showcase export you can host without an admin or database. See [dev/README.md](dev/README.md).

## Development

Use Node 26.13.1 and pnpm 10.34.9.

```sh
pnpm install
pnpm build && pnpm typecheck && pnpm test
```

Those commands cover `packages/*`. The demo has its own scripts: `pnpm --filter dev typecheck`, `test` and `build`.

## License

MIT
