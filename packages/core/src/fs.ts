/**
 * Filesystem helpers. Node.js only, so they live behind `@omnipin/core/fs`
 * and stay out of the browser-safe main entry.
 */
import { writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { type Context, silentContext } from './context.js'
import type { DeployInput } from './deploy.js'
import { MissingDirectoryError } from './errors.js'
import type { Protocol } from './types.js'
import { walk } from './utils/fs.js'
import { packCAR } from './utils/ipfs.js'
import { packTAR } from './utils/tar.js'

export { exists, walk } from './utils/fs.js'

export type PackDirectoryOptions = {
  /** `ipfs` packs a CAR, `swarm` a TAR. Default: `ipfs`. */
  protocol?: Protocol
  /** Upload name. Default: the directory name. */
  name?: string
  /**
   * Write the archive to `<outDir>/<name>.car` (or `.tar`). Required for
   * providers that upload by path (Hoverfly).
   */
  outDir?: string
  ctx?: Context
}

/** Path of the archive `packDirectory` writes for `name`. */
export const archivePath = (
  name: string,
  outDir: string,
  protocol: Protocol,
): string => join(outDir, `${name}.${protocol === 'swarm' ? 'tar' : 'car'}`)

/**
 * Walk a directory and pack it into deployable content.
 *
 * @throws {MissingDirectoryError} If the directory is empty or missing.
 */
export const packDirectory = async (
  dir: string,
  {
    protocol = 'ipfs',
    name = basename(resolve(dir)),
    outDir,
    ctx = silentContext,
  }: PackDirectoryOptions = {},
): Promise<DeployInput & { size: number; path?: string }> => {
  const root = resolve(dir)
  const [size, files] = await walk(root, ctx)
  if (size === 0) throw new MissingDirectoryError(dir)

  const path = outDir ? archivePath(name, outDir, protocol) : undefined

  if (protocol === 'swarm') {
    // The archive can land inside the directory being deployed; a leftover
    // one from a previous run would then be packed as site content.
    const packed = path
      ? files.filter((file) => resolve(root, file.path) !== resolve(path))
      : files
    const { bytes } = await packTAR(packed)
    if (path) await writeFile(path, bytes)
    return {
      protocol,
      bytes,
      size: packed.reduce((total, file) => total + file.size, 0),
      path,
    }
  }

  const { bytes, rootCID } = await packCAR(files, { ctx })
  if (path) await writeFile(path, bytes)
  return { protocol, cid: rootCID.toString(), name, bytes, size, path }
}
