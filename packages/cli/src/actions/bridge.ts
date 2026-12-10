import type { Address } from 'ox/Address'
import { fromEther } from 'ox/Value'
import { MissingCLIArgsError, UnknownProviderError } from '../errors.js'
import {
  SOURCE_CHAINS as AIOZ_SOURCE_CHAINS,
  type SourceChain as AiozSourceChain,
  bridgeAioz,
} from '../utils/aioz-bridge.js'
import { resolveSignerKey } from '../utils/env.js'
import {
  bridgeFilecoin,
  isSourceChainKey as isFilecoinSourceChainKey,
} from '../utils/filecoin-bridge.js'
import { stringifyJson } from '../utils/json.js'
import { createCliContext, logger } from '../utils/logger.js'

export type BridgeActionArgs = Partial<{
  provider: string
  'from-chain': string
  'from-token': string
  to: Address
  'rpc-url': string
  'aioz-rpc-url': string
  'fil-ratio': string
  slippage: string
  verbose: boolean
}>

const SUPPORTED_PROVIDERS = new Set(['AIOZ', 'Filecoin'])

const isAiozSourceChain = (v: string | undefined): v is AiozSourceChain =>
  typeof v === 'string' && v in AIOZ_SOURCE_CHAINS

export const bridgeAction = async ({
  amount,
  options = {},
}: {
  amount: string
  options: BridgeActionArgs
}) => {
  if (!amount) throw new MissingCLIArgsError(['amount'])

  const provider = options.provider
  if (!provider) throw new MissingCLIArgsError(['provider'])
  if (!SUPPORTED_PROVIDERS.has(provider))
    throw new UnknownProviderError(provider)

  const pk = resolveSignerKey(provider)

  if (provider === 'AIOZ') {
    const fromChain = options['from-chain']?.toLowerCase()
    if (!isAiozSourceChain(fromChain))
      throw new MissingCLIArgsError(['from-chain'])

    let amountWei: bigint
    try {
      amountWei = fromEther(amount)
    } catch {
      throw new Error(`Invalid amount: ${amount}`)
    }
    if (amountWei <= 0n) throw new Error(`Amount must be positive: ${amount}`)

    const result = await bridgeAioz({
      privateKey: pk,
      fromChain,
      amountWei,
      to: options.to,
      ctx: createCliContext({ verbose: options.verbose }),
      sourceRpcUrl: options['rpc-url'],
      aiozRpcUrl: options['aioz-rpc-url'],
    })

    logger.success('Bridge complete')
    if (options.verbose) {
      logger.text(stringifyJson(result, 2))
    }
    return
  }

  if (provider === 'Filecoin') {
    const fromChain = options['from-chain']?.toLowerCase()
    if (!isFilecoinSourceChainKey(fromChain))
      throw new MissingCLIArgsError(['from-chain'])

    const fromToken = options['from-token']
    if (!fromToken) throw new MissingCLIArgsError(['from-token'])

    const filRatio =
      options['fil-ratio'] !== undefined
        ? Number.parseFloat(options['fil-ratio'])
        : 0.1
    if (!Number.isFinite(filRatio) || filRatio < 0 || filRatio > 1) {
      throw new Error(
        `--fil-ratio must be a number in [0, 1], got: ${options['fil-ratio']}`,
      )
    }

    const slippage =
      options.slippage !== undefined ? Number.parseFloat(options.slippage) : 1
    if (!Number.isFinite(slippage) || slippage <= 0 || slippage > 50) {
      throw new Error(
        `--slippage must be a positive number ≤ 50 (percent), got: ${options.slippage}`,
      )
    }

    const result = await bridgeFilecoin({
      privateKey: pk,
      fromChain,
      fromToken,
      amount,
      to: options.to,
      filRatio,
      slippage,
      sourceRpcUrl: options['rpc-url'],
      integratorId: process.env.OMNIPIN_SQUID_INTEGRATOR_ID,
      ctx: createCliContext({ verbose: options.verbose }),
    })

    if (options.verbose) {
      logger.text(stringifyJson(result, 2))
    }
  }
}
