import * as assert from 'node:assert'
import { Readable } from 'node:stream'
import { describe, it } from 'node:test'
import { parseTar } from 'nanotar'
import { packTAR } from '../../src/utils/tar.js'

const te = new TextEncoder()

const makeFile = (path: string, body: string) => ({
  path,
  content: Readable.from([te.encode(body)]) as unknown as ReturnType<
    typeof import('node:fs').createReadStream
  >,
})

describe('tar utils', () => {
  describe('packTAR', () => {
    it('packs files into a TAR', async () => {
      const files = [
        makeFile('a.txt', 'File A'),
        makeFile('nested/b.txt', 'File B'),
      ]

      const { bytes } = await packTAR(files)

      assert.ok(bytes instanceof Uint8Array)

      const entries = parseTar(bytes)
      assert.equal(entries.length, 2)
      assert.deepEqual(entries.map((e) => e.name).sort(), [
        'a.txt',
        'nested/b.txt',
      ])
    })
  })
})
