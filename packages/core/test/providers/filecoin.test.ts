import { describe, it } from 'node:test'
import { randomPrivateKey } from 'ox/Secp256k1'
import { MissingConfigError } from '../../src/errors.js'
import { walk } from '../../src/fs.js'
import { uploadToFilecoin } from '../../src/providers/ipfs/filecoin.js'
import { packCAR } from '../../src/utils/ipfs.js'

const [size, files] = await walk('./dist')
const car = await packCAR(files)

describe('Filecoin', () => {
  it('should not throw MissingConfigError when only providerAddress is specified', {
    timeout: 120_000,
  }, async () => {
    // This test verifies that when only providerAddress is specified,
    // we don't get a MissingConfigError for FILECOIN_SP_URL (it should be inferred).
    // Any other error is acceptable (random key has no USDfc, no real SP, etc.).
    try {
      await uploadToFilecoin({
        bytes: car.bytes,
        cid: car.rootCID.toString(),
        size,
        first: true,
        token: randomPrivateKey(),
        name: 'test.car',
        filecoinChain: 'mainnet',
        providerAddress: '0x0000000000000000000000000000000000000000',
      })
    } catch (error) {
      if (
        error instanceof MissingConfigError &&
        error.message.includes('FILECOIN_SP_URL')
      ) {
        throw new Error(
          'Test failed: Should not throw MissingConfigError for FILECOIN_SP_URL when providerAddress is specified',
        )
      }
      // Other errors are OK for this test
    }
  })
})
