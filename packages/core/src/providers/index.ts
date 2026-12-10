// Node.js gets the daemon client; other runtimes a stub that throws, so
// `node:net` stays out of the browser-safe module graph.
import { uploadOnHoverfly } from '@omnipin/core/internal/hoverfly'
import type { Address } from 'ox/Address'
import type { Hex } from 'ox/Hex'
import type { Context } from '../context.js'
import { ProviderNotConfiguredError } from '../errors.js'
import type {
  PinStatus,
  Protocol,
  SupportedMethods,
  UploadResult,
} from '../types.js'
import { statusOn4everland, uploadOn4everland } from './ipfs/4everland.js'
import { pinOnAioz } from './ipfs/aioz.js'
import { type AlephChain, pinToAleph, statusOnAleph } from './ipfs/aleph.js'
import { statusOnFilebase, uploadOnFilebase } from './ipfs/filebase.js'
import { statusOnFilecoin, uploadToFilecoin } from './ipfs/filecoin.js'
import { statusOnFula, unpinOnFula, uploadOnFula } from './ipfs/fula.js'
import { unpinOnLighthouse, uploadOnLighthouse } from './ipfs/lighthouse.js'
import { statusOnPinata, unpinOnPinata, uploadOnPinata } from './ipfs/pinata.js'
import { pinOnQuicknode } from './ipfs/quicknode.js'
import { uploadToSimplePage } from './ipfs/simplepage.js'
import { specPin, specStatus, specUnpin } from './ipfs/spec.js'
import { uploadOnBee } from './swarm/bee.js'
import { uploadOnSwarmy } from './swarm/swarmy.js'

/** Credentials and options for every supported provider. */
export type ProvidersConfig = {
  filebase?: {
    token: string
    /** Bucket to upload into. Required when Filebase receives the CAR. */
    bucketName?: string
  }
  '4everland'?: { token: string }
  pinata?: { token: string }
  /** Any IPFS Pinning Service API compliant endpoint. */
  spec?: { token: string; url: string }
  quicknode?: { token: string }
  lighthouse?: { token: string }
  aleph?: {
    privateKey: Hex
    /** Chain the STORE message is signed for. Default: `ETH`. */
    chain?: AlephChain
  }
  simplepage?: {
    /** ENS name of the SimplePage site. */
    domain: string
  }
  filecoin?: {
    privateKey: Hex
    /** Default: `mainnet`. */
    chain?: 'mainnet' | 'calibration'
    /** Pin to this storage provider instead of picking one. */
    providerAddress?: Address
    /** Service URL of `providerAddress`. Requires `providerAddress`. */
    providerURL?: string
    /** Piece CID to look up in `status` when the CAR bytes are not at hand. */
    pieceCid?: string
    /** Create a new data set even when an active one exists. */
    forceNewDataset?: boolean
    /** Wall-clock budget for the SP to confirm the piece, in ms. */
    findPieceTimeoutMs?: number
  }
  aioz?: { apiKey: string; apiSecret: string }
  fula?: { token: string }
  swarmy?: { token: string }
  bee?: {
    /** Postage batch ID. */
    batchId: string
    /** Default: `http://localhost:1633`. */
    url?: string
  }
  /** Uploads through a local `hoverfly daemon`. Node.js only. */
  hoverfly?: {
    /** Postage batch ID. */
    batchId: string
    /** Private key of the batch owner, used to sign stamps. */
    key: string
    /** Overlay nonce that keeps the upload overlay stable across uploads. */
    nonce?: string
    /** UNIX socket of the daemon. */
    socket?: string
    /** Gnosis Chain RPC used to look up the batch. */
    rpcUrl?: string
    /** Batch depth. Read from the chain when omitted. */
    depth?: number
    immutable?: boolean
    redundancy?: string
    concurrency?: number
    retries?: number
    /** Skip checking that `key` owns the batch. */
    skipOwnerCheck?: boolean
  }
}

export type ProviderId = keyof ProvidersConfig

/** Arguments every provider receives from `deploy` and `pin`. */
export type TransferArgs = {
  cid: string
  name: string
  /** Whether this provider receives the bytes; the rest pin by CID. */
  first: boolean
  bytes?: Uint8Array<ArrayBuffer>
  size?: number
  /** Packed TAR on disk, for providers that upload by path (Hoverfly). */
  path?: string
  ctx: Context
}

