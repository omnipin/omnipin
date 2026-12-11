import { encodeData } from 'ox/AbiFunction'
import type { Address } from 'ox/Address'
import type { Hex } from 'ox/Hex'
import type { Provider } from 'ox/Provider'
import * as Signature from 'ox/Signature'
import { maxUint256 } from 'ox/Solidity'
import * as Value from 'ox/Value'
import {
  type FilecoinChain,
  filProvider,
  LOCKUP_PERIOD,
} from '../utils/constants.ts'
import { getErc20WithPermitData } from './getErc20WithPermitData.ts'
import { signErc20Permit } from './signErc20Permit.ts'

const abi = {
  type: 'function',
  inputs: [
    { name: 'token', internalType: 'contract IERC20', type: 'address' },
    { name: 'to', internalType: 'address', type: 'address' },
    { name: 'amount', internalType: 'uint256', type: 'uint256' },
    { name: 'deadline', internalType: 'uint256', type: 'uint256' },
    { name: 'v', internalType: 'uint8', type: 'uint8' },
    { name: 'r', internalType: 'bytes32', type: 'bytes32' },
    { name: 's', internalType: 'bytes32', type: 'bytes32' },
    { name: 'operator', internalType: 'address', type: 'address' },
    { name: 'rateAllowance', internalType: 'uint256', type: 'uint256' },
    { name: 'lockupAllowance', internalType: 'uint256', type: 'uint256' },
    { name: 'maxLockupPeriod', internalType: 'uint256', type: 'uint256' },
  ],
  name: 'depositWithPermitAndApproveOperator',
  outputs: [],
  stateMutability: 'nonpayable',
} as const

/**
 * Build write parameters for
 * `FilecoinPayV1.depositWithPermitAndApproveOperator` — deposits USDFC and
 * sets max operator approval for the FWSS storage contract in a single tx.
 *
 * Use this when the operator is not yet approved or its allowances need to
 * be reset to `maxUint256`. For deposits where the operator is already
 * max-approved, prefer {@link depositWithPermitWriteParameters}.
 */
export const depositWithPermitAndApproveOperatorWriteParameters = async ({
  privateKey,
  address,
  amount,
  deadline = BigInt(Math.floor(Date.now() / 1000) + 3600),
  chain,
}: {
  privateKey: Hex
  address: Address
  amount: bigint
  deadline?: bigint
  chain: FilecoinChain
}): Promise<{
  provider: Provider
  abi: typeof abi
  from: Address
  to: Address
  data: Hex
}> => {
  const [balance, name, nonce, version] = await getErc20WithPermitData({
    address,
    chain,
  })

  if (balance < amount) {
    throw new Error(
      `Not enough USDfc to deposit (need: ${Value.format(
        amount - balance,
        18,
      ).slice(0, 5)})`,
    )
  }

  const { r, s, yParity } = await signErc20Permit({
    privateKey,
    address,
    amount,
    deadline,
    name,
    nonce,
    version,
    chain,
  })

  const data = encodeData(abi, [
    chain.contracts.usdfc.address,
    address,
    amount,
    deadline,
    yParity !== undefined ? Signature.yParityToV(yParity) : 27,
    r,
    s,
    chain.contracts.storage.address,
    maxUint256,
    maxUint256,
    LOCKUP_PERIOD,
  ])

  return {
    provider: filProvider[chain.id],
    abi,
    from: address,
    to: chain.contracts.payments.address,
    data,
  }
}
