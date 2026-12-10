import { AllProvidersFailedError, NoProvidersError, pin } from '@omnipin/core'
import { resolveCliProviders, toCliError } from '../utils/env.js'
import {
  createCliContext,
  logger,
  providerProgressBar,
} from '../utils/logger.js'

type PinActionArgs = Partial<{
  providers: string
  strict: boolean
  verbose: boolean
}>

const logErrors = (errors: readonly Error[]) => {
  for (const e of errors) logger.error(toCliError(e))
}

export const pinAction = async ({
  cid,
  options,
}: {
  options: PinActionArgs
  cid: string
}) => {
  logger.info(`Pinning ${cid}`)

  const { providers: providersList, verbose, strict } = options

  const providers = resolveCliProviders(providersList).filter(
    (p) => p.protocol === 'ipfs' && p.supported !== 'upload',
  )
  if (!providers.length) throw new NoProvidersError()

  logger.info(
    `Deploying with providers: ${providers.map((p) => p.name).join(', ')}`,
  )

  const ctx = createCliContext({
    verbose,
    onEvent: providerProgressBar(providers.length, 'pin'),
  })

  const { errors } = await pin(providers, cid, { strict, ctx }).catch((e) => {
    const error = toCliError(e)
    if (error instanceof AllProvidersFailedError) {
      logger.error('Pinning failed')
      logErrors(error.errors)
    }
    throw error
  })

  if (errors.length) {
    logger.warn('There were some problems with pinning')
    logErrors(errors)
  } else logger.success('Pinned across all providers')
}
