import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { AllProvidersFailedError, NoProvidersError } from '../src/errors.js'
import { pin } from '../src/pin.js'
import type { TransferArgs } from '../src/providers/index.js'
import { CID, fails, fakeProvider, succeeds } from './helpers/providers.js'

describe('pin', () => {
  it('pins by CID on pin-capable IPFS providers only', async () => {
    const calls: Pick<TransferArgs, 'cid' | 'first' | 'name'>[] = []
    const record = async ({ cid, first, name }: TransferArgs) => {
      calls.push({ cid, first, name })
      return { cid }
    }
    const { providers } = await pin(
      [
        fakeProvider('Both', { upload: record }),
        fakeProvider('UploadOnly', { supported: 'upload', upload: record }),
        fakeProvider('Swarm', { protocol: 'swarm', upload: record }),
        fakeProvider('PinOnly', { supported: 'pin', upload: record }),
      ],
      CID,
    )
    assert.deepStrictEqual(
      providers.map((p) => p.name),
      ['Both', 'PinOnly'],
    )
    assert.deepStrictEqual(calls, [
      { cid: CID, first: false, name: CID },
      { cid: CID, first: false, name: CID },
    ])
  })

  it('collects errors unless every provider fails', async () => {
    const { errors } = await pin(
      [
        fakeProvider('A', { upload: fails }),
        fakeProvider('B', { upload: succeeds }),
      ],
      CID,
    )
    assert.strictEqual(errors.length, 1)

    await assert.rejects(
      pin([fakeProvider('A', { upload: fails })], CID),
      AllProvidersFailedError,
    )
  })

  it('rethrows immediately with strict', async () => {
    await assert.rejects(
      pin(
        [
          fakeProvider('A', { upload: fails }),
          fakeProvider('B', { upload: succeeds }),
        ],
        CID,
        { strict: true },
      ),
      /provider is down/,
    )
  })

  it('throws NoProvidersError without pin-capable providers', async () => {
    await assert.rejects(
      pin([fakeProvider('A', { supported: 'upload' })], CID),
      NoProvidersError,
    )
  })
})
