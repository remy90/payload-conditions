import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const engine = vi.hoisted(() => ({ checks: 0 }))
vi.mock('@remy90/payload-conditions-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@remy90/payload-conditions-engine')>()
  return {
    ...actual,
    checkQuestionnaire: (...args: Parameters<typeof actual.checkQuestionnaire>) => {
      engine.checks++
      return actual.checkQuestionnaire(...args)
    },
  }
})

const { createDiagnosticsStore, decodePageStatus, encodePageStatus, snapshotFingerprint } =
  await import('../src/condition/diagnostics.js')
const { brokenChain, formState, healthyForm } = await import('./formFixture.js')
const { pageStatusMessage } = await import('../src/condition/issueMessages.js')
import type { FixturePage } from './formFixture.js'

const incomplete = (): FixturePage[] => {
  const pages = healthyForm()
  pages[1].groups!.push({ id: 'g-new', conditions: [{ id: 'c-new' }, { id: 'c-new2' }] })
  return pages
}

beforeEach(() => {
  vi.useFakeTimers()
  engine.checks = 0
})
afterEach(() => vi.useRealTimers())

describe('snapshotFingerprint', () => {
  it('ignores edits that cannot change logic or messages', () => {
    const before = healthyForm()
    before[0].questions!.push({ id: 'qt', label: 'Notes', type: 'text', placeholder: 'a' })
    const after = structuredClone(before)
    after[0].questions![1].placeholder = 'ab'
    after[1].title = 'Typed a page title'
    expect(snapshotFingerprint(formState(after, 'Renamed'))).toBe(
      snapshotFingerprint(formState(before)),
    )
  })

  it.each([
    [
      'a condition answer',
      (pages: FixturePage[]) => (pages[1].groups![0].conditions[0].answerId = 'q1-no'),
    ],
    [
      'a question label used in messages',
      (pages: FixturePage[]) => (pages[0].questions![0].label = 'Kids?'),
    ],
    ['the page skippable flag', (pages: FixturePage[]) => (pages[0].skippable = true)],
    ['a new page', (pages: FixturePage[]) => pages.push({ id: 'p9' })],
  ])('changes when %s changes', (_name, edit) => {
    const pages = healthyForm()
    const before = snapshotFingerprint(formState(pages))
    edit(pages)
    expect(snapshotFingerprint(formState(pages))).not.toBe(before)
  })

  it('is cached per form state object', () => {
    const fields = formState(healthyForm())
    expect(snapshotFingerprint(fields)).toBe(snapshotFingerprint(fields))
  })
})

