// @vitest-environment jsdom
import type { FormState } from 'payload'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createContext, use, useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { translate, type TranslationKey } from '../src/translations/index.js'
import { brokenChain, formState, healthyForm, type FixturePage } from './formFixture.js'

type TestForm = { fields: FormState; listeners: Set<() => void>; dispatch: object }
const newForm = (): TestForm => ({ fields: {}, listeners: new Set(), dispatch: {} })
const store = newForm()
const TestFormContext = createContext(store)
const setFields = (fields: FormState) => {
  act(() => {
    store.fields = fields
    store.listeners.forEach((listener) => listener())
  })
}

vi.mock('@payloadcms/ui', () => ({
  useFormFields: (selector: (state: [FormState, object]) => unknown) => {
    const form = use(TestFormContext)
    const subscribe = (listener: () => void) => {
      form.listeners.add(listener)
      return () => form.listeners.delete(listener)
    }
    return useSyncExternalStore(subscribe, () => selector([form.fields, form.dispatch]))
  },
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      translate({}, key.split(':')[1] as TranslationKey, options),
  }),
}))

const { LogicHealthBanner } = await import('../src/condition/LogicHealthBanner.js')
const { diagnosticsStoreFor } = await import('../src/condition/diagnostics.js')
const { issueErrors } = await import('../src/hooks/issueErrors.js')
const { checkQuestionnaire } = await import('@remy90/payload-conditions-engine')
const { fromPayloadQuestionnaire } = await import('@remy90/payload-conditions-engine/payload')

const manyBlocked = (): FixturePage[] => {
  const pages = brokenChain()
  for (let i = 5; i <= 22; i++)
    pages.push({
      id: `p${i}`,
      questions: [{ id: `q${i}`, label: `Q${i}` }],
      groups: [
        {
          id: `g${i}`,
          conditions: [{ id: `c${i}`, questionId: 'q2', operator: 'equals', answerId: 'q2-yes' }],
        },
      ],
    })
  return pages
}

beforeEach(() => {
  store.listeners.clear()
  store.fields = {}
})
afterEach(() => {
  cleanup()
  diagnosticsStoreFor(store.dispatch).reset()
  document.body.innerHTML = ''
})

