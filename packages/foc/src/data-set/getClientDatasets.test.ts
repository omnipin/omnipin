import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { filecoinMainnet } from '../utils/constants.ts'
import { getClientDataSets } from './getClientDatasets.ts'

describe('getClientDatasets', () => {
  it('should list client data sets for an Ethereum address', async () => {
    const datasets = await getClientDataSets({
      chain: filecoinMainnet,
      address: '0x7D3F0Ca48194490D7C8B60feA6225e817eC52AA9',
    })

    // The address keeps accruing data sets on-chain and the view drops
    // settled ones from the list (data set 9 used to be asserted here until
    // it was terminated), so assert that a known-stable live entry is
    // present rather than pinning the full list.
    const expected = [
      {
        pdpRailId: 3206n,
        cacheMissRailId: 0n,
        cdnRailId: 0n,
        payer: '0x7D3F0Ca48194490D7C8B60feA6225e817eC52AA9',
        payee: '0x5383C2F8C0d13e5AA74634bD214DED6C9E1fc01B',
        serviceProvider: '0x32c90c26bCA6eD3945De9b29BA4e19D38314D618',
        commissionBps: 0n,
        clientDataSetId: 79945734n,
        pdpEndEpoch: 0n,
        providerId: 1n,
        pendingOneTimePayments: 0n,
        lifecycleReserveBalance: 0n,
        dataSetId: 476n,
      },
    ]

    for (const want of expected) {
      const match = datasets.find((ds) => ds.dataSetId === want.dataSetId)
      assert.deepStrictEqual(match, want)
    }

    // Decoding sanity for every returned tuple: a sheared ABI turns payers
    // into zero addresses and IDs into garbage words.
    assert.ok(datasets.length > 0)
    for (const ds of datasets) {
      assert.deepStrictEqual(
        ds.payer,
        '0x7D3F0Ca48194490D7C8B60feA6225e817eC52AA9',
      )
      assert.strictEqual(ds.dataSetId < 2n ** 64n, true)
    }
  })
})
