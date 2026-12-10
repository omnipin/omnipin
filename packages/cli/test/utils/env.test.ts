import * as assert from 'node:assert'
import { afterEach, describe, it } from 'node:test'
import {
  AllProvidersFailedError,
  MissingConfigError,
  NoProvidersError,
  PROVIDERS,
  ProviderNotConfiguredError,
  UnknownProviderError,
} from '@omnipin/core'
import { MissingKeyError } from '../../src/errors.js'
import {
  findEnvVarProviderName,
  parseBoolean,
  parseNumber,
  parseTokensFromEnv,
  providerIdsFromNames,
  providersFromEnv,
  resolveCliProviders,
  resolveSignerKey,
  TOKEN_ENV,
  toCliError,
  tokensToProviderNames,
} from '../../src/utils/env.js'

const SAVED_ENV = { ...process.env }

describe('env utils', () => {
  afterEach(() => {
    process.env = { ...SAVED_ENV }
  })

  describe('parseTokensFromEnv', () => {
    it('strips OMNIPIN_ prefix and returns known tokens', () => {
      process.env = {
        OMNIPIN_PINATA_TOKEN: 'pinata-key',
        OMNIPIN_AIOZ_TOKEN: 'aioz-key',
      }
      const tokens = parseTokensFromEnv()
      assert.strictEqual(tokens.get('PINATA_TOKEN'), 'pinata-key')
      assert.strictEqual(tokens.get('AIOZ_TOKEN'), 'aioz-key')
    })

    it('skips empty or falsy values', () => {
      process.env = {
        OMNIPIN_PINATA_TOKEN: '',
        OMNIPIN_AIOZ_TOKEN: 'aioz-key',
      }
      const tokens = parseTokensFromEnv()
      assert.strictEqual(tokens.has('PINATA_TOKEN'), false)
      assert.strictEqual(tokens.get('AIOZ_TOKEN'), 'aioz-key')
    })

    it('skips non-OMNIPIN_ env vars', () => {
      process.env = {
        PATH: '/usr/bin',
        HOME: '/root',
        OMNIPIN_PINATA_TOKEN: 'pinata-key',
      }
      const tokens = parseTokensFromEnv()
      assert.strictEqual(tokens.get('PINATA_TOKEN'), 'pinata-key')
      assert.strictEqual(tokens.has('PATH'), false)
      assert.strictEqual(tokens.has('HOME'), false)
    })
  })

  describe('parseNumber', () => {
    it('parses numeric values', () => {
      assert.strictEqual(parseNumber('8'), 8)
      assert.strictEqual(parseNumber('0'), 0)
      assert.strictEqual(parseNumber('20.5'), 20.5)
    })

    it('returns undefined for missing or non-numeric values', () => {
      assert.strictEqual(parseNumber(undefined), undefined)
      assert.strictEqual(parseNumber(''), undefined)
      assert.strictEqual(parseNumber('many'), undefined)
      assert.strictEqual(parseNumber('Infinity'), undefined)
    })
  })

  describe('parseBoolean', () => {
    it('parses truthy values', () => {
      for (const value of ['1', 'true', 'TRUE', 'yes', 'on'])
        assert.strictEqual(parseBoolean(value), true, value)
    })

    it('parses falsy values', () => {
      for (const value of ['0', 'false', 'FALSE', 'no', 'off'])
        assert.strictEqual(parseBoolean(value), false, value)
    })

    it('returns undefined for missing or unrecognized values', () => {
      assert.strictEqual(parseBoolean(undefined), undefined)
      assert.strictEqual(parseBoolean(''), undefined)
      assert.strictEqual(parseBoolean('maybe'), undefined)
    })
  })

  describe('tokensToProviderNames', () => {
    it('maps known token keys to provider names', () => {
      const result = tokensToProviderNames([
        'PINATA_TOKEN',
        'AIOZ_TOKEN',
        'FILECOIN_TOKEN',
      ])
      assert.deepStrictEqual(result, ['Pinata', 'AIOZ', 'Filecoin'])
    })

    it('throws UnknownProviderError for unknown _TOKEN keys', () => {
      assert.throws(
        () => tokensToProviderNames(['PINATA_TOKEN', 'FAKE_TOKEN']),
        /Unknown provider FAKE_TOKEN/,
      )
    })

    it('silently skips unknown keys without _TOKEN suffix', () => {
      const result = tokensToProviderNames([
        'PINATA_TOKEN',
        'SOME_OTHER_VAR',
        'AIOZ_TOKEN',
      ])
      assert.deepStrictEqual(result, ['Pinata', 'AIOZ'])
    })

    it('returns empty array for empty input', () => {
      const result = tokensToProviderNames([])
      assert.deepStrictEqual(result, [])
    })
  })

  describe('findEnvVarProviderName', () => {
    it('finds the token key for a known provider', () => {
      assert.strictEqual(findEnvVarProviderName('Pinata'), 'PINATA_TOKEN')
    })

    it('throws for an unknown provider', () => {
      assert.throws(
        () => findEnvVarProviderName('NonExistent'),
        /Unknown provider/,
      )
      assert.throws(() => findEnvVarProviderName(''), /Unknown provider/)
    })
  })

  describe('resolveSignerKey', () => {
    const PROVIDER_KEY = '0xprovider'
    const PK = '0xpk'

    it('prefers the provider-specific key over OMNIPIN_PK', () => {
      process.env = {
        OMNIPIN_FILECOIN_TOKEN: PROVIDER_KEY,
        OMNIPIN_PK: PK,
      }
      assert.strictEqual(resolveSignerKey('Filecoin'), PROVIDER_KEY)
    })

    it('falls back to OMNIPIN_PK when the provider key is unset', () => {
      process.env = { OMNIPIN_PK: PK }
      assert.strictEqual(resolveSignerKey('Filecoin'), PK)
    })

    it('resolves the AIOZ provider key', () => {
      process.env = { OMNIPIN_AIOZ_TOKEN: PROVIDER_KEY }
      assert.strictEqual(resolveSignerKey('AIOZ'), PROVIDER_KEY)
    })

    it('throws MissingKeyError naming the provider var when nothing is set', () => {
      process.env = {}
      assert.throws(() => resolveSignerKey('Filecoin'), MissingKeyError)
      assert.throws(
        () => resolveSignerKey('Filecoin'),
        /OMNIPIN_FILECOIN_TOKEN/,
      )
    })
  })

  describe('TOKEN_ENV', () => {
    it('covers every provider in the registry', () => {
      assert.deepStrictEqual(
        Object.keys(TOKEN_ENV).sort(),
        Object.keys(PROVIDERS).sort(),
      )
    })
  })

  describe('providersFromEnv', () => {
    it('builds typed config from env vars and flags', () => {
      const env = new Map([
        ['PINATA_TOKEN', 'pinata'],
        ['AIOZ_TOKEN', 'key:secret'],
        ['FILEBASE_TOKEN', 'filebase'],
        ['FILEBASE_BUCKET_NAME', 'bucket'],
        ['FILECOIN_TOKEN', '0xabc'],
        ['FILECOIN_SP_ADDRESS', '0xsp'],
        ['FILECOIN_FINDPIECE_TIMEOUT_MS', '60000'],
        ['HOVERFLY_TOKEN', 'batch'],
        ['HOVERFLY_KEY', '0xkey'],
        ['HOVERFLY_DEPTH', '20'],
        ['HOVERFLY_NO_OWNER_CHECK', 'yes'],
        ['SIMPLEPAGE_TOKEN', 'site.eth'],
      ])
      const config = providersFromEnv(env, { filecoinChain: 'calibration' })
      assert.deepStrictEqual(config.pinata, { token: 'pinata' })
      assert.deepStrictEqual(config.aioz, {
        apiKey: 'key',
        apiSecret: 'secret',
      })
      assert.deepStrictEqual(config.filebase, {
        token: 'filebase',
        bucketName: 'bucket',
      })
      assert.strictEqual(config.filecoin?.chain, 'calibration')
      assert.strictEqual(config.filecoin?.providerAddress, '0xsp')
      assert.strictEqual(config.filecoin?.findPieceTimeoutMs, 60_000)
      assert.strictEqual(config.hoverfly?.depth, 20)
      assert.strictEqual(config.hoverfly?.skipOwnerCheck, true)
      assert.deepStrictEqual(config.simplepage, { domain: 'site.eth' })
      assert.strictEqual(config.lighthouse, undefined)
    })

    it('rejects unknown provider tokens', () => {
      assert.throws(
        () => providersFromEnv(new Map([['FAKE_TOKEN', 'x']])),
        UnknownProviderError,
      )
    })
  })

  describe('providerIdsFromNames', () => {
    it('maps display names to provider IDs', () => {
      assert.deepStrictEqual(providerIdsFromNames('Pinata, 4EVERLAND'), [
        'pinata',
        '4everland',
      ])
      assert.throws(() => providerIdsFromNames('Nope'), /Unknown provider/)
    })
  })

  describe('resolveCliProviders', () => {
    it('throws NoProvidersError without tokens', () => {
      process.env = {}
      assert.throws(() => resolveCliProviders(), NoProvidersError)
    })

    it('names the missing token for a listed provider', () => {
      process.env = { OMNIPIN_PINATA_TOKEN: 'p' }
      assert.throws(
        () => resolveCliProviders('Lighthouse'),
        /OMNIPIN_LIGHTHOUSE_TOKEN is missing/,
      )
    })

    it('requires OMNIPIN_SPEC_URL for the Spec provider', () => {
      process.env = { OMNIPIN_SPEC_TOKEN: 's' }
      assert.throws(() => resolveCliProviders(), /OMNIPIN_SPEC_URL is missing/)
    })
  })

  describe('toCliError', () => {
    it('names the env var behind a missing config field', () => {
      const error = toCliError(new MissingConfigError('Filebase', 'bucketName'))
      assert.ok(error instanceof MissingKeyError)
      assert.match(error.message, /OMNIPIN_FILEBASE_BUCKET_NAME/)
      assert.match(
        (toCliError(new ProviderNotConfiguredError('Pinata')) as Error).message,
        /OMNIPIN_PINATA_TOKEN/,
      )
    })

    it('rewrites the errors inside AllProvidersFailedError', () => {
      const error = toCliError(
        new AllProvidersFailedError('deploy', [
          new MissingConfigError('Hoverfly', 'key'),
        ]),
      ) as AllProvidersFailedError
      assert.match(error.errors[0].message, /OMNIPIN_HOVERFLY_KEY/)
    })

    it('passes other errors through', () => {
      const error = new Error('boom')
      assert.strictEqual(toCliError(error), error)
    })
  })
})