export type ProviderDefinition<C> = {
  /** Display name, e.g. `Filebase`. */
  name: string
  protocol: Protocol
  supported: SupportedMethods
  upload: (config: C, args: TransferArgs) => Promise<UploadResult>
  status?: (
    config: C,
    args: { cid: string; bytes?: Uint8Array<ArrayBuffer>; ctx: Context },
  ) => Promise<{ pin: PinStatus }>
  unpin?: (
    config: C,
    args: { cid: string; ctx: Context },
  ) => Promise<{ success: boolean; cid: string }>
}

type Registry = {
  [K in ProviderId]-?: ProviderDefinition<NonNullable<ProvidersConfig[K]>>
}

const EMPTY = new Uint8Array()

/** Fill in the byte fields pin-only calls leave out. */
const withBytes = ({ bytes = EMPTY, size = 0, ...args }: TransferArgs) => ({
  ...args,
  bytes,
  size,
})

const specProviderName = 'Spec-compliant Pinning Service'

export const PROVIDERS: Registry = {
  filebase: {
    name: 'Filebase',
    protocol: 'ipfs',
    supported: 'both',
    upload: ({ token, bucketName }, args) =>
      uploadOnFilebase({
        ...withBytes(args),
        token,
        bucketName: bucketName as string,
      }),
    status: ({ token }, args) => statusOnFilebase({ ...args, auth: { token } }),
  },
  '4everland': {
    name: '4EVERLAND',
    protocol: 'ipfs',
    supported: 'pin',
    upload: ({ token }, args) => uploadOn4everland({ ...args, token }),
    status: ({ token }, args) =>
      statusOn4everland({ ...args, auth: { token } }),
    unpin: ({ token }, args) =>
      specUnpin({
        baseURL: 'https://api.4everland.dev',
        providerName: '4EVERLAND',
      })({ ...args, token }),
  },
  pinata: {
    name: 'Pinata',
    protocol: 'ipfs',
    supported: 'both',
    upload: ({ token }, args) => uploadOnPinata({ ...withBytes(args), token }),
    status: ({ token }, args) => statusOnPinata({ ...args, auth: { token } }),
    unpin: ({ token }, args) => unpinOnPinata({ ...args, token }),
  },
  spec: {
    name: 'Spec',
    protocol: 'ipfs',
    supported: 'pin',
    upload: ({ token, url }, args) =>
      specPin({
        ...args,
        token,
        baseURL: url,
        providerName: specProviderName,
      }),
    status: ({ token, url }, args) =>
      specStatus({ ...args, auth: { token }, baseURL: url }),
    unpin: ({ token, url }, args) =>
      specUnpin({ baseURL: url, providerName: specProviderName })({
        ...args,
        token,
      }),
  },
  quicknode: {
    name: 'QuickNode',
    protocol: 'ipfs',
    supported: 'pin',
    upload: ({ token }, args) => pinOnQuicknode({ ...withBytes(args), token }),
  },
  lighthouse: {
    name: 'Lighthouse',
    protocol: 'ipfs',
    supported: 'both',
    upload: ({ token }, args) =>
      uploadOnLighthouse({ ...withBytes(args), token }),
    unpin: ({ token }, args) => unpinOnLighthouse({ ...args, token }),
  },
  swarmy: {
    name: 'Swarmy',
    protocol: 'swarm',
    supported: 'upload',
    upload: ({ token }, args) => uploadOnSwarmy({ ...withBytes(args), token }),
  },
  bee: {
    name: 'Bee',
    protocol: 'swarm',
    supported: 'upload',
    upload: ({ batchId, url }, args) =>
      uploadOnBee({ ...withBytes(args), token: batchId, beeURL: url }),
  },
  hoverfly: {
    name: 'Hoverfly',
    protocol: 'swarm',
    supported: 'upload',
    upload: ({ batchId, ...config }, args) =>
      uploadOnHoverfly({ ...withBytes(args), ...config, token: batchId }),
  },
  aleph: {
    name: 'Aleph',
    protocol: 'ipfs',
    supported: 'pin',
    upload: ({ privateKey, chain = 'ETH' }, args) =>
      pinToAleph({ ...args, token: privateKey, chain }),
    status: ({ privateKey }, args) =>
      statusOnAleph({ ...args, auth: { token: privateKey } }),
  },
  simplepage: {
    name: 'SimplePage',
    protocol: 'ipfs',
    supported: 'upload',
    upload: ({ domain }, args) =>
      uploadToSimplePage({ ...withBytes(args), token: domain }),
  },
  filecoin: {
    name: 'Filecoin',
    protocol: 'ipfs',
    supported: 'both',
    upload: (config, args) =>
      uploadToFilecoin({
        ...withBytes(args),
        token: config.privateKey,
        filecoinChain: config.chain ?? 'mainnet',
        providerAddress: config.providerAddress,
        providerURL: config.providerURL,
        filecoinForceNewDataset: config.forceNewDataset,
        findPieceTimeoutMs: config.findPieceTimeoutMs,
      }),
    status: (config, args) =>
      statusOnFilecoin({
        ...args,
        auth: { token: config.privateKey },
        filecoinChain: config.chain,
        providerAddress: config.providerAddress,
        providerURL: config.providerURL,
        pieceCid: config.pieceCid,
      }),
  },
  aioz: {
    name: 'AIOZ',
    protocol: 'ipfs',
    supported: 'pin',
    upload: ({ apiKey, apiSecret }, args) =>
      pinOnAioz({ ...withBytes(args), token: `${apiKey}:${apiSecret}` }),
  },
  fula: {
    name: 'Fula',
    protocol: 'ipfs',
    supported: 'both',
    upload: ({ token }, args) => uploadOnFula({ ...withBytes(args), token }),
    status: ({ token }, args) => statusOnFula({ ...args, auth: { token } }),
    unpin: ({ token }, args) => unpinOnFula({ ...args, token }),
  },
}

