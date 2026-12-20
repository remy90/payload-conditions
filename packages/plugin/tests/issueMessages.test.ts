import { describe, expect, it } from 'vitest'
import type { QuestionnaireIssue } from '@remy90/payload-conditions-engine'
import {
  alsoBlocksMessage,
  jumpToPageMessage,
  pageStatusMessage,
  pageListMessage,
  reachabilityMessage,
  type IssueLabels,
} from '../src/condition/issueMessages.js'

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

describe('reachabilityMessage', () => {
  it('describes a conflict with the question and pages', () => {
    expect(
      reachabilityMessage(
        {},
        issue({ cause: { kind: 'conflict', questionId: 'q1', conflictingPageIds: ['p5', 'p2'] } }),
        labels,
      ),
    ).toBe('Conflicts on "Are you travelling with children?" across Page 2, Page 5.')
  })

  it('describes an impossible empty condition', () => {
    expect(
      reachabilityMessage(
        {},
        issue({ cause: { kind: 'impossibleEmpty', questionId: 'q3' } }),
        labels,
      ),
    ).toBe('Cannot match: "Budget" on Page 3 is always shown and required.')
  })

  it('describes excluded options', () => {
    expect(
      reachabilityMessage(
        {},
        issue({ cause: { kind: 'allOptionsExcluded', questionId: 'q1', conflictingPageIds: [] } }),
        labels,
      ),
    ).toBe('Excludes every option of "Are you travelling with children?".')
  })

  it('describes a blocked page by its immediate upstream page', () => {
    expect(
      reachabilityMessage(
        {},
        issue({ cause: { kind: 'blockedByPage', blockingPageIds: ['p2'], rootPageIds: ['p1'] } }),
        labels,
      ),
    ).toBe('Blocked because Page 2 can never become visible.')
  })

  it('uses the plain messages for contradictions and issues without a cause', () => {
    expect(reachabilityMessage({}, issue({ cause: { kind: 'contradiction' } }), labels)).toBe(
      'This page can never become visible.',
    )
    expect(reachabilityMessage({}, issue({}), labels)).toBe('This page can never become visible.')
    expect(reachabilityMessage({}, issue({ code: 'contradiction' }), labels)).toBe(
      'These conditions cannot all match.',
    )
  })

  it('appends the cascade suffix only when pages are blocked', () => {
    const conflict = issue({ cause: { kind: 'impossibleEmpty', questionId: 'q3' } })
    expect(reachabilityMessage({}, conflict, labels, 0)).not.toContain('Also blocks')
    expect(reachabilityMessage({}, conflict, labels, 3)).toBe(
      'Cannot match: "Budget" on Page 3 is always shown and required. Also blocks 3 later pages.',
    )
  })

  it('falls back to ids for unknown labels', () => {
    expect(
      reachabilityMessage(
        {},
        issue({ cause: { kind: 'conflict', questionId: 'zz', conflictingPageIds: ['pX'] } }),
        labels,
      ),
    ).toBe('Conflicts on "zz" across Page pX.')
  })

  it('uses the request translator', () => {
    const t = ((key: string, options?: Record<string, unknown>) =>
      key === 'plugin-questionnaire:pageNumber'
        ? `Seite ${options?.number}`
        : key) as unknown as (key: never) => string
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
