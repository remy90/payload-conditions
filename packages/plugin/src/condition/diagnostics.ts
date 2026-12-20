import {
  checkQuestionnaire,
  isUnaryOperator,
  operators,
  summarizeIssues,
  type QuestionnaireIssue,
} from '@remy90/payload-conditions-engine'
import {
  fromPayloadQuestionnaire,
  type StoredAnswer,
  type StoredPage,
  type StoredQuestionnaire,
} from '@remy90/payload-conditions-engine/payload'
import type { FormState } from 'payload'
import { rowCount, stringValue } from './formState.js'
import { rowString } from './formIndex.js'
import {
  cascadeCarriers,
  createIssueLabels,
  issueMessage,
  pageStatusMessage,
  type IssueLabels,
  type PageStatus,
} from './issueMessages.js'
import { translate, type TranslationContext } from '../translations/index.js'

/** The questionnaire's blocks field. The banner uses it to find page rows. */
export const blocksField = 'pages'
const debounceMs = 250

export type RootDiagnostic = {
  pageId: string
  pageNumber: number
  issue: QuestionnaireIssue
  /** Later pages this root blocks. Only the first root issue of a page carries them. */
  blockedPageIds: readonly string[]
}
export type IncompletePage = { pageId: string; pageNumber: number; count: number }
export type Diagnostics = {
  roots: readonly RootDiagnostic[]
  /** Unique pages blocked by any root. */
  blockedPageCount: number
  incomplete: readonly IncompletePage[]
  incompleteCount: number
  labels: IssueLabels
}

const boolean = (fields: FormState, path: string): boolean | undefined => {
  const value = fields[path]?.value
  return typeof value === 'boolean' ? value : undefined
}

const storedAnswer = (fields: FormState, question: string): StoredAnswer[] => {
  const type = rowString(fields, `${question}.answer`, 0, 'blockType')
  const block = `${question}.answer.0`
  if (type === 'yesNo')
    return [
      {
        blockType: 'yesNo',
        yesId: stringValue(fields, `${block}.yesId`),
        noId: stringValue(fields, `${block}.noId`),
      },
    ]
  if (type === 'choice') {
    const parent = `${block}.options`
    const options = []
    for (let row = 0; row < rowCount(fields, parent); row++)
      options.push({
        id: rowString(fields, parent, row, 'id'),
        label: stringValue(fields, `${parent}.${row}.label`),
      })
    return [{ blockType: 'choice', hasMany: boolean(fields, `${block}.hasMany`), options }]
  }
  return type === 'text' ? [{ blockType: 'text' }] : []
}

/**
 * Only the fields that change reachability or its messages. Typing in a page title or a text
 * placeholder leaves this unchanged, so those edits never trigger a check.
 */
const storedFromFormState = (fields: FormState): StoredQuestionnaire => {
  const pages: StoredPage[] = []
  for (let p = 0; p < rowCount(fields, blocksField); p++) {
    const page = `${blocksField}.${p}`
    const questions = []
    for (let q = 0; q < rowCount(fields, `${page}.questions`); q++) {
      const path = `${page}.questions.${q}`
      questions.push({
        id: rowString(fields, `${page}.questions`, q, 'id'),
        label: stringValue(fields, `${path}.label`),
        required: boolean(fields, `${path}.required`),
        answer: storedAnswer(fields, path),
      })
    }
    const conditionGroups = []
    for (let g = 0; g < rowCount(fields, `${page}.conditionGroups`); g++) {
      const group = `${page}.conditionGroups.${g}`
      const conditions = []
      for (let c = 0; c < rowCount(fields, `${group}.conditions`); c++) {
        const path = `${group}.conditions.${c}`
        conditions.push({
          id: rowString(fields, `${group}.conditions`, c, 'id'),
          questionId: stringValue(fields, `${path}.questionId`),
          operator: stringValue(fields, `${path}.operator`),
          answerId: stringValue(fields, `${path}.answerId`),
        })
      }
      conditionGroups.push({
        id: rowString(fields, `${page}.conditionGroups`, g, 'id'),
        match:
          stringValue(fields, `${group}.match`) === 'any' ? ('any' as const) : ('all' as const),
        conditions,
      })
    }
    pages.push({
      id: rowString(fields, blocksField, p, 'id'),
      blockType: 'page',
      skippable: boolean(fields, `${page}.skippable`),
      match: stringValue(fields, `${page}.match`) === 'any' ? 'any' : 'all',
      questions,
      conditionGroups,
    })
  }
  return { pages }
}

