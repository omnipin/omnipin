import { AllProvidersFailedError, NoProvidersError, unpin } from '@omnipin/core'
import { resolveCliProviders, toCliError } from '../utils/env.js'
import { createCliContext, logger } from '../utils/logger.js'

type UnpinActionArgs = Partial<{
  providers: string
  verbose: boolean
}>

export const unpinAction = async ({
  cid,
  options,
}: {
  options: UnpinActionArgs
  cid: string
}) => {
  logger.info(`Unpinning ${cid}`)

  const { providers: providersList, verbose } = options

  const providers = resolveCliProviders(providersList).filter((p) => p.unpin)
  if (!providers.length) throw new NoProvidersError()

  logger.info(
    `Unpinning with providers: ${providers.map((p) => p.name).join(', ')}`,
  )

  const report = (outcomes: { name: string; error?: Error }[]) => {
    for (const { name, error } of outcomes) {
      if (error) logger.error(`Failed to unpin on ${name}`)
      else logger.success(`Unpinned on ${name}`)
    }
  }

  const result = await unpin(providers, cid, {
    ctx: createCliContext({ verbose }),
  }).catch((e) => {
    const error = toCliError(e)
    if (error instanceof AllProvidersFailedError) {
      for (const p of providers) logger.error(`Failed to unpin on ${p.name}`)
      logger.error('Unpinning failed')
      for (const e of error.errors) logger.error(toCliError(e))
    }
    throw error
  })

  report(result.providers)
  if (result.errors.length) {
    logger.warn('There were some problems with unpinning')
    for (const e of result.errors) logger.error(toCliError(e))
  } else {
    logger.success(`Unpinned ${cid} across all providers`)
  }
}
