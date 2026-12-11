import { uploadCar } from '@omnipin/filebase-upload'
import { emitRequest, silentContext } from '../../context.js'
import { DeployError } from '../../errors.js'
import type { UploadArgs } from '../../types.js'

export const uploadOnS3 = async ({
  name,
  bytes,
  token,
  bucketName,
  apiUrl,
  providerName,
  ctx = silentContext,
}: Omit<
  UploadArgs<{
    providerName: string
    bucketName: string
    apiUrl: string
  }>,
  'first' | 'cid'
>): Promise<Response> => {
  const file = new File([bytes], name, {
    type: 'application/vnd.ipld.car',
  })

  const res = await uploadCar({ apiUrl, file, token, bucketName })

  const text = await res.text()

  if (!res.ok) throw new DeployError(providerName, text)

  emitRequest(ctx, 'PUT', res)

  return res
}
