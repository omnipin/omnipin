import { decodeResult, encodeData } from 'ox/AbiFunction'
import type { Address } from 'ox/Address'
import { type FilecoinChain, filProvider } from '../utils/constants.ts'
import type { DataSet } from './types.ts'

const abi = {
  type: 'function',
  name: 'getClientDataSets',
  inputs: [
    {
      name: 'client',
      type: 'address',
      internalType: 'address',
    },
  ],
  outputs: [
    {
      name: 'infos',
      type: 'tuple[]',
      internalType: 'struct FilecoinWarmStorageService.DataSetInfoView[]',
      components: [
        {
          name: 'pdpRailId',
          type: 'uint256',
          internalType: 'uint256',
        },
        {
          name: 'cacheMissRailId',
          type: 'uint256',
          internalType: 'uint256',
        },
        {
          name: 'cdnRailId',
          type: 'uint256',
          internalType: 'uint256',
        },
        {
          name: 'payer',
          type: 'address',
          internalType: 'address',
        },
        {
          name: 'payee',
          type: 'address',
          internalType: 'address',
        },
        {
          name: 'serviceProvider',
          type: 'address',
          internalType: 'address',
        },
        {
          name: 'commissionBps',
          type: 'uint256',
          internalType: 'uint256',
        },
        {
          name: 'clientDataSetId',
          type: 'uint256',
          internalType: 'uint256',
        },
        {
          name: 'pdpEndEpoch',
          type: 'uint256',
          internalType: 'uint256',
        },
        {
          name: 'providerId',
          type: 'uint256',
          internalType: 'uint256',
        },
        {
          name: 'pendingOneTimePayments',
          type: 'uint96',
          internalType: 'uint96',
        },
        {
          name: 'lifecycleReserveBalance',
          type: 'uint96',
          internalType: 'uint96',
        },
        {
          name: 'dataSetId',
          type: 'uint256',
          internalType: 'uint256',
        },
      ],
    },
  ],
  stateMutability: 'view',
} as const

/**
 * List all known data sets for an address
 */
export const getClientDataSets = async ({
  address,
  chain,
}: {
  address: Address
  chain: FilecoinChain
}): Promise<readonly DataSet[]> => {
  const data = encodeData(abi, [address])
  const provider = filProvider[chain.id]

  const result = await provider.request({
    method: 'eth_call',
    params: [
      {
        data,
        to: chain.contracts.storageView.address,
      },
      'latest',
    ],
  })

  return decodeResult(abi, result)
}
