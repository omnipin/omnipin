import { randomBytes } from '@noble/hashes/utils.js'

const RANGE = 2 ** 32

/**
 * Cryptographically secure random integer in `[0, max)`.
 * Portable replacement for `randomInt` from `node:crypto`.
 */
export const randomInt = (max: number): number => {
  if (!Number.isSafeInteger(max) || max <= 0 || max > RANGE) {
    throw new RangeError(`max must be an integer in (0, 2^32], got ${max}`)
  }
  // Reject values from the incomplete last bucket to avoid modulo bias
  const limit = RANGE - (RANGE % max)
  while (true) {
    const bytes = randomBytes(4)
    const n = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0)
    if (n < limit) return n % max
  }
}
