import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { stringifyJson } from '../../src/utils/json.js'

describe('stringifyJson', () => {
  it('serializes bigints (e.g. a deposit result) instead of throwing', () => {
    const result = {
      depositTxHash: `0x${'ab'.repeat(32)}`,
      depositedAmount: 8_261_115_000_000_000_000n,
    }
    assert.throws(() => JSON.stringify(result), TypeError)
    assert.deepStrictEqual(JSON.parse(stringifyJson(result)), {
      depositTxHash: result.depositTxHash,
      depositedAmount: '8261115000000000000',
    })
  })
})
