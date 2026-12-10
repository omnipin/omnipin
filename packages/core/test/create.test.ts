import * as assert from 'node:assert'
import { afterEach, describe, it } from 'node:test'
import { createContext, type OmnipinEvent } from '../src/context.js'
import { create } from '../src/create.js'
import { ProviderNotConfiguredError } from '../src/errors.js'
import { PROVIDERS, resolveProviders } from '../src/providers/index.js'
import { CID } from './helpers/providers.js'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe('resolveProviders', () => {
  it('binds only configured providers, in registry order', () => {
    const providers = resolveProviders({
      pinata: { token: 'p' },
      filebase: { token: 'f' },
    })
    assert.deepStrictEqual(
      providers.map((p) => [p.id, p.name, p.protocol, p.supported]),
      [
        ['filebase', 'Filebase', 'ipfs', 'both'],
        ['pinata', 'Pinata', 'ipfs', 'both'],
      ],
    )
  })

  it('keeps the order of `only` and rejects unconfigured providers', () => {
    const config = { pinata: { token: 'p' }, filebase: { token: 'f' } }
    assert.deepStrictEqual(
      resolveProviders(config, ['pinata', 'filebase']).map((p) => p.id),
      ['pinata', 'filebase'],
    )
    assert.throws(
      () => resolveProviders(config, ['lighthouse']),
      ProviderNotConfiguredError,
    )
  })

  it('exposes status and unpin only where the provider has them', () => {
    const [quicknode, pinata] = resolveProviders({
      quicknode: { token: 'q' },
      pinata: { token: 'p' },
    }).toSorted((a) => (a.id === 'quicknode' ? -1 : 1))
    assert.strictEqual(quicknode.status, undefined)
    assert.strictEqual(quicknode.unpin, undefined)
    assert.ok(pinata.status)
    assert.ok(pinata.unpin)
  })

  it('every registry entry has a display name and protocol', () => {
    for (const [id, p] of Object.entries(PROVIDERS)) {
      assert.ok(p.name, id)
      assert.ok(p.protocol === 'ipfs' || p.protocol === 'swarm', id)
    }
  })
})

describe('createContext', () => {
  it('is silent without a logger', () => {
    const ctx = createContext()
    ctx.logger.info('nothing')
    ctx.emit({ type: 'finality:end', label: 'bridge' })
  })

  it('falls back to info for start and success', () => {
    const lines: string[] = []
    const ctx = createContext({
      logger: {
        debug: () => {},
        info: (msg) => lines.push(`info:${msg}`),
        warn: () => {},
        error: () => {},
      },
    })
    ctx.logger.start('a')
    ctx.logger.success('b')
    assert.deepStrictEqual(lines, ['info:a', 'info:b'])
  })

  it('calls logger methods with their `this`', () => {
    const logger = {
      lines: [] as unknown[],
      debug(...args: unknown[]) {
        this.lines.push(...args)
      },
      info(...args: unknown[]) {
        this.lines.push(...args)
      },
      warn() {},
      error() {},
    }
    createContext({ logger }).logger.info('kept')
    assert.deepStrictEqual(logger.lines, ['kept'])
  })
})

describe('create', () => {
  it('runs operations through the configured providers and context', async () => {
    const urls: string[] = []
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return Object.defineProperty(
        Response.json({ status: 'queued', pin: { cid: CID } }),
        'url',
        { value: String(input) },
      )
    }) as typeof fetch

    const events: OmnipinEvent[] = []
    const client = create({
      providers: { spec: { token: 't', url: 'https://psa.example.com' } },
      onEvent: (e) => events.push(e),
    })

    assert.deepStrictEqual(
      client.providers.map((p) => p.id),
      ['spec'],
    )
    assert.strictEqual(client.protocol, 'ipfs')

    const { providers } = await client.pin(CID)
    assert.deepStrictEqual(providers, [{ provider: 'spec', name: 'Spec' }])
    assert.deepStrictEqual(urls, ['https://psa.example.com/pins'])
    assert.deepStrictEqual(
      events.map((e) => e.type),
      ['provider:start', 'request', 'provider:end'],
    )
  })

  it('reports Swarm when a Swarm provider is configured', () => {
    const client = create({
      providers: { pinata: { token: 'p' }, bee: { batchId: '00' } },
    })
    assert.strictEqual(client.protocol, 'swarm')
  })
})
