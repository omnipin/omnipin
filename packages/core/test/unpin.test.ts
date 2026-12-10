import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { AllProvidersFailedError, NoProvidersError } from '../src/errors.js'
import { unpin } from '../src/pin.js'
import { CID, fakeProvider } from './helpers/providers.js'

const removed = async () => ({ success: true, cid: CID })
const kept = async () => ({ success: false, cid: CID })

describe('unpin', () => {
  it('resolves when the provider confirms the pin was removed', async () => {
    const { errors } = await unpin(
      [fakeProvider('TestOk', { unpin: removed })],
      CID,
    )
    assert.deepStrictEqual(errors, [])
  })

  // Regression: the `{ success }` return was discarded, so a provider that
  // resolves with `success: false` instead of throwing was reported as
  // unpinned and counted as a success.
  it('treats a resolved success:false as a failure', async () => {
    await assert.rejects(
      unpin([fakeProvider('TestFalse', { unpin: kept })], CID),
      AllProvidersFailedError,
    )
  })

  it('does not fail the run when only some providers report failure', async () => {
    const { providers, errors } = await unpin(
      [
        fakeProvider('TestOk', { unpin: removed }),
        fakeProvider('TestFalse', { unpin: kept }),
      ],
      CID,
    )
    assert.strictEqual(errors.length, 1)
    assert.strictEqual(providers[0].error, undefined)
    assert.ok(providers[1].error)
  })

  it('still aggregates providers that throw', async () => {
    await assert.rejects(
      unpin(
        [
          fakeProvider('TestThrow', {
            unpin: async () => {
              throw new Error('boom')
            },
          }),
        ],
        CID,
      ),
      AllProvidersFailedError,
    )
  })

  it('throws NoProvidersError when no provider can unpin', async () => {
    await assert.rejects(unpin([fakeProvider('A')], CID), NoProvidersError)
  })
})
