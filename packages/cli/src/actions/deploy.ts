import {
  AllProvidersFailedError,
  type DeployInput,
  deploy,
  pickProtocol,
} from '@omnipin/core'
import { isTTY } from '../constants.js'
import { styleText } from '../deps.js'
import { resolveCliProviders, toCliError } from '../utils/env.js'
import {
  createCliContext,
  logger,
  providerProgressBar,
} from '../utils/logger.js'
import { dnsLinkAction } from './dnslink.js'
import { type EnsActionArgs, ensAction } from './ens.js'
import { type PackActionArgs, packAction } from './pack.js'

export type DeployActionArgs = Partial<{
  strict: boolean
  ens: string
  providers: string
  dnslink: string
  'progress-bar': boolean
  'skip-pinned': boolean
  'filecoin-chain': 'mainnet' | 'calibration'
  'filecoin-force-new-dataset': boolean
}> &
  PackActionArgs &
  EnsActionArgs

const logErrors = (errors: readonly Error[]) => {
  for (const e of errors) logger.error(toCliError(e))
}

export const deployAction = async ({
  dir,
  options = {},
}: {
  dir?: string
  options?: DeployActionArgs
}) => {
  const {
    strict,
    ens,
    chain = 'mainnet',
    name: customName,
    dist,
    verbose = false,
    providers: providersList,
    dnslink,
    'progress-bar': progressBar,
    'skip-pinned': skipPinned,
    'filecoin-chain': filecoinChain,
    'filecoin-force-new-dataset': filecoinForceNewDataset,
    ...opts
  } = options

  const providers = resolveCliProviders(providersList, {
    filecoinChain,
    filecoinForceNewDataset,
  })

  // A site cannot go to both protocols at once, so Swarm wins when present and
  // the IPFS providers are ignored (see docs/docs/swarm.md).
  const protocol = pickProtocol(providers)
  const active = providers.filter((p) => p.protocol === protocol)

  logger.info(
    `Deploying with providers: ${active.map((p) => p.name).join(', ')}`,
  )

  const packed = await packAction({
    dir,
    options: {
      name: customName,
      dist,
      verbose,
      tar: protocol === 'swarm',
    },
  })

  const input: DeployInput =
    protocol === 'swarm'
      ? {
          protocol,
          bytes: packed.bytes,
          size: packed.size,
          // Hoverfly uploads the packed TAR from disk
          path: packed.path ?? undefined,
        }
      : {
          protocol,
          cid: packed.cid as string,
          name: packed.name,
          bytes: packed.bytes,
          size: packed.size,
        }

  if (skipPinned && protocol === 'swarm')
    logger.warn('skip-pinned has no effect on Swarm deploys and is ignored')

  const bar = progressBar ? providerProgressBar(active.length) : undefined
  const ctx = createCliContext({
    verbose,
    onEvent: (event) => {
      if (event.type === 'provider:skip')
        logger.info(`Skipping ${event.name} (already pinned)`)
      bar?.(event)
    },
  })

  const result = await deploy(providers, input, {
    strict,
    skipPinned,
    ctx,
  }).catch((e) => {
    const error = toCliError(e)
    if (error instanceof AllProvidersFailedError) {
      logger.error('Deploy failed')
      logErrors(error.errors)
    }
    throw error
  })

  const skipped = result.providers.filter((p) => p.status === 'skipped')
  if (result.errors.length) {
    logger.warn('There were some problems with deploying')
    logErrors(result.errors)
  } else if (skipped.length === active.length)
    logger.success('All providers already pin this CID')
  else logger.success('Deployed across all providers')

  const { cid } = result

  if (result.swarmCid) {
    logger.success('Deployed on Swarm')
    logger.info(`Swarm Reference ID: ${cid}`)
    console.log(`\nOpen in a browser: https://${result.swarmCid}.bzz.limo/ `)
  } else if (protocol === 'ipfs') {
    const dwebLink = `https://${cid}.ipfs.dweb.link`
    const providersLink = `https://delegated-ipfs.dev/routing/v1/providers/${cid}`

    console.log(
      `\nOpen in a browser:\n${isTTY ? styleText('bold', 'IPFS') : 'IPFS'}:      ${
        isTTY ? styleText('underline', dwebLink) : dwebLink
      }\n${isTTY ? styleText('bold', 'Providers') : 'Providers'}: ${
        isTTY ? styleText('underline', providersLink) : providersLink
      }`,
    )
  }

  if (typeof ens === 'string') {
    console.log('\n')
    await ensAction({
      cid,
      domain: ens,
      options: { ...opts, chain, verbose },
    })
  }

  if (dnslink) {
    if (protocol === 'swarm')
      throw new Error('DNSLink is not supported with Swarm')
    await dnsLinkAction({ cid, name: dnslink, options: { verbose } })
  }
}
