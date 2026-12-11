import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { CarWriter } from '@ipld/car/writer'
import { CID } from 'multiformats/cid'
import * as raw from 'multiformats/codecs/raw'
import { sha256 } from 'multiformats/hashes/sha2'
import { calculatePieceCID } from '../utils/calculatePieceCID.ts'
import { randomInt } from '../utils/randomInt.ts'
import { uploadPiece } from './uploadPiece.ts'

// Random payload to test uploads. Curio enforces a minimum piece size of
// 127 raw bytes (PieceSizeMinLimit), so repeat the message well past it.
const payload = new TextEncoder().encode(
  `hello world to Filecoin ${randomInt(1000).toString()} `.repeat(64),
)
const hash = await sha256.digest(raw.encode(payload))
const root = CID.create(1, raw.code, hash)

const { writer, out } = CarWriter.create([root])

const chunks: Uint8Array[] = []
const reader = (async () => {
  for await (const chunk of out) chunks.push(chunk)
})()

await writer.put({ cid: root, bytes: payload })
await writer.close()
await reader

const total = chunks.reduce((n, c) => n + c.length, 0)
const bytes = new Uint8Array(total)
let offset = 0
for (const c of chunks) {
  bytes.set(c, offset)
  offset += c.length
}

describe('uploadPiece', () => {
  it('should throw on a dead SP', async () => {
    try {
      await uploadPiece({
        providerURL: 'https://pdp-calib.filweb3.com',
        pieceCid: calculatePieceCID(bytes).toString(),
        bytes,
      })
    } catch (err) {
      assert.ok(err instanceof Error)
      assert.deepStrictEqual((err as Error).message, 'Bad Gateway')
    }
  })
  it('should upload on an approved SP', async () => {
    const uuid = await uploadPiece({
      providerURL: 'https://main.ezpdpz.net',
      pieceCid: calculatePieceCID(bytes).toString(),
      bytes,
    })
    assert.deepStrictEqual(typeof uuid, 'string')
    assert.match(uuid ?? '', /([a-fA-F0-9-]+)/)
  })
})
