import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { randomInt } from './randomInt.ts'

describe('randomInt', () => {
  it('stays within [0, max)', () => {
    for (const max of [1, 2, 7, 1000, 10 ** 8, 2 ** 32]) {
      for (let i = 0; i < 100; i++) {
        const n = randomInt(max)
        assert.strictEqual(Number.isInteger(n), true)
        assert.ok(n >= 0)
        assert.ok(n < max)
      }
    }
  })
  it('covers the whole range', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 1000; i++) seen.add(randomInt(4))
    assert.deepStrictEqual([...seen].sort(), [0, 1, 2, 3])
  })
  it('throws on invalid max', () => {
    for (const max of [0, -1, 1.5, 2 ** 32 + 1, Number.NaN]) {
      assert.throws(() => randomInt(max), RangeError)
    }
  })
})
