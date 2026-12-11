import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { CAREncoderStream, createFileEncoderStream } from 'ipfs-car'
import { CID } from 'multiformats'
import { getObject, headObject, uploadCar } from '../src/mod.ts'

const token = process.env.FILEBASE_TOKEN as string
const live = { skip: !token, timeout: 30_000 }

const placeholderCID = CID.parse(
  'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
)

describe('getObject', () => {
  it('should return a response of a file', live, async () => {
    const res = await getObject({
      bucketName: 'filebase-upload-tests',
      token: token,
      filename: 'hello.txt',
    })
    assert.deepStrictEqual(await res.text(), 'Hello world')
    assert.deepStrictEqual(
      res.headers.get('x-amz-meta-cid'),
      'QmNRCQWfgze6AbBCaT1rkrkV5tJ2aP4oTNPb5JZcXYywve',
    )
  })
  it('should accept custom `apiUrl`', live, async () => {
    try {
      await getObject({
        bucketName: 'filebase-upload-tests',
        token: token,
        filename: 'hello.txt',
        apiUrl: 'omnipin.eth',
      })
    } catch (error) {
      const host = 'filebase-upload-tests.omnipin.eth'
      if ((error as Error).cause) {
        assert.ok(((error as Error).cause as URL).hostname.includes(host))
      } else assert.ok((error as Error).message.includes(host))
    }
  })
})

describe('headObject', () => {
  it(
    'should return whether the file is uploaded and give its CID',
    live,
    async () => {
      const [isUploaded, cid] = await headObject({
        bucketName: 'filebase-upload-tests',
        token: token,
        filename: 'hello.txt',
      })
      assert.deepStrictEqual(isUploaded, true)
      assert.deepStrictEqual(
        cid,
        'QmNRCQWfgze6AbBCaT1rkrkV5tJ2aP4oTNPb5JZcXYywve',
      )
    },
  )
})

describe('uploadCar', () => {
  it(
    'should upload a CAR file and emit a CID from response headers',
    live,
    async () => {
      const stream = createFileEncoderStream(
        new Blob(['Hello ipfs-car!']),
      ).pipeThrough(new CAREncoderStream([placeholderCID]))

      const file = new File([await new Response(stream).blob()], 'file.car')

      const res = await uploadCar({
        bucketName: 'filebase-upload-tests',
        token: token,
        file,
      })
      assert.deepStrictEqual(
        res.headers.get('x-amz-meta-cid'),
        'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
      )
    },
  )
})
