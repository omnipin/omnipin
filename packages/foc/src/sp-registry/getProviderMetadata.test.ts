import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { filecoinMainnet } from '../utils/constants.ts'

import { getProviderMetadata } from './getProviderMetadata.ts'

describe('getProviderMetadata', () => {
  it('should return a random provider ID from a list of approved SPs', async () => {
    const provider = await getProviderMetadata({
      chain: filecoinMainnet,
      providerId: 1n,
    })

    assert.deepStrictEqual(provider, {
      address: '0x5383C2F8C0d13e5AA74634bD214DED6C9E1fc01B',
      serviceURL: 'https://main.ezpdpz.net',
    })
  })
})
