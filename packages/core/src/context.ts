import type { ProviderId } from './providers/index.js'
import type { SupportedMethods } from './types.js'

/**
 * Console-compatible logger. `console`, consola and pino-style loggers all fit.
 * `start` and `success` mark progress milestones and fall back to `info`.
 */
export type Logger = {
  debug(...args: unknown[]): void
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
  start?(...args: unknown[]): void
  success?(...args: unknown[]): void
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type OmnipinEvent =
  /** An HTTP request to a provider API finished. */
  | { type: 'request'; method: HttpMethod; url: string; status: number }
  /** A bridge leg started waiting for source-chain finality. */
  | { type: 'finality:start'; label: string; durationMs: number }
  /** The finality wait started by `finality:start` is over. */
  | { type: 'finality:end'; label: string }
  /** Upload progress reported by a provider, in provider-defined units. */
  | { type: 'upload:progress'; provider: string; done: number; total: number }
  /** `deploy` / `pin` started sending to a provider. */
  | {
      type: 'provider:start'
      provider: ProviderId
      name: string
      supported: SupportedMethods
    }
  /** `deploy` skipped a provider that already pins the CID. */
  | { type: 'provider:skip'; provider: ProviderId; name: string }
  /** A provider finished, successfully unless `error` is set. */
  | { type: 'provider:end'; provider: ProviderId; name: string; error?: Error }

export type ContextOptions = {
  /** Receives human-readable progress. Silent by default. */
  logger?: Logger
  /** Receives structured events. Ignored by default. */
  onEvent?: (event: OmnipinEvent) => void
}

/** Logging and event sinks threaded through every library call. */
export type Context = {
  logger: Required<Logger>
  emit: (event: OmnipinEvent) => void
}

const noop = () => {}

export const createContext = ({
  logger,
  onEvent,
}: ContextOptions = {}): Context => {
  if (!logger)
    return {
      logger: {
        debug: noop,
        info: noop,
        warn: noop,
        error: noop,
        start: noop,
        success: noop,
      },
      emit: onEvent ?? noop,
    }
  // Call through the logger so methods that rely on `this` keep working
  const info = (...args: unknown[]) => logger.info(...args)
  return {
    logger: {
      debug: (...args) => logger.debug(...args),
      info,
      warn: (...args) => logger.warn(...args),
      error: (...args) => logger.error(...args),
      start: logger.start ? (...args) => logger.start?.(...args) : info,
      success: logger.success ? (...args) => logger.success?.(...args) : info,
    },
    emit: onEvent ?? noop,
  }
}

/** Context that drops all logs and events. */
export const silentContext: Context = createContext()

/** Emit a `request` event for a finished fetch. */
export const emitRequest = (
  ctx: Context,
  method: HttpMethod,
  res: Response,
): void =>
  ctx.emit({ type: 'request', method, url: res.url, status: res.status })
