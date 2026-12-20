import type { FormState } from 'payload'
import { describe, expect, it } from 'vitest'
import { formIndex } from '../src/condition/formIndex.js'
import {
  dependentPagesFrom,
  pageDependentsFingerprint,
  questionDependentsFingerprint,
} from '../src/condition/selectors.js'

const condition = (page: number, group: number, row: number, questionId: string): FormState => ({
  [`pages.${page}.conditionGroups.${group}.conditions.${row}.questionId`]: { value: questionId },
  [`pages.${page}.conditionGroups.${group}.conditions.${row}.operator`]: { value: 'is_answered' },
})

const form = (): FormState => ({
  pages: { rows: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }, { id: 'p4' }], value: 4 },
  'pages.0.questions': { rows: [{ id: 'q1' }, { id: 'q2' }], value: 2 },
  'pages.0.questions.0.id': { value: 'q1' },
  'pages.0.questions.1.id': { value: 'q2' },
  'pages.1.questions': { rows: [{ id: 'q3' }], value: 1 },
  'pages.1.questions.0.id': { value: 'q3' },
  // Page 4 depends on q1 twice and on q2. Page 2 depends on q1. Page 3 depends on q3.
  ...condition(3, 0, 0, 'q1'),
  ...condition(3, 1, 0, 'q1'),
  ...condition(3, 1, 1, 'q2'),
  ...condition(1, 0, 0, 'q1'),
  ...condition(2, 0, 0, 'q3'),
})

describe('dependentsByQuestionId', () => {
  it('lists each referencing page once, in ascending order', () => {
    const { dependentsByQuestionId } = formIndex(form())
    expect(dependentsByQuestionId.get('q1')).toEqual([1, 3])
    expect(dependentsByQuestionId.get('q2')).toEqual([3])
    expect(dependentsByQuestionId.get('q3')).toEqual([2])
    expect(dependentsByQuestionId.has('unused')).toBe(false)
  })

  it('is cached per form snapshot', () => {
    const fields = form()
    expect(formIndex(fields).dependentsByQuestionId).toBe(formIndex(fields).dependentsByQuestionId)
  })

  it('ignores conditions with no question picked', () => {
    const fields = { ...form(), ...condition(2, 1, 0, '') }
    expect([...formIndex(fields).dependentsByQuestionId.keys()].sort()).toEqual(['q1', 'q2', 'q3'])
  })
})

describe('dependents fingerprints', () => {
  it('returns the 0-based referencing pages of one question', () => {
    expect(questionDependentsFingerprint(form(), 'q1')).toBe('1,3')
    expect(questionDependentsFingerprint(form(), 'nope')).toBe('')
    expect(dependentPagesFrom('1,3')).toEqual([1, 3])
    expect(dependentPagesFrom('')).toEqual([])
  })

  it('merges the dependents of every question on a page', () => {
    expect(pageDependentsFingerprint(form(), 'pages.0')).toBe('1,3')
    expect(pageDependentsFingerprint(form(), 'pages.1')).toBe('2')
    expect(pageDependentsFingerprint(form(), 'pages.2')).toBe('')
  })

  it('does not change when an unrelated field changes', () => {
    const before = form()
    const after = {
      ...before,
      title: { value: 'New' },
      'pages.0.questions.0.label': { value: 'x' },
    }
    expect(questionDependentsFingerprint(after, 'q1')).toBe(
      questionDependentsFingerprint(before, 'q1'),
    )
    expect(pageDependentsFingerprint(after, 'pages.0')).toBe(
      pageDependentsFingerprint(before, 'pages.0'),
    )
  })

  it('changes when a condition starts referencing the question', () => {
    const fields = { ...form(), ...condition(2, 1, 0, 'q2') }
    expect(questionDependentsFingerprint(fields, 'q2')).toBe('2,3')
  })
})
