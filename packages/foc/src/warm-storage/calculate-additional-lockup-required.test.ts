import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import {
  CREATE_DATA_SET_FEE,
  LIFECYCLE_RESERVE_TARGET,
  LOCKUP_PERIOD,
  TIME_CONSTANTS,
} from '../utils/constants.ts'
import { calculateAdditionalLockupRequired } from './calculate-additional-lockup-required.ts'

describe('calculateAdditionalLockupRequired', () => {
  const baseRate = {
    storagePerTibPerMonth: 2_500_000_000_000_000_000n,
    datasetFeePerMonth: 24_000_000_000_000_000n,
    epochsPerMonth: TIME_CONSTANTS.EPOCHS_PER_MONTH,
  }

  it('includes lifecycle reserve + creation fee for new datasets', () => {
    const out = calculateAdditionalLockupRequired({
      ...baseRate,
      dataSize: 1n << 30n, // 1 GiB
      currentDataSetSize: 0n,
      isNewDataSet: true,
    })
    assert.strictEqual(out.lifecycleReserve, LIFECYCLE_RESERVE_TARGET)
    assert.strictEqual(out.createDataSetFee, CREATE_DATA_SET_FEE)
    assert.strictEqual(
      out.rateLockupDelta,
      out.rateDeltaPerEpoch * LOCKUP_PERIOD,
    )
    assert.strictEqual(
      out.total,
      out.rateLockupDelta + LIFECYCLE_RESERVE_TARGET + CREATE_DATA_SET_FEE,
    )
    assert.strictEqual(out.rateDeltaPerEpoch > 0n, true)
  })

  it('uses rate-delta math with no fixed fees for additions', () => {
    const out = calculateAdditionalLockupRequired({
      ...baseRate,
      dataSize: 1n << 40n, // 1 TiB
      currentDataSetSize: 1n << 40n, // 1 TiB existing
      isNewDataSet: false,
    })
    // No lifecycle reserve or creation fee on adds.
    assert.strictEqual(out.lifecycleReserve, 0n)
    assert.strictEqual(out.createDataSetFee, 0n)
    assert.strictEqual(out.total, out.rateLockupDelta)
    assert.strictEqual(out.rateDeltaPerEpoch > 0n, true)
  })

  it('the flat dataset fee does not change the delta when adding to a dataset', () => {
    // The flat datasetFeePerMonth term cancels in (new - current) for an
    // existing non-empty dataset, so the delta is purely size-proportional.
    const out = calculateAdditionalLockupRequired({
      ...baseRate,
      dataSize: 1n << 40n,
      currentDataSetSize: 1n << 40n,
      isNewDataSet: false,
    })
    const sizeOnlyDelta =
      (baseRate.storagePerTibPerMonth * (1n << 40n)) /
      ((1n << 40n) * baseRate.epochsPerMonth)
    assert.strictEqual(out.rateDeltaPerEpoch, sizeOnlyDelta)
  })

  it('honors custom lifecycle reserve / creation fee overrides', () => {
    const out = calculateAdditionalLockupRequired({
      ...baseRate,
      dataSize: 1n << 30n,
      currentDataSetSize: 0n,
      isNewDataSet: true,
      lifecycleReserveTarget: 1n,
      createDataSetFee: 2n,
    })
    assert.strictEqual(out.lifecycleReserve, 1n)
    assert.strictEqual(out.createDataSetFee, 2n)
    assert.strictEqual(out.total, out.rateLockupDelta + 3n)
  })
})
