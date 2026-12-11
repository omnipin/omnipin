import * as assert from 'node:assert'
import { afterEach, describe, it } from 'node:test'
import type { HttpRequest } from '@smithy/types'
import {
  createBucket,
  fromEnv,
  generateFilebaseRequestOptions,
  parseUrl,
  presignRequest,
  type RequestOptions,
} from '../src/utils.ts'

describe('parseUrl', () => {
  describe('should return the correct parsed URL', () => {
    it('with protocol', () => {
      const url = 'https://example.com/path'
      const parsedUrl = parseUrl(url)
      assert.deepStrictEqual(parsedUrl.protocol, 'https:')
      assert.deepStrictEqual(parsedUrl.hostname, 'example.com')
    })
    it('with port', () => {
      const url = 'http://example.com:8080/path'
      const parsedUrl = parseUrl(url)
      assert.deepStrictEqual(parsedUrl.port, 8080)
    })
  })

  it('should throw error for invalid URL', () => {
    const url = 'not a valid url'
    assert.throws(() => {
      parseUrl(url)
    })
  })
})

describe('presignRequest', () => {
  it('should return a signed request', (t) => {
    // Freeze the clock: the expected date is read after signing and would
    // differ whenever a second ticks over in between.
    t.mock.timers.enable({
      apis: ['Date'],
      now: new Date('2026-01-02T03:04:05Z'),
    })
    const request: HttpRequest = {
      method: 'GET',
      hostname: 'example.com',
      path: '/path',
      query: {},
      headers: {},
      username: '',
      password: '',
      fragment: '',
      protocol: 'https:',
    }
    const signedRequest = presignRequest(request, {
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
      expiresIn: 3600,
    })

    const now = new Date()
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
    const amzShortDate = amzDate.slice(0, 8)

    assert.deepStrictEqual(signedRequest.method, 'GET')
    assert.deepStrictEqual(signedRequest.hostname, 'example.com')
    assert.deepStrictEqual(signedRequest.path, '/path')
    const { 'X-Amz-Signature': signature, ...query } = signedRequest.query ?? {}
    assert.match(String(signature), /^[0-9a-f]{64}$/)
    assert.deepStrictEqual(query, {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `AKIAIOSFODNN7EXAMPLE/${amzShortDate}/us-east-1/s3/aws4_request`,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': '3600',
      'X-Amz-SignedHeaders': 'host',
    })
    assert.deepStrictEqual(signedRequest.headers, {})
  })
})

describe('generateFilebaseRequestOptions', () => {
  it('should throw if no token is provided', () => {
    assert.throws(() =>
      generateFilebaseRequestOptions('lol', {} as RequestOptions),
    )
  })
})

describe('fromEnv', () => {
  it('should throw if no token is provided', () => {
    assert.throws(() => fromEnv('lol')())
  })
})

describe('createBucket', () => {
  const token = btoa('key:secret')
  const originalFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  const stubFetch = (status: number, body = '') => {
    const calls: RequestInit[] = []
    globalThis.fetch = ((_url: string, init: RequestInit) => {
      calls.push(init)
      return Promise.resolve(new Response(body, { status }))
    }) as typeof fetch
    return calls
  }

  it('should sign with a valid x-amz-date', async () => {
    const calls = stubFetch(200)
    await createBucket({ bucketName: 'b', token })
    const headers = calls[0]?.headers as Record<string, string> | undefined
    const date = headers?.['X-Amz-Date']
    assert.match(date ?? '', /^\d{8}T\d{6}Z$/)
  })

  it('should throw the S3 error when creation fails', async () => {
    stubFetch(
      409,
      '<Error><Code>BucketAlreadyExists</Code><Message>The requested bucket name is not available.</Message></Error>',
    )
    await assert.rejects(
      createBucket({ bucketName: 'b', token }),
      /Failed to create bucket "b": BucketAlreadyExists The requested bucket name is not available\./,
    )
  })

  it('should accept a bucket the caller already owns', async () => {
    stubFetch(409, '<Error><Code>BucketAlreadyOwnedByYou</Code></Error>')
    await assert.doesNotReject(createBucket({ bucketName: 'b', token }))
  })
})
