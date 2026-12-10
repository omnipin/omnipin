import {
  AllProvidersFailedError,
  MissingConfigError,
  NoProvidersError,
  PROVIDERS,
  type ProviderId,
  ProviderNotConfiguredError,
  type ProvidersConfig,
  type ResolvedProvider,
  resolveProviders,
  UnknownProviderError,
} from '@omnipin/core'
import type { Address } from 'ox/Address'
import type { Hex } from 'ox/Hex'
import { MissingKeyError } from '../errors.js'

export const parseTokensFromEnv = (): Map<string, string> => {
  const tokens = new Map<string, string>()

  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('OMNIPIN_') && value) tokens.set(key.slice(8), value)
  }
  return tokens
}

/**
 * Parse an env var as a number.
 *
 * @returns The number, or `undefined` when unset or not a finite number.
 */
export const parseNumber = (value: string | undefined): number | undefined => {
  if (!value) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

/**
 * Parse an env var as a boolean.
 *
 * @returns `true` for `1`/`true`/`yes`/`on`, `false` for `0`/`false`/`no`/`off`,
 *   `undefined` when unset or not a recognised value.
 */
export const parseBoolean = (
  value: string | undefined,
): boolean | undefined => {
  if (!value) return undefined
  const normalized = value.trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false
  return undefined
}

/** Env var (minus `OMNIPIN_`) that enables each provider. */
export const TOKEN_ENV: Record<ProviderId, string> = {
  filebase: 'FILEBASE_TOKEN',
  '4everland': '4EVERLAND_TOKEN',
  pinata: 'PINATA_TOKEN',
  spec: 'SPEC_TOKEN',
  quicknode: 'QUICKNODE_TOKEN',
  lighthouse: 'LIGHTHOUSE_TOKEN',
  aleph: 'ALEPH_TOKEN',
  simplepage: 'SIMPLEPAGE_TOKEN',
  filecoin: 'FILECOIN_TOKEN',
  aioz: 'AIOZ_TOKEN',
  fula: 'FULA_TOKEN',
  swarmy: 'SWARMY_TOKEN',
  bee: 'BEE_TOKEN',
  hoverfly: 'HOVERFLY_TOKEN',
}

/** Env vars behind provider config fields that are not the token. */
const FIELD_ENV: Partial<Record<`${ProviderId}.${string}`, string>> = {
  'filebase.bucketName': 'FILEBASE_BUCKET_NAME',
  'spec.url': 'SPEC_URL',
  'filecoin.providerAddress': 'FILECOIN_SP_ADDRESS',
  'hoverfly.key': 'HOVERFLY_KEY',
}

const providerIdByName = (name: string): ProviderId | undefined =>
  (Object.keys(PROVIDERS) as ProviderId[]).find(
    (id) => PROVIDERS[id].name === name,
  )

const providerIdByToken = (key: string): ProviderId | undefined =>
  (Object.keys(TOKEN_ENV) as ProviderId[]).find((id) => TOKEN_ENV[id] === key)

// ESTUARY_TOKEN => Estuary
export const tokensToProviderNames = (
  keys: IterableIterator<string> | string[],
): string[] => {
  const providers: string[] = []
  for (const key of keys) {
    const id = providerIdByToken(key)
    if (id) providers.push(PROVIDERS[id].name)
    else if (key.includes('_TOKEN')) throw new UnknownProviderError(key)
  }
  return providers
}

/**
 * Estuary => ESTUARY_TOKEN
 */
export const findEnvVarProviderName = (provider: string): string => {
  const id = providerIdByName(provider)
  if (id) return TOKEN_ENV[id]
  const known = Object.values(PROVIDERS)
    .map((p) => p.name)
    .join(', ')
  throw new Error(`Unknown provider: '${provider}'. Known providers: ${known}`)
}

/** Map `--providers` display names to provider IDs. */
export const providerIdsFromNames = (list: string): ProviderId[] =>
  list
    .split(',')
    .map((name) => name.trim())
    .map((name) => {
      findEnvVarProviderName(name)
      return providerIdByName(name) as ProviderId
    })

/** CLI flags that end up in provider config. */
export type ProviderFlags = {
  filecoinChain?: 'mainnet' | 'calibration'
  filecoinForceNewDataset?: boolean
}

/**
 * Build the library provider config from `OMNIPIN_*` env vars. Only
 * providers whose token is set are included.
 *
 * @throws {UnknownProviderError} For an `OMNIPIN_*_TOKEN` that names no
 *   provider.
 */
export const providersFromEnv = (
  env: Map<string, string> = parseTokensFromEnv(),
  flags: ProviderFlags = {},
): ProvidersConfig => {
  tokensToProviderNames(env.keys())
  const get = (key: string) => env.get(key)
  const token = (id: ProviderId) => get(TOKEN_ENV[id])
  const config: ProvidersConfig = {}

  const tokenOnly = [
    '4everland',
    'pinata',
    'quicknode',
    'lighthouse',
    'fula',
    'swarmy',
  ] as const
  for (const id of tokenOnly) {
    const value = token(id)
    if (value) config[id] = { token: value }
  }

  const filebase = token('filebase')
  if (filebase)
    config.filebase = {
      token: filebase,
      bucketName: get('FILEBASE_BUCKET_NAME'),
    }

  const spec = token('spec')
  if (spec) config.spec = { token: spec, url: get('SPEC_URL') as string }

  const aleph = token('aleph')
  if (aleph)
    config.aleph = {
      privateKey: aleph as Hex,
      chain: get('ALEPH_CHAIN') as 'ETH' | 'AVAX' | 'BASE' | undefined,
    }

  const simplepage = token('simplepage')
  if (simplepage) config.simplepage = { domain: simplepage }

  const filecoin = token('filecoin')
  if (filecoin)
    config.filecoin = {
      privateKey: filecoin as Hex,
      chain: flags.filecoinChain,
      providerAddress: get('FILECOIN_SP_ADDRESS') as Address | undefined,
      providerURL: get('FILECOIN_SP_URL'),
      pieceCid: get('FILECOIN_PIECE_CID'),
      forceNewDataset: flags.filecoinForceNewDataset,
      findPieceTimeoutMs: parseNumber(get('FILECOIN_FINDPIECE_TIMEOUT_MS')),
    }

  const aioz = token('aioz')
  if (aioz) {
    // `key:secret`; a malformed token is reported by the provider itself
    const [apiKey = '', apiSecret = ''] = aioz.split(':')
    config.aioz = { apiKey, apiSecret }
  }

  const bee = token('bee')
  if (bee) config.bee = { batchId: bee, url: get('BEE_URL') }

  const hoverfly = token('hoverfly')
  if (hoverfly)
    config.hoverfly = {
      batchId: hoverfly,
      key: get('HOVERFLY_KEY') as string,
      nonce: get('HOVERFLY_NONCE'),
      socket: get('HOVERFLY_SOCKET'),
      rpcUrl: get('HOVERFLY_RPC_URL'),
      depth: parseNumber(get('HOVERFLY_DEPTH')),
      immutable: parseBoolean(get('HOVERFLY_IMMUTABLE')),
      redundancy: get('HOVERFLY_REDUNDANCY'),
      concurrency: parseNumber(get('HOVERFLY_CONCURRENCY')),
      retries: parseNumber(get('HOVERFLY_RETRIES')),
      skipOwnerCheck: parseBoolean(get('HOVERFLY_NO_OWNER_CHECK')),
    }

  return config
}

/**
 * Check the selected providers have the env vars the library cannot default.
 *
 * @throws {MissingKeyError}
 */
export const assertProviderEnv = (
  config: ProvidersConfig,
  ids: readonly ProviderId[],
): void => {
  if (ids.includes('spec') && config.spec && !config.spec.url)
    throw new MissingKeyError('SPEC_URL')
}

/** Rewrite library config errors in terms of the env vars behind them. */
export const toCliError = (error: unknown): unknown => {
  if (error instanceof ProviderNotConfiguredError) {
    const id = providerIdByName(error.providerName)
    if (id) return new MissingKeyError(TOKEN_ENV[id])
  }
  if (error instanceof MissingConfigError) {
    const id = providerIdByName(error.providerName)
    const env = id && FIELD_ENV[`${id}.${error.field}`]
    if (env) return new MissingKeyError(env)
  }
  if (error instanceof AllProvidersFailedError) {
    const mapped = new AllProvidersFailedError(
      error.operation,
      error.errors.map((e) => toCliError(e) as Error),
    )
    mapped.stack = error.stack
    return mapped
  }
  return error
}

/**
 * Resolve the signing key for an onchain action (`deposit`, `bridge`).
 *
 * Providers whose wallet key is configured under a provider-specific env var
 * for `deploy` (e.g. Filecoin uses `OMNIPIN_FILECOIN_TOKEN`) reuse that same
 * variable here so users only manage a single key per provider. The generic
 * `OMNIPIN_PK` is always accepted as a fallback.
 *
 * @param provider - Provider display name (e.g. `Filecoin`).
 * @returns The resolved private key.
 * @throws {MissingKeyError} If neither the provider-specific key nor
 *   `OMNIPIN_PK` is set. The error names the provider-specific variable when
 *   the provider has one.
 */
export const resolveSignerKey = (provider: string): Hex => {
  const providerEnvKey = `OMNIPIN_${findEnvVarProviderName(provider)}`
  const providerKey = process.env[providerEnvKey] as Hex | undefined
  if (providerKey) return providerKey

  const pk = process.env.OMNIPIN_PK as Hex | undefined
  if (pk) return pk

  throw new MissingKeyError(findEnvVarProviderName(provider))
}

/**
 * Resolve the signing key for Fula's onchain `deposit`.
 *
 * Unlike Filecoin (whose `OMNIPIN_FILECOIN_TOKEN` *is* a private key), Fula's
 * `OMNIPIN_FULA_TOKEN` holds the pinning-service JWT, not a wallet key — so it
 * must never be used to sign. The wallet key is read from the dedicated
 * `OMNIPIN_FULA_PK`, falling back to the generic `OMNIPIN_PK`.
 *
 * @throws {MissingKeyError} If neither `OMNIPIN_FULA_PK` nor `OMNIPIN_PK` is set.
 */
export const resolveFulaSignerKey = (): Hex => {
  const fulaPk = process.env.OMNIPIN_FULA_PK as Hex | undefined
  if (fulaPk) return fulaPk

  const pk = process.env.OMNIPIN_PK as Hex | undefined
  if (pk) return pk

  throw new MissingKeyError('FULA_PK')
}

/**
 * Providers configured through `OMNIPIN_*` env vars, narrowed to the
 * `--providers` list when given.
 *
 * @throws {MissingKeyError} If a listed provider has no token, or a selected
 *   provider lacks a required env var.
 * @throws {NoProvidersError} If no provider is configured.
 */
export const resolveCliProviders = (
  list?: string,
  flags?: ProviderFlags,
): ResolvedProvider[] => {
  const config = providersFromEnv(parseTokensFromEnv(), flags)
  let providers: ResolvedProvider[]
  try {
    providers = resolveProviders(
      config,
      list ? providerIdsFromNames(list) : undefined,
    )
  } catch (e) {
    throw toCliError(e)
  }
  if (!providers.length) throw new NoProvidersError()
  assertProviderEnv(
    config,
    providers.map((p) => p.id),
  )
  return providers
}
