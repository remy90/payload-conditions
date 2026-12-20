import { describe, expect, it } from 'vitest'
import type { QuestionnaireIssue } from '@remy90/payload-conditions-engine'
import {
  alsoBlocksMessage,
  blockedPagesMessage,
  cascadeCarriers,
  createIssueLabels,
  jumpToPageMessage,
  pageStatusMessage,
  pageListMessage,
  issueMessage,
  type IssueLabels,
} from '../src/condition/issueMessages.js'
import { translate } from '../src/translations/index.js'

const labels: IssueLabels = {
  questions: new Map([
    ['q1', { label: 'Are you travelling with children?', pageNumber: 1 }],
    ['q3', { label: 'Budget', pageNumber: 3 }],
  ]),
  pages: new Map([
    ['p1', { pageNumber: 1 }],
    ['p2', { pageNumber: 2 }],
    ['p5', { pageNumber: 5 }],
  ]),
}
const issue = (partial: Partial<QuestionnaireIssue>): QuestionnaireIssue => ({
  code: 'unreachablePage',
  message: '',
  pageId: 'p5',
  ...partial,
})

describe('issueMessage fallbacks', () => {
  it('keeps the engine message for a code with no translation', () => {
    expect(issueMessage({}, issue({ code: 'emptyPage', message: 'Page is empty' }), labels)).toBe(
      'Page is empty',
    )
  })
  it('uses the unreachablePage text for an unreachablePage issue without a cause', () => {
    expect(issueMessage({}, issue({}), labels)).toBe(translate({}, 'unreachablePage'))
  })
})

describe('pageListMessage', () => {
  it('joins page numbers in order, once each', () => {
    expect(pageListMessage({}, [5, 2, 2])).toBe('Page 2, Page 5')
  })
})

describe('alsoBlocksMessage', () => {
  it('pluralises', () => {
    expect(alsoBlocksMessage({}, 1)).toBe('Also blocks 1 later page.')
    expect(alsoBlocksMessage({}, 20)).toBe('Also blocks 20 later pages.')
  })
})

describe('issueMessage', () => {
  it('describes a conflict with the question and pages', () => {
    expect(
      issueMessage(
        {},
        issue({ cause: { kind: 'conflict', questionId: 'q1', conflictingPageIds: ['p5', 'p2'] } }),
        labels,
      ),
    ).toBe('Conflicts on "Are you travelling with children?" across Page 2, Page 5.')
  })

  it('describes an impossible empty condition', () => {
    expect(
      issueMessage({}, issue({ cause: { kind: 'impossibleEmpty', questionId: 'q3' } }), labels),
    ).toBe('Cannot match: "Budget" on Page 3 is always shown and required.')
  })

  it('describes excluded options', () => {
    expect(
      issueMessage(
        {},
        issue({ cause: { kind: 'allOptionsExcluded', questionId: 'q1', conflictingPageIds: [] } }),
        labels,
      ),
    ).toBe('Excludes every option of "Are you travelling with children?".')
  })

  it('describes a blocked page by its immediate upstream page', () => {
    expect(
      issueMessage(
        {},
        issue({ cause: { kind: 'blockedByPage', blockingPageIds: ['p2'], rootPageIds: ['p1'] } }),
        labels,
      ),
    ).toBe('Blocked because Page 2 can never become visible.')
  })

  it('uses the plain messages for contradictions and issues without a cause', () => {
    expect(issueMessage({}, issue({ cause: { kind: 'contradiction' } }), labels)).toBe(
      'This page can never become visible.',
    )
    expect(issueMessage({}, issue({}), labels)).toBe('This page can never become visible.')
    expect(issueMessage({}, issue({ code: 'contradiction' }), labels)).toBe(
      'These conditions cannot all match.',
    )
  })

  it('appends the cascade suffix only when pages are blocked', () => {
    const conflict = issue({ cause: { kind: 'impossibleEmpty', questionId: 'q3' } })
    expect(issueMessage({}, conflict, labels, 0)).not.toContain('Also blocks')
    expect(issueMessage({}, conflict, labels, 3)).toBe(
      'Cannot match: "Budget" on Page 3 is always shown and required. Also blocks 3 later pages.',
    )
  })

  it('falls back to ids for unknown labels', () => {
    expect(
      issueMessage(
        {},
        issue({ cause: { kind: 'conflict', questionId: 'zz', conflictingPageIds: ['pX'] } }),
        labels,
      ),
    ).toBe('Conflicts on "zz" within this page.')
  })

  it('uses the request translator', () => {
    const t = ((key: string, options?: Record<string, unknown>) =>
      key === 'plugin-questionnaire:pageNumber' ? `Seite ${options?.number}` : key) as unknown as (
      key: never,
    ) => string
    expect(pageListMessage({ t }, [1, 2])).toBe('Seite 1, Seite 2')
  })
})

describe('pageStatusMessage', () => {
  it('names each status', () => {
    expect(pageStatusMessage({}, { kind: 'unreachable' })).toBe('Unreachable')
    expect(pageStatusMessage({}, { kind: 'blocked', page: 5 })).toBe('Blocked by Page 5')
    expect(pageStatusMessage({}, { kind: 'incomplete' })).toBe('Incomplete')
  })
})

it('builds the jump label', () => {
  expect(jumpToPageMessage({}, 7)).toBe('Jump to Page 7')
})

describe('blockedPagesMessage', () => {
  const many = new Map(
    Array.from({ length: 20 }, (_, i) => [`b${i}`, { pageNumber: i + 3 }] as const),
  )
  const ids = [...many.keys()]
  it('lists every page when there are two or fewer', () => {
    expect(blockedPagesMessage({}, { ...labels, pages: many }, ids.slice(0, 2))).toBe(
      'Blocks Page 3, Page 4',
    )
  })
  it('summarises the rest', () => {
    expect(blockedPagesMessage({}, { ...labels, pages: many }, ids)).toBe(
      'Blocks Page 3, Page 4, +18 more',
    )
  })
})

describe('createIssueLabels', () => {
  it('keeps the first page and question for a duplicate id', () => {
    const { labels: built, addPage, addQuestion } = createIssueLabels()
    addPage('p1', 1)
    addPage('p1', 2)
    addQuestion('q', 'First', 1)
    addQuestion('q', 'Second', 2)
    expect(built.pages.get('p1')?.pageNumber).toBe(1)
    expect(built.questions.get('q')).toEqual({ label: 'First', pageNumber: 1 })
  })
})

describe('conflict on one page', () => {
  it('names the page once when two groups on it conflict', () => {
    expect(
      issueMessage(
        {},
        issue({ cause: { kind: 'conflict', questionId: 'q1', conflictingPageIds: ['p5', 'p5'] } }),
        labels,
      ),
    ).toBe('Conflicts on "Are you travelling with children?" within this page.')
  })
})

describe('cascadeCarriers', () => {
  it('prefers the unreachablePage issue and otherwise the first contradiction', () => {
    const first = issue({ code: 'contradiction', pageId: 'p5' })
    const second = issue({ code: 'contradiction', pageId: 'p5' })
    const unreachable = issue({ code: 'unreachablePage', pageId: 'p5' })
    const cascades = new Map([['p5', ['p6']]])
    expect([...cascadeCarriers([first, second], cascades).keys()]).toEqual([first])
    expect([...cascadeCarriers([first, unreachable], cascades).keys()]).toEqual([unreachable])
  })
})
