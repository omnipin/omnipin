import { encodeData } from 'ox/AbiFunction'
import type { Address } from 'ox/Address'
import { fromPublicKey } from 'ox/Address'
import type { Hex } from 'ox/Hex'
import * as Provider from 'ox/Provider'
import { fromHttp } from 'ox/RpcTransport'
import { getPublicKey } from 'ox/Secp256k1'
import { type Context, silentContext } from '../context.js'
import { setTimeout } from '../deps.js'
import {
  estimateGas,
  getBalance,
  sendTransaction,
  waitForTransaction,
} from './tx.js'

export const AIOZ_BRIDGE_API = 'https://api-bridge.aioz.network'

export type SourceChain = 'eth' | 'bsc'

export type ChainConfig = {
  id: number
  name: string
  rpc: string
  explorer: string
  /** AIOZ token address on this chain. `null` means the chain's native token IS AIOZ. */
  aiozToken: Address | null
}

export const AIOZ_MAINNET: ChainConfig = {
  id: 168,
  name: 'AIOZ Network',
  rpc: 'https://eth-dataseed.aioz.network',
  explorer: 'https://explorer.aioz.network',
  aiozToken: null,
}

export const SOURCE_CHAINS: Record<SourceChain, ChainConfig> = {
  eth: {
    id: 1,
    name: 'Ethereum',
    rpc: 'https://ethereum-rpc.publicnode.com',
    explorer: 'https://etherscan.io',
    aiozToken: '0x626E8036dEB333b408Be468F951bdB42433cBF18',
  },
  bsc: {
    id: 56,
    name: 'BNB Smart Chain',
    rpc: 'https://bsc-dataseed.binance.org',
    explorer: 'https://bscscan.com',
    aiozToken: '0x33d08D8C7a168333a85285a68C0042b39fC3741D',
  },
}

const erc20Transfer = {
  name: 'transfer',
  type: 'function',
  stateMutability: 'nonpayable',
  inputs: [
    { name: 'to', type: 'address' },
    { name: 'amount', type: 'uint256' },
  ],
  outputs: [{ type: 'bool' }],
} as const

type SwapDirection = {
  from_network: string
  to_network: string
  asset: string
  pool_address: string
  swap_type: string
}

type SwapStatusResponse = {
  status: 'sending' | 'sent' | 'fail' | string
  tx_out?: string
}

/**
 * Fetch the live pool address for a given bridge direction.
 * Pool addresses are EOAs and can rotate — never hardcode.
 */
export const fetchPoolAddress = async ({
  from,
  to,
  asset = 'AIOZ',
}: {
  from: string
  to: string
  asset?: string
}): Promise<Address> => {
  const res = await fetch(`${AIOZ_BRIDGE_API}/swap-directions`)
  if (!res.ok) {
    throw new Error(
      `AIOZ bridge /swap-directions returned ${res.status} ${res.statusText}`,
    )
  }

  const directions = (await res.json()) as SwapDirection[]

  const match = directions.find(
    (d) =>
      d.from_network?.toLowerCase() === from.toLowerCase() &&
      d.to_network?.toLowerCase() === to.toLowerCase() &&
      d.asset?.toUpperCase() === asset.toUpperCase(),
  )

  if (!match) {
    throw new Error(
      `No AIOZ bridge direction found for ${from} → ${to} (asset ${asset})`,
    )
  }

  return match.pool_address as Address
}

/**
 * Poll the AIOZ bridge relayer until the source tx is credited on the
 * destination chain. Tolerates 404 / 502 during the warm-up window
 * (Cloudflare cold cache + relayer indexing lag).
 *
 * Resolves with the relayer's `tx_out` when status becomes `sent`.
 * Throws if status becomes `fail` or the timeout is exceeded.
 */
export const pollSwapStatus = async ({
  srcTxHash,
  maxAttempts = 60,
  intervalMs = 10_000,
  warmupAttempts = 6,
  onAttempt,
  fetchFn = fetch,
}: {
  srcTxHash: Hex
  maxAttempts?: number
  intervalMs?: number
  warmupAttempts?: number
  onAttempt?: (attempt: number, status: string | null) => void
  fetchFn?: typeof fetch
}): Promise<{ status: 'sent'; txOut: string | undefined }> => {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let status: string | null = null
    let txOut: string | undefined

    try {
      const res = await fetchFn(`${AIOZ_BRIDGE_API}/swap/${srcTxHash}`)

      if (res.ok) {
        const json = (await res.json()) as SwapStatusResponse
        status = json.status ?? null
        txOut = json.tx_out
      } else if (res.status === 404 || res.status === 502) {
        // Tolerate during warmup; the relayer may not have indexed yet
        // and Cloudflare may be returning a cold-cache 502.
        if (attempt > warmupAttempts && res.status !== 502) {
          throw new Error(
            `AIOZ bridge /swap returned ${res.status} after warmup`,
          )
        }
      } else {
        throw new Error(
          `AIOZ bridge /swap returned ${res.status} ${res.statusText}`,
        )
      }
    } catch (e) {
      // Network blip — keep polling
      if (attempt > warmupAttempts) throw e
    }

    onAttempt?.(attempt, status)

    if (status === 'sent') return { status: 'sent', txOut }
    if (status === 'fail') {
      throw new Error('AIOZ bridge relayer reported failure (status=fail)')
    }

    if (attempt < maxAttempts) await setTimeout(intervalMs)
  }

  throw new Error(
    `AIOZ bridge poll timed out after ${maxAttempts} attempts for tx ${srcTxHash}`,
  )
}

