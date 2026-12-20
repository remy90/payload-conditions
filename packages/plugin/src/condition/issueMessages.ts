import type { QuestionnaireIssue } from '@remy90/payload-conditions-engine'
import { translate, type TranslationContext, type TranslationKey } from '../translations/index.js'

/** Label lookups for reachability messages. Built once per document, keyed by stored ID. */
export type IssueLabels = {
  questions: ReadonlyMap<string, { label: string; pageNumber: number }>
  pages: ReadonlyMap<string, { pageNumber: number; title?: string }>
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

/**
 * The deterministic text for a reachability issue. Server errors and the admin UI both call
 * this, so their wording matches. `blockedPageCount` is the number of later pages this issue
 * blocks; when above zero the "Also blocks" suffix is appended.
 */
export const reachabilityMessage = (
  context: TranslationContext,
  issue: QuestionnaireIssue,
  labels: IssueLabels,
  blockedPageCount = 0,
): string => {
  const { cause } = issue
  const questionLabel = (questionId: string) => labels.questions.get(questionId)?.label ?? questionId
  let message: string
  if (issue.code !== 'unreachablePage') {
    message = translate(context, issue.code as TranslationKey)
  } else if (cause?.kind === 'conflict') {
    message = translate(context, 'unreachableConflict', {
      question: questionLabel(cause.questionId),
      pages: pageListMessage(
        context,
        cause.conflictingPageIds.map((pageId) => pageNumberOf(labels, pageId)),
      ),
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
  } else {
    message = translate(context, 'unreachablePage')
  }
  return blockedPageCount > 0
    ? `${message} ${alsoBlocksMessage(context, blockedPageCount)}`
    : message
}

export type PageStatus =
  | { kind: 'unreachable' }
  | { kind: 'blocked'; page: number | string }
  | { kind: 'incomplete' }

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
