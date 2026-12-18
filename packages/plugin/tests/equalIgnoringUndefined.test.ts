import { describe, expect, it } from 'vitest'
import { equalIgnoringUndefined } from '../src/hooks/equalIgnoringUndefined.js'

describe('equalIgnoringUndefined', () => {
  it.each([
    [{ a: 1, b: undefined }, { a: 1 }, true],
    [{ a: 1 }, { a: 1, b: undefined }, true],
    [{ a: [{ b: undefined, c: 2 }] }, { a: [{ c: 2 }] }, true],
    [{ a: 1 }, { a: 2 }, false],
    [{ a: 1 }, { a: 1, b: null }, false],
    [{ a: 1, b: 0 }, { a: 1 }, false],
    [[1, 2], [1, 2, undefined], false],
    [[1, 2], { 0: 1, 1: 2 }, false],
    [null, {}, false],
    [{ a: null }, { a: undefined }, false],
    [NaN, NaN, true],
  ])('compares %j with %j', (a, b, expected) => {
    expect(equalIgnoringUndefined(a, b)).toBe(expected)
  })
})
