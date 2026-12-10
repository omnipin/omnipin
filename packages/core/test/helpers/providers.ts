import type { ResolvedProvider } from '../../src/providers/index.js'
import type {
  PinStatus,
  Protocol,
  SupportedMethods,
  UploadResult,
} from '../../src/types.js'

export const CID = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'

/** A provider stub; `name` doubles as its id. */
export const fakeProvider = (
  name: string,
  {
    protocol = 'ipfs',
    supported = 'both',
    upload = async () => ({ cid: CID }),
    status,
    unpin,
  }: {
    protocol?: Protocol
    supported?: SupportedMethods
    upload?: ResolvedProvider['upload']
    status?: () => Promise<{ pin: PinStatus }>
    unpin?: () => Promise<{ success: boolean; cid: string }>
  } = {},
): ResolvedProvider => ({
  id: name as ResolvedProvider['id'],
  name,
  protocol,
  supported,
  upload,
  status,
  unpin,
})

export const succeeds = async (): Promise<UploadResult> => ({
  cid: CID,
  rID: 'deadbeef',
})

export const fails = async (): Promise<UploadResult> => {
  throw new Error('provider is down')
}

/** Upload stub that records whether it was handed the bytes. */
export const recording = () => {
  const calls: { first: boolean }[] = []
  const upload: ResolvedProvider['upload'] = async ({ first }) => {
    calls.push({ first })
    return { cid: CID }
  }
  return { calls, upload }
}
