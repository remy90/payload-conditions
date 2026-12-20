import type { QuestionnaireIssue } from './types.js'

export type IssueSummary = {
  rootIssues: QuestionnaireIssue[]
  cascadesByRootPageId: ReadonlyMap<string, readonly string[]>
}

/**
 * Separates the issues worth showing from the ones they explain. An unreachable page whose
 * cause is a contradiction on the same page is dropped. So is a page blocked by another
 * page, when at least one of its roots is reported. A root counts as reported when it has
 * an unreachablePage issue or a contradiction issue. Dropped blocked pages are listed under
 * each reported root, in input order. A blocked page with no reported root stays in
 * `rootIssues`.
 */
export function summarizeIssues(issues: readonly QuestionnaireIssue[]): IssueSummary {
  const contradictionPageIds = new Set<string>()
  for (const issue of issues)
    if (issue.code === 'contradiction' && issue.pageId !== undefined)
      contradictionPageIds.add(issue.pageId)
  const isBlocked = (issue: QuestionnaireIssue) =>
    issue.code === 'unreachablePage' && issue.cause?.kind === 'blockedByPage'
  const reportedRoots = new Set(contradictionPageIds)
  for (const issue of issues)
    if (issue.code === 'unreachablePage' && !isBlocked(issue) && issue.pageId !== undefined)
      if (!(issue.cause?.kind === 'contradiction' && contradictionPageIds.has(issue.pageId)))
        reportedRoots.add(issue.pageId)

  const rootIssues: QuestionnaireIssue[] = []
  const cascades = new Map<string, string[]>()
  for (const issue of issues) {
    const { cause } = issue
    if (issue.code === 'unreachablePage' && cause?.kind === 'contradiction') {
      if (issue.pageId === undefined || !contradictionPageIds.has(issue.pageId))
        rootIssues.push(issue)
      continue
    }
    if (issue.code === 'unreachablePage' && cause?.kind === 'blockedByPage') {
      const roots = cause.rootPageIds.filter((rootId) => reportedRoots.has(rootId))
      if (!roots.length || issue.pageId === undefined) {
        rootIssues.push(issue)
        continue
      }
      for (const rootId of roots) {
        const downstream = cascades.get(rootId)
        if (downstream) downstream.push(issue.pageId)
        else cascades.set(rootId, [issue.pageId])
      }
      continue
    }
    rootIssues.push(issue)
  }
  return { rootIssues, cascadesByRootPageId: cascades }
}
