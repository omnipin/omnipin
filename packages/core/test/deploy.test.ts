import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { createContext, type OmnipinEvent } from '../src/context.js'
import { type DeployInput, deploy, pickProtocol } from '../src/deploy.js'
import { AllProvidersFailedError, NoProvidersError } from '../src/errors.js'
import type { PinStatus } from '../src/types.js'
import {
  CID,
  fails,
  fakeProvider,
  recording,
  succeeds,
} from './helpers/providers.js'

const car: DeployInput = {
  cid: CID,
  name: 'site',
  bytes: new Uint8Array([1, 2, 3]),
  size: 3,
}
const tar: DeployInput = { protocol: 'swarm', bytes: new Uint8Array([1]) }

const pinned = async () => ({ pin: 'pinned' as PinStatus })
const notPinned = async () => ({ pin: 'not pinned' as PinStatus })
const statusDown = async (): Promise<{ pin: PinStatus }> => {
  throw new Error('status endpoint down')
}

describe('deploy', () => {
  it('picks Swarm when any Swarm provider is configured', () => {
    assert.strictEqual(
      pickProtocol([{ protocol: 'ipfs' }, { protocol: 'swarm' }]),
      'swarm',
    )
    assert.strictEqual(pickProtocol([{ protocol: 'ipfs' }]), 'ipfs')
  })

  it('throws NoProvidersError when no provider serves the protocol', async () => {
    await assert.rejects(deploy([fakeProvider('ipfs')], tar), NoProvidersError)
  })

  // Regression: the all-failed check compared the error count against every
  // IPFS provider even on the Swarm path, so an unused IPFS provider could
  // turn a partial Swarm success into AllProvidersFailedError.
  it('does not fail the run when an unused IPFS provider matches the error count', async () => {
    const result = await deploy(
      [
        fakeProvider('TestIpfs', { upload: succeeds }),
        fakeProvider('TestSwarmA', { protocol: 'swarm', upload: fails }),
        fakeProvider('TestSwarmB', { protocol: 'swarm', upload: succeeds }),
      ],
      tar,
    )
    assert.strictEqual(result.protocol, 'swarm')
    assert.strictEqual(result.cid, 'deadbeef')
    assert.strictEqual(result.swarmCid, CID)
    assert.strictEqual(result.errors.length, 1)
  })

  it('still fails when every Swarm provider fails', async () => {
    await assert.rejects(
      deploy(
        [
          fakeProvider('TestIpfs', { upload: succeeds }),
          fakeProvider('TestSwarmA', { protocol: 'swarm', upload: fails }),
          fakeProvider('TestSwarmB', { protocol: 'swarm', upload: fails }),
        ],
        tar,
      ),
      AllProvidersFailedError,
    )
  })

  it('still fails when every IPFS provider fails', async () => {
    await assert.rejects(
      deploy(
        [
          fakeProvider('TestIpfs', { upload: fails }),
          fakeProvider('TestIpfsB', { upload: fails }),
        ],
        car,
      ),
      AllProvidersFailedError,
    )
  })

  it('resolves when a single IPFS provider succeeds', async () => {
    const result = await deploy(
      [fakeProvider('TestIpfs', { upload: succeeds })],
      car,
    )
    assert.strictEqual(result.cid, CID)
    assert.deepStrictEqual(
      result.providers.map((p) => p.status),
      ['deployed'],
    )
  })

  it('rethrows immediately with strict', async () => {
    await assert.rejects(
      deploy(
        [
          fakeProvider('TestIpfs', { upload: fails }),
          fakeProvider('TestIpfsB', { upload: succeeds }),
        ],
        car,
        { strict: true },
      ),
      /provider is down/,
    )
  })

  it('hands the bytes to upload-capable providers before pin-only ones', async () => {
    const pinOnly = recording()
    const uploader = recording()
    await deploy(
      [
        fakeProvider('PinOnly', { supported: 'pin', upload: pinOnly.upload }),
        fakeProvider('Uploader', { upload: uploader.upload }),
      ],
      car,
    )
    assert.deepStrictEqual(uploader.calls, [{ first: true }])
    assert.deepStrictEqual(pinOnly.calls, [{ first: false }])
  })

  it('emits provider events in order', async () => {
    const events: OmnipinEvent['type'][] = []
    await deploy(
      [
        fakeProvider('A', { upload: succeeds }),
        fakeProvider('B', { upload: fails }),
      ],
      car,
      { ctx: createContext({ onEvent: (e) => events.push(e.type) }) },
    )
    assert.deepStrictEqual(events, [
      'provider:start',
      'provider:end',
      'provider:start',
      'provider:end',
    ])
  })
})

