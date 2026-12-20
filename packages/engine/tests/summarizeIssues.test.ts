import { expect, it } from 'vitest'
import { summarizeIssues, type QuestionnaireIssue } from '../src/index.js'

const unreachable = (
  pageId: string,
  cause?: QuestionnaireIssue['cause'],
): QuestionnaireIssue => ({
  code: 'unreachablePage',
  message: 'This page can never become visible.',
  pageId,
  ...(cause ? { cause } : {}),
})
const blocked = (pageId: string, blockingPageIds: string[], rootPageIds: string[]) =>
  unreachable(pageId, { kind: 'blockedByPage', blockingPageIds, rootPageIds })
const conflict = (pageId: string) =>
  unreachable(pageId, { kind: 'conflict', questionId: 'q', conflictingPageIds: [pageId] })
const contradiction = (pageId: string): QuestionnaireIssue => ({
  code: 'contradiction',
  message: 'These conditions cannot all match.',
  pageId,
})

it('keeps input order and collapses a cascade under its root', () => {
  const other: QuestionnaireIssue = { code: 'emptyPage', message: 'Add a question.', pageId: 'x' }
  const issues = [other, conflict('p2'), blocked('p3', ['p2'], ['p2']), blocked('p4', ['p3'], ['p2'])]
  const { rootIssues, cascadesByRootPageId } = summarizeIssues(issues)
  expect(rootIssues).toEqual([other, issues[1]])
  expect([...cascadesByRootPageId]).toEqual([['p2', ['p3', 'p4']]])
})

it('has no cascade entry for a root that blocks nothing', () => {
  const { rootIssues, cascadesByRootPageId } = summarizeIssues([conflict('p2')])
  expect(rootIssues).toHaveLength(1)
  expect(cascadesByRootPageId.size).toBe(0)
})

it('drops an unreachablePage issue that a contradiction on the same page covers', () => {
  const issues = [
    contradiction('p1'),
    unreachable('p1', { kind: 'contradiction' }),
    unreachable('p5', { kind: 'contradiction' }),
  ]
  expect(summarizeIssues(issues).rootIssues).toEqual([issues[0], issues[2]])
})

it('counts a contradiction page as a root for the pages it blocks', () => {
  const issues = [
    contradiction('p1'),
    contradiction('p1'),
    unreachable('p1', { kind: 'contradiction' }),
    blocked('p2', ['p1'], ['p1']),
  ]
  const { rootIssues, cascadesByRootPageId } = summarizeIssues(issues)
  expect(rootIssues).toEqual([issues[0], issues[1]])
  expect([...cascadesByRootPageId]).toEqual([['p1', ['p2']]])
})

it('lists a page blocked by two roots under both', () => {
  const issues = [
    conflict('p1'),
    conflict('p2'),
    blocked('p3', ['p1', 'p2'], ['p1', 'p2']),
  ]
  const { rootIssues, cascadesByRootPageId } = summarizeIssues(issues)
  expect(rootIssues).toEqual([issues[0], issues[1]])
  expect(cascadesByRootPageId.get('p1')).toEqual(['p3'])
  expect(cascadesByRootPageId.get('p2')).toEqual(['p3'])
})

it('keeps a blocked page whose roots have no issue', () => {
  const issues = [blocked('p3', ['p2'], ['p2'])]
  const { rootIssues, cascadesByRootPageId } = summarizeIssues(issues)
  expect(rootIssues).toEqual(issues)
  expect(cascadesByRootPageId.size).toBe(0)
})

it('keeps a blocked page when only some of its roots are reported', () => {
  const issues = [conflict('p1'), blocked('p3', ['p1', 'p2'], ['p1', 'p2'])]
  const { rootIssues, cascadesByRootPageId } = summarizeIssues(issues)
  expect(rootIssues).toEqual([issues[0]])
  expect([...cascadesByRootPageId]).toEqual([['p1', ['p3']]])
})
