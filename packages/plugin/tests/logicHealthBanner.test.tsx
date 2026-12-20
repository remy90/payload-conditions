// @vitest-environment jsdom
import type { FormState } from 'payload'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { translate, type TranslationKey } from '../src/translations/index.js'
import { brokenChain, formState, healthyForm, type FixturePage } from './formFixture.js'

const store = { fields: {} as FormState, listeners: new Set<() => void>() }
const setFields = (fields: FormState) => {
  act(() => {
    store.fields = fields
    store.listeners.forEach((listener) => listener())
  })
}

vi.mock('@payloadcms/ui', () => ({
  useFormFields: (selector: (state: [FormState]) => unknown) => {
    const subscribe = (listener: () => void) => {
      store.listeners.add(listener)
      return () => store.listeners.delete(listener)
    }
    return useSyncExternalStore(subscribe, () => selector([store.fields]))
  },
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      translate({}, key.split(':')[1] as TranslationKey, options),
  }),
}))

const { LogicHealthBanner } = await import('../src/condition/LogicHealthBanner.js')
const { diagnosticsStore } = await import('../src/condition/diagnostics.js')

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
  diagnosticsStore.reset()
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
      diagnosticsStore.subscribe(listener)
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
