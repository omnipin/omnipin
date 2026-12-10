import { CLOUDFLARE_API_URL } from '../constants.js'
import { type Context, emitRequest, silentContext } from '../context.js'
import { DnsLinkError, MissingDnsLinkError } from '../errors.js'

export const updateDnsLink = async ({
  cid,
  zoneId,
  apiKey,
  name,
  ctx = silentContext,
}: {
  cid: string
  zoneId: string
  apiKey: string
  name: string
  ctx?: Context
}): Promise<{
  errors: { message: string; code: number }[]
  result: { name: string; dnslink: string }
}> => {
  const res = await fetch(
    `${CLOUDFLARE_API_URL}/zones/${zoneId}/web3/hostnames`,
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    },
  )
  emitRequest(ctx, 'GET', res)
  const json = (await res.json()) as {
    result: { name: string; id: string }[]
    errors: { message: string; code: number }[]
  }

  if (!res.ok)
    throw new DnsLinkError(json.errors?.[0]?.message ?? res.statusText)

  if (!json.result.length) throw new MissingDnsLinkError()

  const record = json.result.find((item) => name === item.name)

  if (!record) throw new MissingDnsLinkError()

  const res2 = await fetch(
    `${CLOUDFLARE_API_URL}/zones/${zoneId}/web3/hostnames/${record.id}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        dnslink: `/ipfs/${cid}`,
        description: `Powered by Omnipin`,
      }),
    },
  )
  emitRequest(ctx, 'PATCH', res2)
  return res2.json()
}
