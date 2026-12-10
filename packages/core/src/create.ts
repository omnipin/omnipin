import { type ContextOptions, createContext } from './context.js'
import {
  type DeployInput,
  type DeployOptions,
  deploy,
  pickProtocol,
} from './deploy.js'
import { type PinOptions, pin, status, unpin } from './pin.js'
import {
  type ProviderId,
  type ProvidersConfig,
  resolveProviders,
} from './providers/index.js'

export type CreateOptions = ContextOptions & {
  /** Credentials for the providers to use. */
  providers: ProvidersConfig
}

/** Restrict an operation to these providers, in this order. */
type Only = { providers?: readonly ProviderId[] }

/**
 * Create an Omnipin client bound to a set of providers and a logger.
 *
 * @example
 * ```ts
 * import * as omnipin from '@omnipin/core'
 * import { packDirectory } from '@omnipin/core/fs'
 *
 * const client = omnipin.create({
 *   providers: { pinata: { token: process.env.PINATA_TOKEN! } },
 *   logger: console,
 * })
 * const { cid } = await client.deploy(await packDirectory('./dist'))
 * ```
 */
export const create = ({
  providers: config,
  ...contextOptions
}: CreateOptions) => {
  const ctx = createContext(contextOptions)
  const select = (only?: readonly ProviderId[]) =>
    resolveProviders(config, only)

  return {
    ctx,
    /** Every configured provider. */
    providers: select(),
    /** Swarm when any Swarm provider is configured, IPFS otherwise. */
    get protocol() {
      return pickProtocol(select())
    },
    deploy: (
      input: DeployInput,
      { providers, ...options }: Omit<DeployOptions, 'ctx'> & Only = {},
    ) => deploy(select(providers), input, { ...options, ctx }),
    pin: (
      cid: string,
      { providers, ...options }: Omit<PinOptions, 'ctx'> & Only = {},
    ) => pin(select(providers), cid, { ...options, ctx }),
    status: (
      cid: string,
      {
        providers,
        ...options
      }: { bytes?: Uint8Array<ArrayBuffer> } & Only = {},
    ) => status(select(providers), cid, { ...options, ctx }),
    unpin: (cid: string, { providers }: Only = {}) =>
      unpin(select(providers), cid, { ctx }),
  }
}

export type Client = ReturnType<typeof create>