/** A configured provider, ready to call. */
export type ResolvedProvider = {
  id: ProviderId
  name: string
  protocol: Protocol
  supported: SupportedMethods
  upload: (args: TransferArgs) => Promise<UploadResult>
  status?: (args: {
    cid: string
    bytes?: Uint8Array<ArrayBuffer>
    ctx: Context
  }) => Promise<{ pin: PinStatus }>
  unpin?: (args: {
    cid: string
    ctx: Context
  }) => Promise<{ success: boolean; cid: string }>
}

const bind = <K extends ProviderId>(
  id: K,
  config: NonNullable<ProvidersConfig[K]>,
): ResolvedProvider => {
  const definition = PROVIDERS[id] as unknown as ProviderDefinition<
    typeof config
  >
  const { status, unpin } = definition
  return {
    id,
    name: definition.name,
    protocol: definition.protocol,
    supported: definition.supported,
    upload: (args) => definition.upload(config, args),
    status: status && ((args) => status(config, args)),
    unpin: unpin && ((args) => unpin(config, args)),
  }
}

/**
 * Bind every configured provider to its config, in `PROVIDERS` order. With
 * `only`, bind just those providers in that order and throw
 * `ProviderNotConfiguredError` for any that has no config.
 */
export const resolveProviders = (
  config: ProvidersConfig,
  only?: readonly ProviderId[],
): ResolvedProvider[] => {
  const ids = only ?? (Object.keys(PROVIDERS) as ProviderId[])
  const providers: ResolvedProvider[] = []
  for (const id of ids) {
    const providerConfig = config[id]
    if (providerConfig) providers.push(bind(id, providerConfig))
    else if (only) throw new ProviderNotConfiguredError(PROVIDERS[id].name)
  }
  return providers
}

/** Providers that accept the CAR bytes come first, pin-only ones after. */
export const uploadCapableFirst = <T extends { supported: SupportedMethods }>(
  providers: T[],
): T[] =>
  providers.toSorted(
    (a, b) => Number(a.supported === 'pin') - Number(b.supported === 'pin'),
  )

export * from './ipfs/4everland.js'
export * from './ipfs/aioz.js'
export * from './ipfs/aleph.js'
export * from './ipfs/filebase.js'
export * from './ipfs/filecoin.js'
export * from './ipfs/fula.js'
export * from './ipfs/lighthouse.js'
export * from './ipfs/pinata.js'
export * from './ipfs/quicknode.js'
export * from './ipfs/s3.js'
export * from './ipfs/simplepage.js'
export * from './ipfs/spec.js'
export * from './swarm/bee.js'
export * from './swarm/swarmy.js'
