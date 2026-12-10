import {
  type Context,
  createContext,
  type HttpMethod,
  type OmnipinEvent,
  type SupportedMethods,
} from '@omnipin/core'
import { isTTY } from '../constants.js'
import { AsciiBar, styleText } from '../deps.js'

const responseStatus = (status: number) => {
  if (status < 300) return styleText('bgGreen', status.toString())
  else if (status < 400) return styleText('bgYellow', status.toString())
  else return styleText('bgRed', status.toString())
}

export const logger = {
  start(...args: unknown[]) {
    console.log('📦', ...args)
  },
  info(...args: unknown[]) {
    console.info('🟢', ...args)
  },
  error(...args: unknown[]) {
    console.error('🚨', ...args)
  },
  warn(...args: unknown[]) {
    console.warn('⚠️', ...args)
  },
  success(...args: unknown[]) {
    console.log('✔', ...args)
  },
  request(method: HttpMethod, url: string, status: number) {
    if (isTTY)
      console.log(
        '\n',
        method === 'GET'
          ? styleText('cyan', method)
          : styleText('green', method),
        url,
        responseStatus(status),
      )
    else console.log('\n', method, url, status)
  },
  text(...args: unknown[]) {
    console.log(...args)
  },
}

export const deployMessage = (provider: string, supports: SupportedMethods) => {
  switch (supports) {
    case 'pin':
      return `📌 to ${provider}`
    case 'upload':
      return `💾 to ${provider}`
    case 'both':
      return `💾 and 📌 to ${provider}`
  }
}

/** Format a millisecond span as `m:ss` for the countdown line. */
const formatCountdown = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

/**
 * Show an Axelar-style "waiting for finality" countdown while a bridge leg
 * waits for source-chain finality.
 *
 * On a TTY this rewrites a single line each second — counting 15:00 → 0:00 for
 * Ethereum, then flipping to a "finalized; waiting for relayer" elapsed timer —
 * so the wait looks like axelarscan's finality step instead of a wall of
 * repeated log lines. Off a TTY it emits one note and stays quiet.
 */
const finalityCountdown = () => {
  let timer: ReturnType<typeof setInterval> | undefined
  return {
    start(label: string, durationMs: number) {
      // Non-TTY (CI, pipes): a per-second redraw would just spam lines, so
      // emit a single note and run quietly.
      if (!isTTY) {
        logger.info(
          `${label} leg: waiting ~${Math.round(durationMs / 60_000)} min for source-chain finality…`,
        )
        return
      }
      const startedAt = Date.now()
      const render = () => {
        const remaining = durationMs - (Date.now() - startedAt)
        const line =
          remaining > 0
            ? `⏳ ${label} leg: waiting for finality… ${formatCountdown(remaining)} remaining`
            : `⏳ ${label} leg: finalized; waiting for relayer… ${Math.round(-remaining / 1000)}s`
        process.stdout.cursorTo(0)
        process.stdout.write(line)
        process.stdout.clearLine(1)
      }
      render()
      timer = setInterval(render, 1_000)
    },
    end() {
      if (!timer) return
      clearInterval(timer)
      timer = undefined
      // Drop the countdown line so the following success log starts clean.
      process.stdout.cursorTo(0)
      process.stdout.clearLine(0)
    },
  }
}

/**
 * Library context that prints through the CLI logger. Debug logs and request
 * traces only show with `--verbose`; verbose runs skip the finality countdown
 * since every relayer poll is already logged.
 */
export const createCliContext = ({
  verbose = false,
  onEvent,
}: {
  verbose?: boolean
  onEvent?: (event: OmnipinEvent) => void
} = {}): Context => {
  const countdown = finalityCountdown()
  return createContext({
    logger: {
      ...logger,
      debug: verbose ? logger.text : () => {},
    },
    onEvent: (event) => {
      switch (event.type) {
        case 'request':
          if (verbose) logger.request(event.method, event.url, event.status)
          break
        case 'finality:start':
          if (!verbose) countdown.start(event.label, event.durationMs)
          break
        case 'finality:end':
          countdown.end()
          break
      }
      onEvent?.(event)
    },
  })
}

/**
 * Progress bar over the providers of a `deploy` or `pin` run, driven by the
 * library's provider events. `undefined` off a TTY.
 */
export const providerProgressBar = (
  total: number,
  method?: SupportedMethods,
): ((event: OmnipinEvent) => void) | undefined => {
  if (!isTTY) return undefined
  const bar = new AsciiBar({
    total,
    hideCursor: false,
    enableSpinner: true,
    width: process.stdout.columns - 30,
  })
  let done = 0
  return (event) => {
    switch (event.type) {
      case 'provider:start':
        bar.update(done, deployMessage(event.name, method ?? event.supported))
        break
      case 'provider:skip':
        bar.update(++done, `⏭ ${event.name} (already pinned)`)
        break
      case 'provider:end':
        bar.update(++done)
        break
    }
  }
}
