import { AllProvidersFailedError, status } from '@omnipin/core'
import { resolveCliProviders, toCliError } from '../utils/env.js'
import { createCliContext, logger } from '../utils/logger.js'
import { pinStatus } from '../utils/pin.js'

export const statusAction = async ({
  cid,
  options = {},
}: {
  cid: string
  options?: Partial<{ providers: string; verbose: boolean }>
}) => {
  const { providers: providersList, verbose } = options

  const providers = resolveCliProviders(providersList)
  const reportFailure = (name: string, error: unknown) =>
    logger.error(`Failed to read status from ${name}`, toCliError(error))

  const results = await status(providers, cid, {
    ctx: createCliContext({ verbose }),
  }).catch((e) => {
    // Every queried provider failed; the errors are in provider order.
    if (e instanceof AllProvidersFailedError) {
      const queried = providers.filter((p) => p.status)
      for (const [i, error] of e.errors.entries())
        reportFailure(queried[i]?.name ?? 'unknown provider', error)
    }
    throw toCliError(e)
  })

  for (const result of results) {
    if (result.error) reportFailure(result.name, result.error)
    else pinStatus(result.name, result.pin)
  }
}
