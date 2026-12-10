import { encodeData } from 'ox/AbiFunction'
import { type Address, checksum, fromPublicKey } from 'ox/Address'
import { type Hex, toBigInt } from 'ox/Hex'
import * as Provider from 'ox/Provider'
import { fromHttp } from 'ox/RpcTransport'
import { getPublicKey } from 'ox/Secp256k1'
import { toHex } from 'ox/Signature'
import { chains, isTTY } from '../constants.js'
import { styleText } from '../deps.js'
import { MissingCLIArgsError, MissingKeyError } from '../errors.js'
import type { ChainName } from '../types.js'
import { getExactAddress } from '../utils/address/getExactAddress.js'
import { getEnsResolver } from '../utils/ens/get-resolver.js'
import {
  dnsEncodeName,
  setContentHashV2,
  supportsV2Contenthash,
} from '../utils/ens/permissioned-resolver.js'
import { resolveEnsName } from '../utils/ens/resolve-name.js'
import {
  chainToRpcUrl,
  type EnsName,
  prepareUpdateEnsArgs,
  setContentHash,
} from '../utils/ens.js'
import { parseNumber } from '../utils/env.js'
import { assertCID } from '../utils/ipfs.js'
import { createCliContext, logger } from '../utils/logger.js'
import { getNonce } from '../utils/safe/constants.js'
import {
  type EIP3770Address,
  getEip3770Address,
} from '../utils/safe/eip3770.js'
import { proposeTransaction } from '../utils/safe/propose.js'
import { OperationType, type SafeTransactionData } from '../utils/safe/types.js'
import {
  generateSafeTransactionSignature,
  prepareSafeTransactionData,
} from '../utils/safe.js'
import {
  SIMULATION_GAS_LIMIT,
  sendTransaction,
  simulateTransaction,
  waitForTransaction,
} from '../utils/tx.js'

export type EnsActionArgs = Partial<{
  chain: ChainName
  safe: Address | EIP3770Address | EnsName
  'rpc-url': string
  verbose: boolean
  'dry-run': boolean
  'gas-buffer': string | number
}>

export const ensAction = async ({
  cid,
  domain,
  options = {},
}: {
  cid: string
  domain: string
  options: EnsActionArgs
}) => {
  const {
    chain: chainName = 'mainnet',
    safe: safeAddress,
    'rpc-url': rpcUrl,
    'dry-run': dryRun,
    'gas-buffer': rawGasBuffer,
  } = options

  const gasBuffer = Math.max(0, parseNumber(String(rawGasBuffer)) ?? 0)

  assertCID(cid)
  if (!domain) throw new MissingCLIArgsError(['domain'])
  const chain = chains[chainName]

  const transport = fromHttp(rpcUrl ?? chainToRpcUrl(chainName))

  const provider = Provider.from(transport)

  const pk = process.env.OMNIPIN_PK as Hex

  if (!pk) throw new MissingKeyError('PK')

  let contentHash = '',
    node: Hex = '0x'
  try {
    const result = prepareUpdateEnsArgs({
      cid,
      domain,
      codec: cid.length === 64 ? 'swarm' : 'ipfs',
    })
    contentHash = result.contentHash
    node = result.node
  } catch (e) {
    if ((e as Error).message.includes('disallowed character'))
      logger.error(`Invalid ENS domain: ${domain}`, e)
    else if ((e as Error).message.includes('Incorrect length')) {
      logger.error(`Invalid IPFS CID: ${cid}`, e)
    } else {
      logger.error(e)
    }
    return
  }

  const address = fromPublicKey(getPublicKey({ privateKey: pk }))

  if (options.verbose)
    logger.info(`Validating transaction for wallet ${address}`)

  const from = safeAddress
    ? await getExactAddress({ chain, addressOrEns: safeAddress, provider })
    : address

  if (!domain.endsWith('.eth')) throw new Error('Domain must end with .eth')

  const resolverAddress = await getEnsResolver({ provider, name: domain })

  // ENSv2 resolvers (including the permissioned resolver) take a DNS-encoded
  // name; the ENSv1 public resolver takes the namehash.
  const data = (await supportsV2Contenthash({
    provider,
    address: resolverAddress,
  }))
    ? encodeData(setContentHashV2, [dnsEncodeName(domain), `0x${contentHash}`])
    : encodeData(setContentHash, [node, `0x${contentHash}`])

  if (options.verbose) console.log('Transaction encoded data:', data)

  if (safeAddress) {
    logger.info(
      `Preparing a transaction for Safe ${safeAddress} on ${chainName}`,
    )

    const { address: safe } = getEip3770Address({
      fullAddress: from,
      chainId: chain.id,
    })

    // Surface revert reasons (wrong resolver, wrong chain, self-destructed
    // contract, etc.) before the user signs anything, matching the EOA
    // path below. `from` is the Safe address, so the simulation sees the
    // call exactly as the multi-sig will eventually execute it.
    await simulateTransaction({ provider, to: resolverAddress, data, from })

    const nonce = toBigInt(
      await provider.request({
        method: 'eth_call',
        params: [
          {
            to: safe,
            data: encodeData(getNonce),
            gas: SIMULATION_GAS_LIMIT,
          },
          'latest',
        ],
      }),
    )

    if (options.verbose) logger.info(`Nonce: ${nonce}`)

    const txData: SafeTransactionData = {
      nonce,
      operation: OperationType.Call,
      to: resolverAddress,
      data,
      value: 0n,
    }

    const { safeTxHash } = await prepareSafeTransactionData({
      txData,
      safeAddress: from,
      chainId: chain.id,
      provider,
    })

    logger.info(`Signing a Safe transaction with a hash ${safeTxHash}`)

    const senderSignature = await generateSafeTransactionSignature({
      safeAddress: checksum(from),
      txData,
      chainId: chain.id,
      privateKey: pk,
    })

    if (!dryRun) {
      if (options.verbose) logger.info('Proposing a Safe transaction')

      try {
        await proposeTransaction({
          txData,
          safeAddress: checksum(from),
          safeTxHash,
          senderSignature: toHex(senderSignature),
          chainId: chain.id,
          chainName: chainName,
          address,
        })
        const safe = safeAddress.endsWith('.eth')
          ? await resolveEnsName({ name: safeAddress, provider })
          : safeAddress
        const safeLink = `https://app.safe.global/transactions/queue?safe=${safe}`
        logger.success(
          `Transaction proposed to a Safe wallet.\nOpen in a browser: ${
            isTTY ? styleText('underline', safeLink) : safeLink
          }`,
        )
      } catch (e) {
        // Re-throw so the CLI exits with a non-zero status. Swallowing this
        // here made `omnipin ens` report success even when the Safe proposal
        // never went through (e.g. in CI), masking real failures.
        throw new Error('Failed to propose a transaction', { cause: e })
      }
    }
  } else {
    await simulateTransaction({
      provider,
      to: resolverAddress,
      data,
      from,
    })

    if (!dryRun) {
      const hash = await sendTransaction({
        privateKey: pk,
        provider,
        chainId: chain.id,
        to: resolverAddress,
        data,
        from,
        gasBuffer: BigInt(gasBuffer),
        ctx: createCliContext({ verbose: options.verbose }),
      })

      logger.info(
        `Transaction pending: ${chain.blockExplorers.default.url}/tx/${hash}`,
      )

      await waitForTransaction(provider, hash)

      logger.success('Transaction succeeded')
      const browserLink = `https://${domain}.limo`
      logger.info(
        `Open in a browser: ${isTTY ? styleText('underline', browserLink) : browserLink}`,
      )
    }
  }
}
