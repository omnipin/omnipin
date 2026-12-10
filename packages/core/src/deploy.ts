import { type Context, silentContext } from './context.js'
import { AllProvidersFailedError, NoProvidersError } from './errors.js'
import { type ResolvedProvider, uploadCapableFirst } from './providers/index.js'
import type { Protocol, UploadResult } from './types.js'

/** Content to deploy, as produced by `packCAR` / `packTAR` (or `packDirectory`). */
export type DeployInput =
  | {
      protocol?: 'ipfs'
      /** Root CID of the CAR. */
      cid: string
      /** Name the upload is stored under. */
      name: string
      /** CAR bytes. */
      bytes: Uint8Array<ArrayBuffer>
      /** Unpacked size of the content, in bytes. */
      size: number
    }
  | {
      protocol: 'swarm'
      /** TAR bytes. */
      bytes: Uint8Array<ArrayBuffer>
      size?: number
      /** The TAR on disk, for providers that upload by path (Hoverfly). */
      path?: string
    }

export type DeployOptions = {
  /** Throw on the first provider error instead of collecting it. */
  strict?: boolean
  /**
   * Skip IPFS providers that already report the CID as pinned. Ignored for
   * Swarm.
   */
  skipPinned?: boolean
  ctx?: Context
}

export type ProviderOutcome = { provider: string; name: string } & (
  | { status: 'deployed'; result: UploadResult }
  | { status: 'skipped' }
  | { status: 'failed'; error: Error }
)

export type DeployResult = {
  protocol: Protocol
  /**
   * IPFS CID, or the Swarm reference for Swarm deploys. This is what goes
   * into an ENS content hash.
   */
  cid: string
  /** CIDv1 form of the Swarm reference, for gateway links. */
  swarmCid?: string
  providers: ProviderOutcome[]
  /** Errors from providers that failed while others succeeded. */
  errors: Error[]
}

/** Swarm wins when any Swarm provider is configured. */
export const pickProtocol = (
  providers: readonly { protocol: Protocol }[],
): Protocol =>
  providers.some((p) => p.protocol === 'swarm') ? 'swarm' : 'ipfs'

/**
 * Deploy packed content to every provider of its protocol. The first
 * upload-capable provider receives the bytes and the rest pin by CID.
 *
 * @throws {NoProvidersError} If no provider serves the input's protocol.
 * @throws {AllProvidersFailedError} If every attempted provider failed.
 */
export const deploy = async (
  providers: readonly ResolvedProvider[],
  input: DeployInput,
  {
    strict = false,
    skipPinned = false,
    ctx = silentContext,
  }: DeployOptions = {},
): Promise<DeployResult> => {
  const protocol = input.protocol ?? 'ipfs'
  const active =
    protocol === 'swarm'
      ? providers.filter((p) => p.protocol === 'swarm')
      : uploadCapableFirst(providers.filter((p) => p.protocol === 'ipfs'))

  if (!active.length) throw new NoProvidersError()

  const outcomes: ProviderOutcome[] = []
  const errors: Error[] = []

  const run = async (
    provider: ResolvedProvider,
    send: () => Promise<UploadResult>,
  ): Promise<UploadResult | undefined> => {
    const { id, name, supported } = provider
    ctx.emit({ type: 'provider:start', provider: id, name, supported })
    try {
      const result = await send()
      outcomes.push({ provider: id, name, status: 'deployed', result })
      ctx.emit({ type: 'provider:end', provider: id, name })
      return result
    } catch (e) {
      const error = e as Error
      ctx.emit({ type: 'provider:end', provider: id, name, error })
      if (strict) throw error
      outcomes.push({ provider: id, name, status: 'failed', error })
      errors.push(error)
    }
  }

  if (input.protocol === 'swarm') {
    let cid = ''
    let swarmCid: string | undefined
    for (const provider of active) {
      const result = await run(provider, () =>
        provider.upload({
          bytes: input.bytes,
          size: input.size,
          path: input.path,
          name: '',
          cid: '',
          first: true,
          ctx,
        }),
      )
      if (result) {
        swarmCid = result.cid
        cid = result.rID as string
      }
    }
    if (errors.length === active.length)
      throw new AllProvidersFailedError('deploy', errors)
    return { protocol, cid, swarmCid, providers: outcomes, errors }
  }

  const { cid, name, bytes, size } = input

  // Providers that already pin this CID and can be skipped. Only a definite
  // 'pinned' counts — 'queued' can still fail — and a failed status check
  // means "unknown", so that provider is deployed to normally instead of
  // skipped. Status failures are deliberately kept out of `errors` and away
  // from `strict`: a flaky status endpoint must never fail an otherwise fine
  // deploy.
  const skipped = new Set<ResolvedProvider>()

  if (skipPinned) {
    const checkable = active.filter((p) => p.status)
    const results = await Promise.allSettled(
      checkable.map((provider) =>
        // Filecoin: PDP lookups are keyed by the piece CID, which is derived
        // from the packed CAR bytes.
        provider.status?.({ cid, bytes, ctx }),
      ),
    )
    for (const [i, result] of results.entries()) {
      const provider = checkable[i]
      if (result.status === 'fulfilled' && result.value?.pin === 'pinned')
        skipped.add(provider)
      else if (result.status === 'rejected')
        ctx.logger.debug(
          `Could not check pin status on ${provider.name}, deploying anyway:`,
          result.reason,
        )
    }
  }

  // When at least one provider already pins the CID, the content is
  // retrievable over IPFS, so nobody *has* to receive the raw bytes — hand
  // them to the first non-skipped provider that can take an upload (if any)
  // and let the rest pin by CID. When nothing is skipped this must stay
  // active[0]: with an all-pin-only provider list, index 0 still gets
  // first: true (e.g. 4EVERLAND uploads bytes on first despite supported:
  // 'pin').
  const uploader = skipped.size
    ? active.find((p) => !skipped.has(p) && p.supported !== 'pin')
    : active[0]

  for (const provider of active) {
    if (skipped.has(provider)) {
      outcomes.push({
        provider: provider.id,
        name: provider.name,
        status: 'skipped',
      })
      ctx.emit({
        type: 'provider:skip',
        provider: provider.id,
        name: provider.name,
      })
      continue
    }
    await run(provider, () =>
      provider.upload({
        cid,
        name,
        bytes,
        size,
        first: provider === uploader,
        ctx,
      }),
    )
  }

  // Compare against providers actually attempted: skipped providers can
  // neither fail nor rescue a deploy where everything attempted failed.
  if (errors.length !== 0 && errors.length === active.length - skipped.size)
    throw new AllProvidersFailedError('deploy', errors)

  return { protocol, cid, providers: outcomes, errors }
}