describe('deploy with skipPinned', () => {
  it('skips a provider that already pins the CID and deploys to the rest', async () => {
    const a = recording()
    const b = recording()
    const result = await deploy(
      [
        fakeProvider('TestIpfs', { upload: a.upload, status: pinned }),
        fakeProvider('TestIpfsB', { upload: b.upload, status: notPinned }),
      ],
      car,
      { skipPinned: true },
    )
    assert.strictEqual(a.calls.length, 0)
    assert.strictEqual(b.calls.length, 1)
    assert.deepStrictEqual(
      result.providers.map((p) => p.status),
      ['skipped', 'deployed'],
    )
  })

  it('uploads when the status is not pinned', async () => {
    const rec = recording()
    await deploy(
      [fakeProvider('TestIpfs', { upload: rec.upload, status: notPinned })],
      car,
      { skipPinned: true },
    )
    assert.deepStrictEqual(rec.calls, [{ first: true }])
  })

  it('deploys anyway when the status check throws, even with strict', async () => {
    const rec = recording()
    // A leaked status error would either reject via strict or, with a single
    // provider, match the error count and throw AllProvidersFailedError.
    await assert.doesNotReject(
      deploy(
        [fakeProvider('TestIpfs', { upload: rec.upload, status: statusDown })],
        car,
        { skipPinned: true, strict: true },
      ),
    )
    assert.strictEqual(rec.calls.length, 1)
  })

  it('hands the byte upload to the next provider when the uploader is skipped', async () => {
    const b = recording()
    await deploy(
      [
        fakeProvider('TestIpfs', { upload: succeeds, status: pinned }),
        fakeProvider('TestIpfsB', { upload: b.upload }),
      ],
      car,
      { skipPinned: true },
    )
    assert.deepStrictEqual(b.calls, [{ first: true }])
  })

  it('gives pin-only providers first: false when every uploader is skipped', async () => {
    const b = recording()
    await deploy(
      [
        fakeProvider('TestIpfs', { upload: succeeds, status: pinned }),
        fakeProvider('TestIpfsB', { upload: b.upload, supported: 'pin' }),
      ],
      car,
      { skipPinned: true },
    )
    assert.deepStrictEqual(b.calls, [{ first: false }])
  })

  it('succeeds without uploads when every provider already pins the CID', async () => {
    const a = recording()
    const b = recording()
    await assert.doesNotReject(
      deploy(
        [
          fakeProvider('TestIpfs', { upload: a.upload, status: pinned }),
          fakeProvider('TestIpfsB', { upload: b.upload, status: pinned }),
        ],
        car,
        { skipPinned: true },
      ),
    )
    assert.strictEqual(a.calls.length, 0)
    assert.strictEqual(b.calls.length, 0)
  })

  it('still fails when every attempted provider fails', async () => {
    // 3 active providers, 1 skipped, 2 errors: comparing the error count
    // against all active providers would not throw here.
    await assert.rejects(
      deploy(
        [
          fakeProvider('TestIpfs', { upload: succeeds, status: pinned }),
          fakeProvider('TestIpfsB', { upload: fails }),
          fakeProvider('TestIpfsC', { upload: fails }),
        ],
        car,
        { skipPinned: true },
      ),
      AllProvidersFailedError,
    )
  })

  it('never calls status when the flag is off', async () => {
    let statusCalled = false
    const spy = async () => {
      statusCalled = true
      return { pin: 'pinned' as PinStatus }
    }
    const a = recording()
    const b = recording()
    await deploy(
      [
        fakeProvider('TestIpfs', { upload: a.upload, status: spy }),
        fakeProvider('TestIpfsB', { upload: b.upload, status: spy }),
      ],
      car,
    )
    assert.strictEqual(statusCalled, false)
    assert.deepStrictEqual(a.calls, [{ first: true }])
    assert.deepStrictEqual(b.calls, [{ first: false }])
  })

  it('ignores the flag on Swarm deploys', async () => {
    let statusCalled = false
    const spy = async () => {
      statusCalled = true
      return { pin: 'pinned' as PinStatus }
    }
    await deploy(
      [
        fakeProvider('TestIpfs', { upload: succeeds, status: spy }),
        fakeProvider('TestSwarm', { protocol: 'swarm', upload: succeeds }),
      ],
      tar,
      { skipPinned: true },
    )
    assert.strictEqual(statusCalled, false)
  })
})
