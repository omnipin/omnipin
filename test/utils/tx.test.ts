import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import * as Provider from 'ox/Provider'
import { fromHttp } from 'ox/RpcTransport'
import * as TxEnvelopeEip1559 from 'ox/TxEnvelopeEip1559'
import { getBalance, sendTransaction } from '../../src/utils/tx.js'

// A mock Provider that serves a fixed `eth_estimateGas` result and records the
// serialized transaction that `sendTransaction` broadcasts, so tests can assert
// on the gas limit that was actually signed.
const makeProvider = ({ estimatedGas }: { estimatedGas: bigint }) => {
  let broadcasted: TxEnvelopeEip1559.Serialized | undefined
  const provider = {
    request: async (args: {
      method: string
      params?: readonly unknown[]
    }): Promise<unknown> => {
      switch (args.method) {
        case 'eth_estimateGas':
          return `0x${estimatedGas.toString(16)}`
        case 'eth_getTransactionCount':
          return '0x0'
        case 'eth_getBlockByNumber':
          return { baseFeePerGas: `0x${(100n * 10n ** 9n).toString(16)}` }
        case 'eth_maxPriorityFeePerGas':
          return `0x${(2n * 10n ** 9n).toString(16)}`
        case 'eth_sendRawTransaction':
          broadcasted = args.params?.[0] as TxEnvelopeEip1559.Serialized
          return `0x${'ab'.repeat(32)}` as `0x${string}`
        default:
          throw new Error(`unexpected method ${args.method}`)
      }
    },
  } as unknown as Provider.Provider

  return {
    provider,
    getBroadcasted: () => {
      if (!broadcasted) throw new Error('no transaction was broadcast')
      return broadcasted
    },
  }
}

const SIGNER: `0x${string}` = `0x${'11'.repeat(20)}`
const TO: `0x${string}` = `0x${'22'.repeat(20)}`
const DATA = '0x1234'

describe('tx utils', () => {
  describe('getBalance', () => {
    it('returns a positive bigint for vitalik.eth on Ethereum mainnet', {
      timeout: 15_000,
    }, async () => {
      const provider = Provider.from(
        fromHttp('https://ethereum-rpc.publicnode.com'),
      )
      // vitalik.eth — a stable, well-known EOA whose balance has been
      // non-zero for years. An EOA also avoids relying on contract
      // accounts which may be selfdestructed.
      const balance = await getBalance({
        provider,
        address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      })

      assert.strictEqual(typeof balance, 'bigint')
      assert.ok(balance > 0n, `expected positive balance, got ${balance}`)
    })
  })

  describe('sendTransaction', () => {
    it('uses the estimated gas limit unchanged when no buffer is given', async () => {
      const estimatedGas = 55_094n
      const { provider, getBroadcasted } = makeProvider({ estimatedGas })

      await sendTransaction({
        provider,
        chainId: 1,
        privateKey: `0x${'12'.repeat(32)}` as `0x${string}`,
        to: TO,
        data: DATA,
        from: SIGNER,
      })

      const tx = TxEnvelopeEip1559.from(getBroadcasted())
      assert.strictEqual(tx.gas, estimatedGas)
    })

    it('adds the gas buffer on top of the estimate', async () => {
      const estimatedGas = 55_094n
      const { provider, getBroadcasted } = makeProvider({ estimatedGas })

      await sendTransaction({
        provider,
        chainId: 1,
        privateKey: `0x${'12'.repeat(32)}` as `0x${string}`,
        to: TO,
        data: DATA,
        from: SIGNER,
        gasBuffer: 1_000n,
      })

      const tx = TxEnvelopeEip1559.from(getBroadcasted())
      assert.strictEqual(tx.gas, estimatedGas + 1_000n)
    })
  })
})
