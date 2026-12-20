import type { QuestionnaireIssue, QuestionnaireIssueCode } from '@remy90/payload-conditions-engine'
import { translate, type TranslationContext, type TranslationKey } from '../translations/index.js'

/** Label lookups for reachability messages. Built once per document, keyed by stored ID. */
export type IssueLabels = {
  questions: ReadonlyMap<string, { label: string; pageNumber: number }>
  pages: ReadonlyMap<string, { pageNumber: number; title?: string }>
}

/**
 * Collects `IssueLabels` while a caller visits pages and questions in document order. The first
 * entry for an ID wins, so a duplicate ID points at the page that comes first.
 */
export const createIssueLabels = () => {
  const questions = new Map<string, { label: string; pageNumber: number }>()
  const pages = new Map<string, { pageNumber: number; title?: string }>()
  return {
    labels: { questions, pages } satisfies IssueLabels,
    addPage(pageId: string, pageNumber: number, title?: string) {
      if (!pages.has(pageId)) pages.set(pageId, { pageNumber, title })
    },
    addQuestion(questionId: string, label: string, pageNumber: number) {
      if (!questions.has(questionId)) questions.set(questionId, { label, pageNumber })
    },
  }
}

/**
 * Picks the one issue per root page that carries the "Also blocks N later pages" text. That is
 * the page's `unreachablePage` issue when it has one, otherwise its first `contradiction`.
 * Maps each carrier to the blocked page IDs it reports.
 */
export const cascadeCarriers = (
  issues: readonly QuestionnaireIssue[],
  cascadesByRootPageId: ReadonlyMap<string, readonly string[]>,
): Map<QuestionnaireIssue, readonly string[]> => {
  const carrierByPage = new Map<string, QuestionnaireIssue>()
  for (const code of ['contradiction', 'unreachablePage'] as const)
    for (const issue of issues)
      if (
        issue.code === code &&
        issue.pageId !== undefined &&
        !(code === 'contradiction' && carrierByPage.has(issue.pageId))
      )
        carrierByPage.set(issue.pageId, issue)
  const carriers = new Map<QuestionnaireIssue, readonly string[]>()
  for (const [pageId, issue] of carrierByPage) {
    const blocked = cascadesByRootPageId.get(pageId)
    if (blocked?.length) carriers.set(issue, blocked)
  }
  return carriers
}

const pageNumberOf = (labels: IssueLabels, pageId: string): number | string =>
  labels.pages.get(pageId)?.pageNumber ?? pageId

const pageLabel = (context: TranslationContext, number: number | string): string =>
  translate(context, 'pageNumber', { number })

/** `Page 2, Page 5`: unique page numbers in ascending order. Unknown IDs come last. */
export const pageListMessage = (
  context: TranslationContext,
  pages: readonly (number | string)[],
): string =>
  [...new Set(pages)]
    .sort((a, b) =>
      typeof a === 'number' && typeof b === 'number'
        ? a - b
        : typeof a === 'number'
          ? -1
          : typeof b === 'number'
            ? 1
            : 0,
    )
    .map((page) => pageLabel(context, page))
    .join(', ')

/** `Also blocks 20 later pages.` */
export const alsoBlocksMessage = (context: TranslationContext, count: number): string =>
  translate(context, 'alsoBlocksPages', { count })

/** `Page 10, Page 14, +17 more`: the first pages a root blocks, then how many are left. */
export const blockedPagesMessage = (
  context: TranslationContext,
  labels: IssueLabels,
  blockedPageIds: readonly string[],
  shown = 2,
): string => {
  const list = pageListMessage(
    context,
    blockedPageIds.slice(0, shown).map((pageId) => pageNumberOf(labels, pageId)),
  )
  const more = blockedPageIds.length - shown
  return translate(context, 'blocksPages', {
    pages: more > 0 ? `${list}, ${translate(context, 'morePages', { count: more })}` : list,
  })
}

/** Engine codes that have a plain message of the same name. */
const plainMessageCodes = [
  'duplicateId',
  'unknownQuestion',
  'samePageQuestion',
  'laterQuestion',
  'unsupportedSource',
  'unknownAnswer',
  'operatorMismatch',
  'contradiction',
] as const satisfies readonly (QuestionnaireIssueCode & TranslationKey)[]
const isPlainMessageCode = (
  code: QuestionnaireIssueCode,
): code is (typeof plainMessageCodes)[number] => plainMessageCodes.some((plain) => plain === code)

/**
 * The deterministic text for a server-reported issue. Server errors and the admin UI both call
 * this, so their wording matches. `blockedPageCount` is the number of later pages this issue
 * blocks; when above zero the "Also blocks" suffix is appended.
 */
export const issueMessage = (
  context: TranslationContext,
  issue: QuestionnaireIssue,
  labels: IssueLabels,
  blockedPageCount = 0,
): string => {
  const { cause } = issue
  const questionLabel = (questionId: string) =>
    labels.questions.get(questionId)?.label ?? questionId
  let message: string
  if (isPlainMessageCode(issue.code)) {
    message = translate(context, issue.code)
  } else if (cause?.kind === 'conflict') {
    const pageNumbers = [
      ...new Set(cause.conflictingPageIds.map((pageId) => pageNumberOf(labels, pageId))),
    ]
    message =
      pageNumbers.length === 1
        ? translate(context, 'unreachableConflictSamePage', {
            question: questionLabel(cause.questionId),
          })
        : translate(context, 'unreachableConflict', {
            question: questionLabel(cause.questionId),
            pages: pageListMessage(context, pageNumbers),
          })
  } else if (cause?.kind === 'impossibleEmpty') {
    message = translate(context, 'unreachableImpossibleEmpty', {
      question: questionLabel(cause.questionId),
      page: labels.questions.get(cause.questionId)?.pageNumber ?? '',
    })
  } else if (cause?.kind === 'allOptionsExcluded') {
    message = translate(context, 'unreachableAllOptionsExcluded', {
      question: questionLabel(cause.questionId),
    })
  } else if (cause?.kind === 'blockedByPage') {
    const upstream = cause.blockingPageIds[0] ?? cause.rootPageIds[0]
    message =
      upstream === undefined
        ? translate(context, 'unreachablePage')
        : translate(context, 'unreachableBlockedBy', { page: pageNumberOf(labels, upstream) })
  } else if (issue.code === 'unreachablePage') {
    message = translate(context, 'unreachablePage')
  } else {
    // Codes reported by field validators never get here from the hooks or banner; keep the engine text.
    message = issue.message
  }
  return blockedPageCount > 0
    ? `${message} ${alsoBlocksMessage(context, blockedPageCount)}`
    : message
}

export type PageStatus =
  { kind: 'unreachable' } | { kind: 'blocked'; page: number | string } | { kind: 'incomplete' }

/** Short row badge text: `Unreachable`, `Blocked by Page 5` or `Incomplete`. */
export const pageStatusMessage = (context: TranslationContext, status: PageStatus): string =>
  status.kind === 'unreachable'
    ? translate(context, 'statusUnreachable')
    : status.kind === 'blocked'
      ? translate(context, 'statusBlockedBy', { page: status.page })
      : translate(context, 'statusIncomplete')

/** `Jump to Page 7` */
export const jumpToPageMessage = (context: TranslationContext, page: number | string): string =>
  translate(context, 'jumpToPage', { page })
