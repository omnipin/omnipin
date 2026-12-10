import { DnsLinkError } from '@omnipin/core'
import { updateDnsLink } from '@omnipin/core/dnslink'
import { MissingKeyError } from '../errors.js'
import { createCliContext, logger } from '../utils/logger.js'

export const dnsLinkAction = async ({
  cid,
  name,
  options = {},
}: {
  cid: string
  name: string
  options?: { verbose?: boolean }
}) => {
  const { verbose = false } = options
  const apiKey = process.env.OMNIPIN_CF_KEY
  const zoneId = process.env.OMNIPIN_CF_ZONE_ID

  if (!apiKey) throw new MissingKeyError(`CF_KEY`)
  if (!zoneId) throw new MissingKeyError(`CF_ZONE_ID`)

  logger.info(`Updating DNSLink`)
  const response = await updateDnsLink({
    cid,
    zoneId,
    apiKey,
    name,
    ctx: createCliContext({ verbose }),
  })

  if (response.errors?.length) {
    throw new DnsLinkError(response.errors[0].message)
  }

  logger.success(
    `https://${response.result.name} now points to ${response.result.dnslink}`,
  )
}
