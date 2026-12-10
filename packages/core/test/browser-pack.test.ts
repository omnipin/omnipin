import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { packCAR } from '../src/utils/ipfs.js'

// The docs show this shape for building a CAR from browser `File`s.
describe('packCAR with in-memory files', () => {
  it('accepts Uint8Array content', async () => {
    const files = [new File(['<h1>hi</h1>'], 'index.html')]
    const entries = await Promise.all(
      files.map(async (file) => ({
        path: file.name,
        content: new Uint8Array(await file.arrayBuffer()),
      })),
    )
    const { rootCID, bytes } = await packCAR(entries)
    assert.ok(rootCID.toString().startsWith('bafy'))
    assert.ok(bytes.byteLength > 0)
  })
})
