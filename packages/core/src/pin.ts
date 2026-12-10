import { type Context, silentContext } from './context.js'
import { AllProvidersFailedError, NoProvidersError } from './errors.js'
import { type ResolvedProvider, uploadCapableFirst } from './providers/index.js'
import type { PinStatus } from './types.js'
import { assertCID } from './utils/ipfs.js'

export type PinOptions = {
  /** Throw on the first provider error instead of collecting it. */
  strict?: boolean
  /** Name the pin is stored under. Default: the CID. */
  name?: string
  ctx?: Context
}

export type PinOutcome = { provider: string; name: string; error?: Error }

/**
 * Pin an existing CID on every pin-capable IPFS provider.
 *
 * @throws {NoProvidersError} If no provider can pin by CID.
 * @throws {AllProvidersFailedError} If every provider failed.
 */
export const pin = async (
  providers: readonly ResolvedProvider[],
  cid: string,
  { strict = false, name = cid, ctx = silentContext }: PinOptions = {},
): Promise<{ providers: PinOutcome[]; errors: Error[] }> => {
  const pinnable = uploadCapableFirst(
    providers.filter((p) => p.protocol === 'ipfs' && p.supported !== 'upload'),
  )
  if (!pinnable.length) throw new NoProvidersError()

  const outcomes: PinOutcome[] = []
  const errors: Error[] = []

  for (const { id, name: providerName, upload } of pinnable) {
    ctx.emit({
      type: 'provider:start',
      provider: id,
      name: providerName,
      supported: 'pin',
    })
    try {
      await upload({ cid, name, first: false, ctx })
      outcomes.push({ provider: id, name: providerName })
      ctx.emit({ type: 'provider:end', provider: id, name: providerName })
    } catch (e) {
      const error = e as Error
      ctx.emit({
        type: 'provider:end',
        provider: id,
        name: providerName,
        error,
      })
      if (strict) throw error
      outcomes.push({ provider: id, name: providerName, error })
      errors.push(error)
    }
  }

  if (errors.length === pinnable.length)
    throw new AllProvidersFailedError('pin', errors)

  return { providers: outcomes, errors }
}

export type StatusOutcome = { provider: string; name: string } & (
  | { pin: PinStatus; error?: undefined }
  | { pin?: undefined; error: Error }
)

/**
 * Read the pin status of a CID from every provider that reports one.
 * Providers without a status API are left out.
 *
 * @param bytes - CAR bytes, for providers keyed by something other than the
 *   root CID (Filecoin derives the piece CID from them).
 * @throws {AllProvidersFailedError} If every queried provider failed.
 */
export const status = async (
  providers: readonly ResolvedProvider[],
  cid: string,
  {
    bytes,
    ctx = silentContext,
  }: { bytes?: Uint8Array<ArrayBuffer>; ctx?: Context } = {},
): Promise<StatusOutcome[]> => {
  assertCID(cid)
  const queried = providers.filter((p) => p.status)
  if (!providers.length) throw new NoProvidersError()

  // `allSettled`, not `all`: one provider being down, rate-limited or holding
  // a stale token must not suppress the statuses of every other provider.
  const results = await Promise.allSettled(
    queried.map((p) => p.status?.({ cid, bytes, ctx })),
  )

  const outcomes = results.map((result, i): StatusOutcome => {
    const { id: provider, name } = queried[i]
    return result.status === 'fulfilled'
      ? { provider, name, pin: result.value?.pin ?? 'unknown' }
      : { provider, name, error: result.reason as Error }
  })

  const errors = outcomes.flatMap((o) => (o.error ? [o.error] : []))
  if (errors.length !== 0 && errors.length === queried.length)
    throw new AllProvidersFailedError('status', errors)

  return outcomes
}

export type UnpinOutcome = { provider: string; name: string; error?: Error }

/**
 * Unpin a CID from every provider with an unpin API.
 *
 * @throws {NoProvidersError} If no provider can unpin.
 * @throws {AllProvidersFailedError} If every provider failed.
 */
export const unpin = async (
  providers: readonly ResolvedProvider[],
  cid: string,
  { ctx = silentContext }: { ctx?: Context } = {},
): Promise<{ providers: UnpinOutcome[]; errors: Error[] }> => {
  const unpinnable = providers.filter((p) => p.unpin)
  if (!unpinnable.length) throw new NoProvidersError()

  const outcomes: UnpinOutcome[] = []
  const errors: Error[] = []

  for (const { id, name, unpin } of unpinnable) {
    try {
      const result = await unpin?.({ cid, ctx })
      // Not every provider signals failure by throwing — some resolve with
      // `success: false` when the pin was not actually removed.
      if (result && !result.success)
        throw new Error(`${name} reported the pin was not removed`)
      outcomes.push({ provider: id, name })
    } catch (e) {
      outcomes.push({ provider: id, name, error: e as Error })
      errors.push(e as Error)
    }
  }

  if (errors.length === unpinnable.length)
    throw new AllProvidersFailedError('unpin', errors)

  return { providers: outcomes, errors }
}
