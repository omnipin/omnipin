import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { AllProvidersFailedError, NoProvidersError } from '../src/errors.js'
import { status } from '../src/pin.js'
import type { PinStatus } from '../src/types.js'
import { CID, fakeProvider } from './helpers/providers.js'

const reports = (pin: PinStatus) => async () => ({ pin })

describe('status', () => {
  it('reports the status of every provider, in order', async () => {
    const result = await status(
      [
        fakeProvider('TestA', { status: reports('pinned') }),
        fakeProvider('TestB', { status: reports('queued') }),
      ],
      CID,
    )
    assert.deepStrictEqual(
      result.map(({ name, pin }) => [name, pin]),
      [
        ['TestA', 'pinned'],
        ['TestB', 'queued'],
      ],
    )
  })

  it('leaves out providers without a status API', async () => {
    const result = await status(
      [fakeProvider('TestA', { status: reports('pinned') }), fakeProvider('B')],
      CID,
    )
    assert.deepStrictEqual(
      result.map((r) => r.name),
      ['TestA'],
    )
  })

  // Regression: `Promise.all` rejected on the first failing provider, so one
  // bad token or one 500 suppressed every other provider's status.
  it('keeps reporting when one provider fails', async () => {
    const result = await status(
      [
        fakeProvider('TestA', { status: reports('pinned') }),
        fakeProvider('TestB', {
          status: async () => {
            throw new Error('provider is down')
          },
        }),
        fakeProvider('TestC', { status: reports('pinned') }),
      ],
      CID,
    )
    assert.strictEqual(result[1].error?.message, 'provider is down')
    // The provider listed after the failing one still ran.
    assert.strictEqual(result[2].pin, 'pinned')
  })

  it('fails the run when every provider fails', async () => {
    const down = async (): Promise<{ pin: PinStatus }> => {
      throw new Error('down')
    }
    await assert.rejects(
      status(
        [
          fakeProvider('TestA', { status: down }),
          fakeProvider('TestB', { status: down }),
        ],
        CID,
      ),
      AllProvidersFailedError,
    )
  })

  it('throws NoProvidersError without providers', async () => {
    await assert.rejects(status([], CID), NoProvidersError)
  })
})
