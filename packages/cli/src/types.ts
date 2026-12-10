import type { ReadStream } from 'node:fs'
import type { Context } from './context.js'
import type { FileCandidate } from './utils/ipfs/unixfs.js'

export interface FileEntry extends FileCandidate<ReadStream> {
  size: number
  path: string
}

type AuthArgs = {
  token: string
}

export type UploadArgs<T = object> = {
  name: string
  ctx?: Context
  // Pin to `ArrayBuffer` (not `ArrayBufferLike`) so the buffer is usable
  // directly as a `BlobPart` / `BodyInit` without casts.
  bytes: Uint8Array<ArrayBuffer>
  first: boolean
  size: number
  cid: string
} & AuthArgs &
  T

export type PinArgs<T = object> = {
  cid: string
  name: string
  ctx?: Context
  first?: boolean
} & AuthArgs &
  T

type UploadReturnType = {
  cid: string
  providers?: string[]
  status?: PinStatus
  rID?: string
}

export type PinFunction<T = Record<string, unknown>> = (
  args: PinArgs<T>,
) => Promise<UploadReturnType>

export type UploadFunction<T = Record<string, unknown>> = (
  args: UploadArgs<T>,
) => Promise<UploadReturnType>

export type PinStatus =
  | 'queued'
  | 'pinned'
  | 'failed'
  | 'unpinning'
  | 'unknown'
  | 'not pinned'

type StatusArgs<T> = {
  cid: string
  auth: Partial<AuthArgs>
  ctx?: Context
} & T

type UnpinArgs<T = object> = {
  cid: string
  token: string
  ctx?: Context
} & T

export type UnpinFunction<T = object> = (
  args: UnpinArgs<T>,
) => Promise<{ success: boolean; cid: string }>

export type StatusFunction<T = object> = (args: StatusArgs<T>) => Promise<{
  pin: PinStatus
}>

export type ChainName = 'mainnet' | 'sepolia'

export type SupportedMethods = 'pin' | 'upload' | 'both'