describe('diagnostics store', () => {
  it('reports a healthy form as ok everywhere', () => {
    const store = createDiagnosticsStore()
    store.setSnapshot(snapshotFingerprint(formState(healthyForm())))
    expect(store.getDiagnostics()).toMatchObject({ roots: [], incomplete: [], incompleteCount: 0 })
    expect(store.pageStatus('p2')).toBe('ok')
    expect(store.pageStatus('unknown')).toBe('ok')
  })

  it('runs the first check at once and debounces later ones by 250 ms', () => {
    const store = createDiagnosticsStore()
    store.setSnapshot(snapshotFingerprint(formState(healthyForm())))
    expect(engine.checks).toBe(1)
    const listener = vi.fn()
    store.subscribe(listener)
    store.setSnapshot(snapshotFingerprint(formState(brokenChain())))
    vi.advanceTimersByTime(249)
    expect(engine.checks).toBe(1)
    expect(store.pageStatus('p2')).toBe('ok')
    vi.advanceTimersByTime(1)
    expect(engine.checks).toBe(2)
    expect(store.pageStatus('p2')).toBe('root')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('checks once for a burst of edits and keeps only the last', () => {
    const store = createDiagnosticsStore()
    store.setSnapshot(snapshotFingerprint(formState(healthyForm())))
    const pages = brokenChain()
    for (let i = 0; i < 5; i++) {
      pages[0].questions![0].label = `Children ${i}?`
      store.setSnapshot(snapshotFingerprint(formState(pages)))
      vi.advanceTimersByTime(100)
    }
    vi.advanceTimersByTime(250)
    expect(engine.checks).toBe(2)
  })

  it('does not check again for an identical snapshot', () => {
    const store = createDiagnosticsStore()
    const fingerprint = snapshotFingerprint(formState(brokenChain()))
    store.setSnapshot(fingerprint)
    store.setSnapshot(fingerprint)
    vi.advanceTimersByTime(1000)
    expect(engine.checks).toBe(1)
  })

  it('drops a pending check when the form returns to the applied snapshot', () => {
    const store = createDiagnosticsStore()
    const healthy = snapshotFingerprint(formState(healthyForm()))
    store.setSnapshot(healthy)
    store.setSnapshot(snapshotFingerprint(formState(brokenChain())))
    store.setSnapshot(healthy)
    vi.advanceTimersByTime(1000)
    expect(engine.checks).toBe(1)
  })

  it('shows one root with its cascade, matching summarizeIssues', () => {
    const store = createDiagnosticsStore()
    store.setSnapshot(snapshotFingerprint(formState(brokenChain())))
    const diagnostics = store.getDiagnostics()!
    expect(diagnostics.roots).toHaveLength(1)
    expect(diagnostics.roots[0]).toMatchObject({
      pageId: 'p2',
      pageNumber: 2,
      blockedPageIds: ['p3', 'p4'],
    })
    expect(diagnostics.roots[0].issue.code).toBe('contradiction')
    expect(diagnostics.blockedPageCount).toBe(2)
    expect(store.pageStatus('p2')).toBe('root')
    expect(store.pageStatus('p3')).toBe('blocked:2')
    expect(store.pageStatus('p4')).toBe('blocked:2')
    expect(store.pageStatus('p1')).toBe('ok')
  })

  it('counts untouched condition rows per page and marks the page incomplete', () => {
    const store = createDiagnosticsStore()
    store.setSnapshot(snapshotFingerprint(formState(incomplete())))
    const diagnostics = store.getDiagnostics()!
    expect(diagnostics.incompleteCount).toBe(2)
    expect(diagnostics.incomplete).toEqual([{ pageId: 'p2', pageNumber: 2, count: 2 }])
    expect(store.pageStatus('p2')).toBe('incomplete')
  })

  it('treats a unary operator without an answer as complete', () => {
    const store = createDiagnosticsStore()
    const pages = healthyForm()
    pages[1].groups![0].conditions[0] = { id: 'c', questionId: 'q1', operator: 'is_answered' }
    store.setSnapshot(snapshotFingerprint(formState(pages)))
    expect(store.getDiagnostics()!.incompleteCount).toBe(0)
  })

  it('does not call an incomplete page unreachable, but still shows what it blocks', () => {
    const store = createDiagnosticsStore()
    const pages = brokenChain()
    pages[1].groups![0].conditions.push({ id: 'c2c' })
    store.setSnapshot(snapshotFingerprint(formState(pages)))
    const diagnostics = store.getDiagnostics()!
    expect(diagnostics.roots).toEqual([])
    expect(store.pageStatus('p2')).toBe('incomplete')
    expect(store.pageStatus('p3')).toBe('blocked:2')
  })

  it('reports the exact condition for an impossible is_empty', () => {
    const store = createDiagnosticsStore()
    const pages = healthyForm()
    pages[1].groups![0].conditions[0].operator = 'is_empty'
    store.setSnapshot(snapshotFingerprint(formState(pages)))
    const [root] = store.getDiagnostics()!.roots
    expect(root.issue.cause?.kind).toBe('impossibleEmpty')
    expect(root).toMatchObject({ pageId: 'p2', blockedPageIds: ['p3'] })
  })

  it('reset clears results and cancels a pending check', () => {
    const store = createDiagnosticsStore()
    store.setSnapshot(snapshotFingerprint(formState(healthyForm())))
    store.setSnapshot(snapshotFingerprint(formState(brokenChain())))
    store.reset()
    vi.advanceTimersByTime(1000)
    expect(engine.checks).toBe(1)
    expect(store.getDiagnostics()).toBeUndefined()
  })
})

describe('page status encoding', () => {
  it.each([
    [{ kind: 'unreachable' as const }, 'root'],
    [{ kind: 'incomplete' as const }, 'incomplete'],
    [{ kind: 'blocked' as const, page: 5 }, 'blocked:5'],
    [{ kind: 'blocked' as const, page: 'p-gone' }, 'blocked:p-gone'],
  ])('round-trips %j', (status, encoded) => {
    expect(encodePageStatus(status)).toBe(encoded)
    expect(decodePageStatus(encoded)).toEqual(status)
  })

  it('treats ok and unknown text as healthy', () => {
    expect(encodePageStatus(undefined)).toBe('ok')
    expect(decodePageStatus('ok')).toBeUndefined()
  })

  it('never renders Page NaN when the root page has no number', () => {
    const text = pageStatusMessage({}, decodePageStatus('blocked:p-gone')!)
    expect(text).toBe('Blocked by Page p-gone')
  })
})
