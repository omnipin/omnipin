import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import * as Provider from 'ox/Provider'
import { fromHttp } from 'ox/RpcTransport'
import * as TxEnvelopeEip1559 from 'ox/TxEnvelopeEip1559'
import {
  estimateGas,
  getBalance,
  sendTransaction,
  simulateTransaction,
} from '../../src/utils/tx.js'

// A mock Provider that serves a fixed `eth_estimateGas` result and records the
// serialized transaction that `sendTransaction` broadcasts, so tests can assert
// on the gas limit that was actually signed.
const makeProvider = ({ estimatedGas }: { estimatedGas: bigint }) => {
  let broadcasted: TxEnvelopeEip1559.Serialized | undefined
  // `gas` cap passed on each eth_estimateGas / eth_call, in call order.
  const simulationGas: unknown[] = []
  const recordGas = (params?: readonly unknown[]) => {
    const call = params?.[0] as Record<string, unknown> | undefined
    simulationGas.push(call && 'gas' in call ? call.gas : OMITTED)
  }
  const provider = {
    request: async (args: {
      method: string
      params?: readonly unknown[]
    }): Promise<unknown> => {
      switch (args.method) {
        case 'eth_call':
          recordGas(args.params)
          return '0x'
        case 'eth_estimateGas':
          recordGas(args.params)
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
    simulationGas,
    getBroadcasted: () => {
      if (!broadcasted) throw new Error('no transaction was broadcast')
      return broadcasted
    },
  }
}

const SIGNER: `0x${string}` = `0x${'11'.repeat(20)}`
const TO: `0x${string}` = `0x${'22'.repeat(20)}`
const DATA = '0x1234'

// 2^24, the EIP-7825 per-tx cap used for EVM chains.
const EVM_GAS_CAP = '0x1000000'
// 10B, the Filecoin block gas limit.
const FILECOIN_GAS_CAP = '0x2540be400'
// Recorded when the request carries no `gas` field at all.
const OMITTED = 'omitted'

// USDFC on Filecoin mainnet, and an approve(FilecoinPay, 1) call on it.
// approve needs no balance, so any sender works.
const USDFC = '0x80B98d3aa09ffff255c3ba4A241111Ff1262F045'
const USDFC_APPROVE_DATA =
  '0x095ea7b300000000000000000000000023b1e018f08bb982348b15a86ee926eebf7f4daa0000000000000000000000000000000000000000000000000000000000000001'
const FILECOIN_SENDER = '0xDD55F1be37A22f2B535911CbCF7FbdBfD0a5d39e'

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

  describe('simulation gas cap', () => {
    const PK = `0x${'12'.repeat(32)}` as `0x${string}`

    it('keeps the 2^24 cap when estimating on an EVM chain', async () => {
      const { provider, simulationGas } = makeProvider({ estimatedGas: 1n })
      await sendTransaction({
        provider,
        chainId: 1,
        privateKey: PK,
        to: TO,
        data: DATA,
        from: SIGNER,
      })
      assert.deepStrictEqual(simulationGas, [EVM_GAS_CAP])
    })

    for (const chainId of [314, 314159]) {
      it(`uses the Filecoin block gas limit when estimating on chain ${chainId}`, async () => {
        const { provider, simulationGas } = makeProvider({ estimatedGas: 1n })
        await sendTransaction({
          provider,
          chainId,
          privateKey: PK,
          to: TO,
          data: DATA,
          from: SIGNER,
        })
        assert.deepStrictEqual(simulationGas, [FILECOIN_GAS_CAP])
      })
    }

    it('uses the Filecoin block gas limit when simulating on Filecoin', async () => {
      const { provider, simulationGas } = makeProvider({ estimatedGas: 1n })
      await simulateTransaction({
        provider,
        to: TO,
        data: DATA,
        from: SIGNER,
        chainId: 314,
      })
      await simulateTransaction({ provider, to: TO, data: DATA, from: SIGNER })
      assert.deepStrictEqual(simulationGas, [FILECOIN_GAS_CAP, EVM_GAS_CAP])
    })

    // Live, read-only: no signing, no funds. An anvil fork of Filecoin can't
    // reproduce this because it runs contracts on the EVM (~54k gas); only a
    // real FEVM node charges FEVM gas.
    it('estimates a USDFC approve on Filecoin mainnet above the 2^24 cap', {
      timeout: 30_000,
    }, async () => {
      const provider = Provider.from(
        fromHttp('https://api.node.glif.io/rpc/v1'),
      )
      const gas = await estimateGas({
        provider,
        to: USDFC,
        data: USDFC_APPROVE_DATA,
        from: FILECOIN_SENDER,
        chainId: 314,
      })
      assert.ok(gas > 16_777_216n, `expected FEVM gas above 2^24, got ${gas}`)
    })
  })
})
