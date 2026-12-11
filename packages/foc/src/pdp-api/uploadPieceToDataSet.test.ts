import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { calculatePieceCID } from '../utils/calculatePieceCID.ts'
import { randomInt } from '../utils/randomInt.ts'
import { uploadPieceToDataSet } from './uploadPieceToDataSet.ts'

describe('uploadPieceToDataSet', () => {
  it('should throw on a non-existent data set', async () => {
    await assert.rejects(
      uploadPieceToDataSet({
        providerURL: 'https://main.ezpdpz.net',
        pieceCid: calculatePieceCID(new Uint8Array(127)),
        datasetId: randomInt(1000),
      }),
      /Data set not found/,
    )
  })
})
