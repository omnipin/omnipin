import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { filecoinCalibration, filecoinMainnet } from '../utils/constants.ts'
import { getApprovedSPs } from './getApprovedSPs.ts'

// The approved-SP registry is live state and keeps changing (mainnet gained
// SP 32, calibration dropped SP 5), so assert invariants and a long-lived
// anchor SP instead of pinning the exact set.
describe('getApprovedSPs', () => {
  it('should work on mainnet', async () => {
    const { providerIds, providerCount } = await getApprovedSPs({
      chain: filecoinMainnet,
    })
    assert.deepStrictEqual(providerCount, BigInt(providerIds.length))
    assert.ok(providerIds.length > 0)
    assert.ok(providerIds.includes(1n))
  })
  it('should work on testnet', async () => {
    const { providerIds, providerCount } = await getApprovedSPs({
      chain: filecoinCalibration,
    })
    assert.deepStrictEqual(providerCount, BigInt(providerIds.length))
    assert.ok(providerIds.length > 0)
    assert.ok(providerIds.includes(2n))
  })
})