/**
 * Bridge AIOZ from ETH/BSC to AIOZ mainnet, then optionally forward the
 * native AIOZ to a destination address.
 */
export const bridgeAioz = async ({
  privateKey,
  fromChain,
  amountWei,
  to,
  ctx = silentContext,
  sourceRpcUrl,
  aiozRpcUrl,
}: {
  privateKey: Hex
  fromChain: SourceChain
  amountWei: bigint
  /** Destination address on AIOZ mainnet. Defaults to the signer's address. */
  to?: Address
  ctx?: Context
  sourceRpcUrl?: string
  aiozRpcUrl?: string
}): Promise<{
  srcTxHash: Hex
  bridgeTxOut: string | undefined
  forwardTxHash?: Hex
}> => {
  const signer = fromPublicKey(getPublicKey({ privateKey }))
  const destination = (to ?? signer) as Address

  const sourceChain = SOURCE_CHAINS[fromChain]
  if (!sourceChain) {
    throw new Error(`Unsupported source chain: ${fromChain}`)
  }
  if (!sourceChain.aiozToken) {
    throw new Error(`Chain ${fromChain} has no AIOZ token mapping`)
  }

  ctx.logger.start(
    `Bridge to AIOZ Network: ${amountWei} (wei) AIOZ from ${sourceChain.name} → ${destination}`,
  )

  // 0. When a forward is needed, snapshot the signer's AIOZ balance *before*
  // bridging. The forward must move what the relayer credits — measured as the
  // delta — not the wallet's whole balance, which would sweep AIOZ the signer
  // already held. The credited amount is also net of bridge fees, so it cannot
  // be assumed equal to `amountWei`.
  const willForward = destination.toLowerCase() !== signer.toLowerCase()
  const aiozProvider = willForward
    ? Provider.from(fromHttp(aiozRpcUrl ?? AIOZ_MAINNET.rpc))
    : undefined
  const aiozBalanceBefore = aiozProvider
    ? await getBalance({ provider: aiozProvider, address: signer })
    : 0n

  // 1. Resolve pool address LIVE.
  const pool = await fetchPoolAddress({
    from: fromChain,
    to: 'aioz',
  })

  ctx.logger.debug(`Bridge pool: ${pool}`)

  // 2. Send the ERC-20/BEP-20 transfer on the source chain.
  const sourceTransport = fromHttp(sourceRpcUrl ?? sourceChain.rpc)
  const sourceProvider = Provider.from(sourceTransport)

  const transferData = encodeData(erc20Transfer, [pool, amountWei])

  const srcTxHash = (await sendTransaction({
    provider: sourceProvider,
    chainId: sourceChain.id,
    privateKey,
    to: sourceChain.aiozToken,
    data: transferData,
    from: signer,
    ctx,
  })) as Hex

  ctx.logger.info(
    `Source tx submitted: ${sourceChain.explorer}/tx/${srcTxHash}`,
  )

  await waitForTransaction(sourceProvider, srcTxHash)
  ctx.logger.success('Source tx confirmed')

  // 3. Poll the relayer.
  ctx.logger.info(
    'Waiting for AIOZ bridge relayer to credit destination chain…',
  )
  let lastStatus: string | null = null
  const { txOut: bridgeTxOut } = await pollSwapStatus({
    srcTxHash,
    onAttempt: (attempt, status) => {
      // Only log when status actually changes — the relayer can take a few
      // minutes to index the source tx, during which status is null. Quiet
      // those repeats; surface real transitions promptly.
      if (status !== lastStatus) {
        lastStatus = status
        ctx.logger.debug(`  poll #${attempt}: status=${status ?? 'pending'}`)
      }
    },
  })

  ctx.logger.success(
    `Bridge complete. Destination tx: ${
      bridgeTxOut ? `${AIOZ_MAINNET.explorer}/tx/${bridgeTxOut}` : '<unknown>'
    }`,
  )

  // 4. Forward on AIOZ mainnet if --to differs from the signer.
  if (!willForward || !aiozProvider) {
    ctx.logger.info('Destination equals signer; no forward step needed')
    return { srcTxHash, bridgeTxOut }
  }

  // Wait for the relayer's destination tx to actually land in our balance.
  // `status=sent` is the relayer's last word, but the receipt on chain 168
  // may need a few seconds to be visible via RPC.
  const credited = await waitForCredit({
    provider: aiozProvider,
    address: signer,
    baseline: aiozBalanceBefore,
    ctx,
  })

  ctx.logger.debug(`Bridge credited ${credited} (wei) native AIOZ`)

  // Estimate gas for the value transfer and reserve enough native AIOZ to
  // pay for it, then forward the credited amount less that reserve.
  const gasUnits = await estimateGas({
    provider: aiozProvider,
    from: signer,
    to: destination,
    data: '0x',
    value: '0x0',
  })
  const gasPriceWei = await getEffectiveGasPriceWei(aiozProvider)
  // Use a 2× safety multiplier (matches sendTransaction's maxFeePerGas
  // formula of 2×baseFee + priorityFee).
  const gasReserve = gasUnits * gasPriceWei * 2n

  const forwardAmount = credited - gasReserve
  if (forwardAmount <= 0n) {
    ctx.logger.warn(
      `Not enough native AIOZ on signer to cover gas + forward (credited=${credited}, gasReserve=${gasReserve}). Leaving funds at signer.`,
    )
    return { srcTxHash, bridgeTxOut }
  }

  ctx.logger.info(
    `Forwarding ${forwardAmount} (wei) native AIOZ to ${destination} on ${AIOZ_MAINNET.name} (reserved ${gasReserve} for gas)`,
  )

  const forwardTxHash = (await sendTransaction({
    provider: aiozProvider,
    chainId: AIOZ_MAINNET.id,
    privateKey,
    to: destination,
    data: '0x',
    from: signer,
    value: forwardAmount,
    ctx,
  })) as Hex

  ctx.logger.info(
    `Forward tx submitted: ${AIOZ_MAINNET.explorer}/tx/${forwardTxHash}`,
  )

  await waitForTransaction(aiozProvider, forwardTxHash)
  ctx.logger.success('Forward tx confirmed')

  return { srcTxHash, bridgeTxOut, forwardTxHash }
}

