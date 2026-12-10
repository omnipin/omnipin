import { silentContext } from '../../context.js'
import {
  DeployError,
  MissingConfigError,
  PinningNotSupportedError,
} from '../../errors.js'
import type { UploadFunction } from '../../types.js'
import { addressFromPrivateKey } from '../../utils/address.js'
import {
  callDaemon,
  DEFAULT_HOVERFLY_SOCKET,
} from '../../utils/hoverfly-daemon.js'
import { referenceToCIDString, resolveBatch } from '../../utils/swarm.js'

const providerName = 'Hoverfly'

/** Peer fan-out per chunk, mirroring the `hoverfly upload` default. */
const DEFAULT_MAX_RETRIES = 10
/** Parallel peer sessions, mirroring the `hoverfly upload` default. */
const DEFAULT_CONCURRENCY = 8

export const uploadOnHoverfly: UploadFunction<{
  key?: string
  nonce?: string
  path?: string | null
  socket?: string
  rpcUrl?: string
  depth?: number
  immutable?: boolean
  redundancy?: string
  concurrency?: number
  retries?: number
  skipOwnerCheck?: boolean
}> = async ({
  token,
  ctx = silentContext,
  first,
  key,
  nonce,
  path,
  socket,
  rpcUrl,
  depth,
  immutable,
  redundancy,
  concurrency,
  retries,
  skipOwnerCheck,
}) => {
  if (!first) throw new PinningNotSupportedError(providerName)
  if (!key) throw new MissingConfigError(providerName, 'key')
  // The daemon's upload op takes the packed `.tar` by path; `deploy` writes it
  // via `packAction` and passes it through.
  if (!path) throw new DeployError(providerName, 'missing packed TAR path')

  const socketPath = socket ?? DEFAULT_HOVERFLY_SOCKET
  const batch = token.replace(/^0x/i, '')
  const signer = key.replace(/^0x/i, '')
  // The overlay nonce pins the upload overlay across uploads; without it the
  // daemon derives a random one per upload.
  const overlay = nonce?.replace(/^0x/i, '') || undefined

  try {
    const pong = await callDaemon(socketPath, { op: 'ping' }).catch((e) => {
      throw new DeployError(
        providerName,
        `no hoverfly daemon at ${socketPath} (${(e as Error).message}) — start one with \`hoverfly daemon --socket ${socketPath}\``,
      )
    })
    if (pong.status !== 'pong') {
      throw new DeployError(providerName, 'unexpected daemon ping response')
    }

    // Depth and mutability come from the chain unless the depth is pinned
    // explicitly — a wrong depth silently corrupts the upload.
    let batchDepth = depth
    let batchImmutable = immutable ?? false
    if (batchDepth === undefined) {
      const info = await resolveBatch(batch, rpcUrl)
      batchDepth = info.depth
      batchImmutable = info.immutable
      ctx.logger.debug(
        `${providerName}: batch depth ${info.depth}${info.immutable ? ' (immutable)' : ''}`,
      )

      // A key that doesn't own the batch produces stamps bee rejects
      // ("could not push chunk") — fail fast instead of retrying forever.
      if (!skipOwnerCheck) {
        const owner = addressFromPrivateKey(key)
        if (owner && owner.toLowerCase() !== info.owner.toLowerCase()) {
          throw new DeployError(
            providerName,
            `batch owner mismatch: batch ${batch} is owned by ${info.owner} on-chain, but the key derives to ${owner}. Bee will reject every stamp signed by this key. Use the batch owner's key, or set skipOwnerCheck (OMNIPIN_HOVERFLY_NO_OWNER_CHECK=1 in the CLI) if you are authorised to sign for it.`,
          )
        }
      }
    } else {
      ctx.logger.debug(`${providerName}: batch depth ${batchDepth} (from env)`)
    }

    ctx.logger.debug(`${providerName}: uploading via ${socketPath}…`)
    const startedAt = Date.now()
    let lastReported = 0
    const resp = await callDaemon(
      socketPath,
      {
        op: 'upload',
        file: path,
        batch,
        depth: batchDepth,
        immutable: batchImmutable,
        key: signer,
        nonce: overlay ?? null,
        max_retries: retries ?? DEFAULT_MAX_RETRIES,
        concurrency: concurrency ?? DEFAULT_CONCURRENCY,
        raw: false,
        collection: true,
        // Ask the daemon to stream chunk progress; it is the only way to
        // tell a slow upload from a stuck one.
        progress: true,
        manifest_path: null,
        content_type: null,
        index_document: 'index.html',
        // Left unset, like `hoverfly upload` does: a missing path should
        // 404 rather than serve the index document.
        error_document: null,
        redundancy: redundancy ?? null,
      },
      (done, total) => {
        ctx.emit({
          type: 'upload:progress',
          provider: providerName,
          done,
          total,
        })
        // Throttle: the daemon reports per chunk, uploads have thousands.
        if (done - lastReported < 10 && done !== total) return
        lastReported = done
        const pct = total > 0 ? Math.round((done / total) * 100) : 0
        const secs = Math.round((Date.now() - startedAt) / 1000)
        ctx.logger.debug(
          `${providerName}: ${done}/${total} chunks (${pct}%) — ${secs}s`,
        )
      },
    )

    if (resp.status === 'err') {
      throw new DeployError(providerName, resp.message)
    }
    if (resp.status !== 'uploaded') {
      throw new DeployError(
        providerName,
        `unexpected daemon response: ${resp.status}`,
      )
    }

    return {
      cid: referenceToCIDString(`0x${resp.root}`),
      rID: resp.root,
    }
  } catch (e) {
    if (e instanceof PinningNotSupportedError || e instanceof DeployError)
      throw e
    throw new DeployError(providerName, (e as Error).message, { cause: e })
  }
}
