import { createTar, type TarFileItem } from 'nanotar'
import type { FileEntry } from '../types.js'

/**
 * Pack files into a TAR. Does not touch the filesystem; see `@omnipin/core/fs`
 * for writing the result.
 */
export const packTAR = async (
  files: Omit<FileEntry, 'size'>[],
): Promise<{ bytes: Uint8Array<ArrayBuffer> }> => {
  const entries: TarFileItem[] = []

  for (const { path, content } of files) {
    const chunks = await Array.fromAsync(content)

    let totalLength = 0
    for (const c of chunks) totalLength += c.length

    const fileData = new Uint8Array(totalLength)
    let offset = 0
    for (const c of chunks) {
      fileData.set(c, offset)
      offset += c.length
    }

    entries.push({
      name: path,
      data: fileData,
    })
  }

  return { bytes: createTar(entries) as Uint8Array<ArrayBuffer> }
}
