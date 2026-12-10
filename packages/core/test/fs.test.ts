import * as assert from 'node:assert'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { parseTar } from 'nanotar'
import { MissingDirectoryError } from '../src/errors.js'
import { archivePath, packDirectory } from '../src/fs.js'

const withDir = async (fn: (dir: string) => Promise<void>) => {
  const dir = mkdtempSync(join(tmpdir(), 'omnipin-pack-'))
  try {
    await fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('packDirectory', () => {
  it('packs a CAR named after the directory without writing it', () =>
    withDir(async (dir) => {
      writeFileSync(join(dir, 'index.html'), '<h1>hi</h1>')
      const packed = await packDirectory(dir)
      assert.strictEqual(packed.protocol, 'ipfs')
      assert.ok(packed.protocol === 'ipfs' && packed.cid.startsWith('bafy'))
      assert.strictEqual(packed.size, 11)
      assert.strictEqual(packed.path, undefined)
    }))

  it('writes the archive to outDir', () =>
    withDir(async (dir) => {
      writeFileSync(join(dir, 'index.html'), '<h1>hi</h1>')
      const out = mkdtempSync(join(tmpdir(), 'omnipin-out-'))
      try {
        const packed = await packDirectory(dir, { name: 'site', outDir: out })
        assert.strictEqual(packed.path, archivePath('site', out, 'ipfs'))
        assert.ok(
          readFileSync(packed.path as string).equals(Buffer.from(packed.bytes)),
        )
      } finally {
        rmSync(out, { recursive: true, force: true })
      }
    }))

  it('excludes a leftover archive from the packed tar', () =>
    withDir(async (dir) => {
      writeFileSync(join(dir, 'index.html'), '<h1>hi</h1>')
      // An archive left over by a previous run, in the directory being
      // deployed: it must not be shipped as site content.
      writeFileSync(join(dir, 'site.tar'), 'stale archive')

      const packed = await packDirectory(dir, {
        protocol: 'swarm',
        name: 'site',
        outDir: dir,
      })

      assert.deepStrictEqual(
        parseTar(packed.bytes).map((entry) => entry.name),
        ['index.html'],
      )
    }))

  it('throws MissingDirectoryError for an empty directory', () =>
    withDir(async (dir) => {
      await assert.rejects(packDirectory(dir), MissingDirectoryError)
    }))
})