/**
 * Poll the destination chain's RPC until the signer's native balance rises
 * above `baseline`, and return the credited delta. The AIOZ bridge relayer
 * reports `status=sent` as soon as the destination tx is mined, but some RPC
 * providers lag by a few seconds before exposing the new balance.
 *
 * Measuring a delta rather than waiting for an absolute threshold matters
 * twice over: the credit is net of bridge fees (so it never reaches the amount
 * that was sent), and the delta is what may be forwarded without also moving
 * AIOZ the signer already held.
 */
const waitForCredit = async ({
  provider,
  address,
  baseline,
  maxAttempts = 30,
  intervalMs = 2_000,
  ctx = silentContext,
}: {
  provider: Provider.Provider
  address: Address
  baseline: bigint
  maxAttempts?: number
  intervalMs?: number
  ctx?: Context
}): Promise<bigint> => {
  for (let i = 0; i < maxAttempts; i++) {
    const balance = await getBalance({ provider, address })
    if (balance > baseline) return balance - baseline
    if (i % 5 === 0) {
      ctx.logger.debug(`Waiting for the bridged AIOZ to land (poll ${i + 1})`)
    }
    await setTimeout(intervalMs)
  }
  throw new Error(
    `Bridged AIOZ did not land within ${maxAttempts} polls. It may still arrive — check your wallet before retrying.`,
  )
}

/** Best-effort gas price read: EIP-1559 if available, else legacy. */
const getEffectiveGasPriceWei = async (
  provider: Provider.Provider,
): Promise<bigint> => {
  try {
    const block = (await provider.request({
      method: 'eth_getBlockByNumber',
      params: ['latest', false],
    })) as { baseFeePerGas?: string } | null
    if (block?.baseFeePerGas) {
      const baseFee = BigInt(block.baseFeePerGas)
      const tip = BigInt(
        ((await provider.request({
          method: 'eth_maxPriorityFeePerGas',
        })) as string) || '0x0',
      )
      return baseFee + tip
    }
  } catch {
    // fall through to legacy gasPrice
  }
  const gp = (await provider.request({ method: 'eth_gasPrice' })) as string
  return BigInt(gp)
}