describe('LogicHealthBanner', () => {
  it('renders nothing for a healthy questionnaire', () => {
    store.fields = formState(healthyForm())
    const { container } = render(<LogicHealthBanner />)
    expect(container.innerHTML).toBe('')
  })

  it('summarises one root issue with its cascade, not one item per page', () => {
    store.fields = formState(manyBlocked())
    render(<LogicHealthBanner />)
    expect(
      screen.getByRole('button', { name: /⚠️ 1 logic issue \(blocking 20 other pages\)/ }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /logic issue/ }))
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(items[0].textContent).toContain('Also blocks 20 later pages.')
    expect(items[0].textContent).toContain('These conditions cannot all match.')
  })

  it('counts untouched condition rows as incomplete', () => {
    const pages = healthyForm()
    pages[1].groups!.push({ id: 'g-new', conditions: [{ id: 'c-new' }, { id: 'c-new2' }] })
    store.fields = formState(pages)
    render(<LogicHealthBanner />)
    expect(screen.getByRole('button', { name: '⚠️ 2 incomplete conditions' })).toBeTruthy()
  })

  it('joins logic issues and incomplete conditions in one header', () => {
    const pages = brokenChain()
    pages[3].groups!.push({ id: 'g-new', conditions: [{ id: 'c-new' }] })
    store.fields = formState(pages)
    render(<LogicHealthBanner />)
    expect(
      screen.getByRole('button', {
        name: '⚠️ 1 logic issue (blocking 2 other pages) · 1 incomplete condition',
      }),
    ).toBeTruthy()
  })

  it('stays collapsed until the header is clicked', () => {
    store.fields = formState(brokenChain())
    render(<LogicHealthBanner />)
    const header = screen.getByRole('button', { name: /logic issue/ })
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(header.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(header)
    expect(header.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('jumps to the page row: scrolls it into view and focuses its toggle', () => {
    const row = document.createElement('div')
    row.id = 'pages-row-1'
    const toggle = document.createElement('button')
    row.append(toggle)
    row.scrollIntoView = vi.fn()
    document.body.append(row)
    store.fields = formState(brokenChain())
    render(<LogicHealthBanner />)
    fireEvent.click(screen.getByRole('button', { name: /logic issue/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Jump to Page 2' }))
    expect(row.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    expect(document.activeElement).toBe(toggle)
  })

  it('does nothing when the page row is not in the DOM', () => {
    store.fields = formState(brokenChain())
    render(<LogicHealthBanner />)
    fireEvent.click(screen.getByRole('button', { name: /logic issue/ }))
    expect(() =>
      fireEvent.click(screen.getByRole('button', { name: 'Jump to Page 2' })),
    ).not.toThrow()
  })

  it('updates after the debounce when the form gets fixed, then renders nothing', () => {
    vi.useFakeTimers()
    try {
      store.fields = formState(brokenChain())
      const { container } = render(<LogicHealthBanner />)
      expect(container.innerHTML).not.toBe('')
      setFields(formState(healthyForm()))
      expect(container.innerHTML).not.toBe('')
      act(() => void vi.advanceTimersByTime(250))
      expect(container.innerHTML).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not re-check when only a page title changes', () => {
    vi.useFakeTimers()
    try {
      store.fields = formState(brokenChain())
      render(<LogicHealthBanner />)
      const listener = vi.fn()
      diagnosticsStoreFor(store.dispatch).subscribe(listener)
      const typed = brokenChain()
      typed[0].title = 'Typed'
      setFields(formState(typed, 'Renamed'))
      act(() => void vi.advanceTimersByTime(1000))
      expect(listener).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

const toStored = (pages: FixturePage[]) => ({
  pages: pages.map((page) => ({
    id: page.id,
    blockType: 'page' as const,
    match: page.match ?? 'all',
    questions: (page.questions ?? []).map((question) => ({
      id: question.id,
      label: question.label,
      required: true,
      answer: [
        { blockType: 'yesNo' as const, yesId: `${question.id}-yes`, noId: `${question.id}-no` },
      ],
    })),
    conditionGroups: (page.groups ?? []).map((group) => ({
      id: group.id,
      match: group.match ?? 'all',
      conditions: group.conditions,
    })),
  })),
})

/** Page 2 matches 'any' with a contradictory 'all' group, so its cause is a conflict. */
const anyPageWithContradictoryGroup = (): FixturePage[] => {
  const pages = brokenChain()
  pages[1].match = 'any'
  return pages
}

describe('cascade suffix', () => {
  it('appears once per root page, on the unreachablePage error, in the server errors and the banner', () => {
    const pages = anyPageWithContradictoryGroup()
    const suffix = 'Also blocks 2 later pages.'
    const issues = checkQuestionnaire(fromPayloadQuestionnaire(toStored(pages) as never))
    expect(issues.map((issue) => issue.code)).toContain('contradiction')
    const errors = issueErrors(toStored(pages) as never, issues)
    const suffixed = errors.filter((error) => error.message.includes(suffix))
    expect(suffixed).toHaveLength(1)
    expect(suffixed[0].path).toBe('pages.1.conditionGroups')

    store.fields = formState(pages)
    render(<LogicHealthBanner />)
    fireEvent.click(screen.getByRole('button', { name: /logic issue/ }))
    const bannerItems = screen
      .getAllByRole('listitem')
      .filter((item) => item.textContent?.includes(suffix))
    expect(bannerItems).toHaveLength(1)
    expect(bannerItems[0].textContent).toContain('Conflicts on')
  })

  it('lists the first two blocked pages and how many more', () => {
    store.fields = formState(manyBlocked())
    render(<LogicHealthBanner />)
    fireEvent.click(screen.getByRole('button', { name: /logic issue/ }))
    expect(screen.getAllByRole('listitem')[0].textContent).toContain(
      'Blocks Page 3, Page 4, +18 more',
    )
  })
})

describe('forms do not share diagnostics', () => {
  it('keeps one store per form', () => {
    const first = newForm()
    const second = newForm()
    expect(diagnosticsStoreFor(first.dispatch)).toBe(diagnosticsStoreFor(first.dispatch))
    expect(diagnosticsStoreFor(first.dispatch)).not.toBe(diagnosticsStoreFor(second.dispatch))
  })

  it('renders a banner for each form from its own fields', () => {
    const broken = newForm()
    broken.fields = formState(brokenChain())
    const healthy = newForm()
    healthy.fields = formState(healthyForm())
    const view = render(
      <>
        <TestFormContext value={broken}>
          <div data-testid="broken">
            <LogicHealthBanner />
          </div>
        </TestFormContext>
        <TestFormContext value={healthy}>
          <div data-testid="healthy">
            <LogicHealthBanner />
          </div>
        </TestFormContext>
      </>,
    )
    expect(view.getByTestId('broken').innerHTML).not.toBe('')
    expect(view.getByTestId('healthy').innerHTML).toBe('')
    expect(diagnosticsStoreFor(healthy.dispatch).pageStatus('p2')).toBe('ok')
    expect(diagnosticsStoreFor(broken.dispatch).pageStatus('p2')).toBe('root')
  })
})