const fingerprints = new WeakMap<FormState, string>()

/** A string for `useFormFields`: it changes only when logic, IDs or message labels change. */
export const snapshotFingerprint = (fields: FormState): string => {
  const cached = fingerprints.get(fields)
  if (cached !== undefined) return cached
  const fingerprint = JSON.stringify(storedFromFormState(fields))
  fingerprints.set(fields, fingerprint)
  return fingerprint
}

const isIncomplete = (condition: {
  questionId?: unknown
  operator?: unknown
  answerId?: unknown
}): boolean => {
  const operator = operators.find((candidate) => candidate === condition.operator)
  return !condition.questionId || !operator || (!isUnaryOperator(operator) && !condition.answerId)
}

/**
 * A page status as a primitive string, so `Object.is` keeps unaffected rows from re-rendering.
 * `'ok' | 'root' | 'incomplete' | 'blocked:<root page number or id>'`
 */
const blockedPrefix = 'blocked:'
export const encodePageStatus = (status: PageStatus | undefined): string =>
  status === undefined
    ? 'ok'
    : status.kind === 'unreachable'
      ? 'root'
      : status.kind === 'incomplete'
        ? 'incomplete'
        : `${blockedPrefix}${status.page}`
export const decodePageStatus = (encoded: string): PageStatus | undefined => {
  if (encoded === 'root') return { kind: 'unreachable' }
  if (encoded === 'incomplete') return { kind: 'incomplete' }
  if (!encoded.startsWith(blockedPrefix)) return undefined
  const page = encoded.slice(blockedPrefix.length)
  return { kind: 'blocked', page: /^\d+$/.test(page) ? Number(page) : page }
}

const analyse = (
  stored: StoredQuestionnaire,
): { diagnostics: Diagnostics; statuses: Map<string, string> } => {
  const { labels, addPage, addQuestion } = createIssueLabels()
  const incomplete: IncompletePage[] = []
  for (const [index, block] of (stored.pages ?? []).entries()) {
    const page = block as StoredPage
    if (page.id == null) continue
    const pageId = String(page.id)
    addPage(pageId, index + 1)
    for (const question of page.questions ?? [])
      if (question.id != null)
        addQuestion(String(question.id), question.label ?? String(question.id), index + 1)
    let count = 0
    for (const group of page.conditionGroups ?? [])
      for (const condition of group.conditions ?? []) if (isIncomplete(condition)) count++
    if (count > 0) incomplete.push({ pageId, pageNumber: index + 1, count })
  }
  const incompletePageIds = new Set(incomplete.map(({ pageId }) => pageId))
  const { rootIssues, cascadesByRootPageId } = summarizeIssues(
    checkQuestionnaire(fromPayloadQuestionnaire(stored)),
  )
  const carriers = cascadeCarriers(rootIssues, cascadesByRootPageId)
  const roots: RootDiagnostic[] = []
  const blocked = new Set<string>()
  for (const issue of rootIssues) {
    if (issue.code !== 'unreachablePage' && issue.code !== 'contradiction') continue
    const pageId = issue.pageId
    // A page with an unfinished condition is reported as incomplete, not as a logic error.
    if (pageId === undefined || incompletePageIds.has(pageId)) continue
    const blockedPageIds = carriers.get(issue) ?? []
    for (const id of blockedPageIds) blocked.add(id)
    roots.push({
      pageId,
      pageNumber: labels.pages.get(pageId)?.pageNumber ?? 0,
      issue,
      blockedPageIds,
    })
  }
  // Later entries win: blocked, then incomplete, then root.
  const statuses = new Map<string, string>()
  for (const [rootId, downstream] of cascadesByRootPageId) {
    const page = labels.pages.get(rootId)?.pageNumber ?? rootId
    for (const id of downstream)
      if (!statuses.has(id)) statuses.set(id, encodePageStatus({ kind: 'blocked', page }))
  }
  for (const { pageId } of incomplete)
    statuses.set(pageId, encodePageStatus({ kind: 'incomplete' }))
  for (const { pageId } of roots) statuses.set(pageId, encodePageStatus({ kind: 'unreachable' }))
  return {
    diagnostics: {
      roots,
      blockedPageCount: blocked.size,
      incomplete,
      incompleteCount: incomplete.reduce((total, { count }) => total + count, 0),
      labels,
    },
    statuses,
  }
}

export type DiagnosticsStore = ReturnType<typeof createDiagnosticsStore>

/**
 * One store per form. The banner feeds it fingerprints. Row labels read a per-page status
 * string (see `encodePageStatus`).
 */
export const createDiagnosticsStore = () => {
  const listeners = new Set<() => void>()
  let applied: string | undefined
  let pending: string | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let diagnostics: Diagnostics | undefined
  let statuses = new Map<string, string>()

  const clearTimer = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    pending = undefined
  }
  const apply = (fingerprint: string) => {
    applied = fingerprint
    ;({ diagnostics, statuses } = analyse(JSON.parse(fingerprint) as StoredQuestionnaire))
    listeners.forEach((listener) => listener())
  }

  return {
    /** The first snapshot is checked at once. Later ones wait for 250 ms of quiet. */
    setSnapshot(fingerprint: string) {
      if (fingerprint === applied) return clearTimer()
      if (fingerprint === pending) return
      if (applied === undefined && timer === undefined) return apply(fingerprint)
      if (timer !== undefined) clearTimeout(timer)
      pending = fingerprint
      timer = setTimeout(() => {
        timer = undefined
        pending = undefined
        apply(fingerprint)
      }, debounceMs)
    },
    reset() {
      clearTimer()
      applied = undefined
      diagnostics = undefined
      statuses = new Map()
      listeners.forEach((listener) => listener())
    },
    getDiagnostics: () => diagnostics,
    /** The encoded status of a page. See `encodePageStatus`. */
    pageStatus: (pageId: string | undefined): string =>
      pageId === undefined ? 'ok' : (statuses.get(pageId) ?? 'ok'),
    /** The tooltip text for a page's status pill. `''` when the page is healthy. */
    pageTooltip(context: TranslationContext, pageId: string | undefined): string {
      const status = decodePageStatus(this.pageStatus(pageId))
      if (!diagnostics || pageId === undefined || !status) return ''
      if (status.kind === 'unreachable') {
        const root = diagnostics.roots.find((candidate) => candidate.pageId === pageId)
        return root
          ? issueMessage(context, root.issue, diagnostics.labels, root.blockedPageIds.length)
          : ''
      }
      if (status.kind === 'incomplete') {
        const count = diagnostics.incomplete.find((page) => page.pageId === pageId)?.count ?? 0
        return translate(context, 'incompleteConditionCount', { count })
      }
      return pageStatusMessage(context, status)
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

const stores = new WeakMap<object, DiagnosticsStore>()

/**
 * The store for one form, found through the form's field dispatch function. Payload keeps that
 * function stable for the life of a form, and a document drawer has its own. The banner and the
 * row labels are siblings in the tree, so they meet through this key and not through a provider.
 */
export const diagnosticsStoreFor = (formKey: object): DiagnosticsStore => {
  let store = stores.get(formKey)
  if (!store) {
    store = createDiagnosticsStore()
    stores.set(formKey, store)
  }
  return store
}
