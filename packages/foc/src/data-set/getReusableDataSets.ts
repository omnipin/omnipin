import type { DataSet } from './types.ts'

/**
 * Active data sets of a client on one storage provider that new pieces can be
 * added to. Data set ID 0 is skipped: pieces cannot be added to it.
 */
export const getReusableDataSets = <
  T extends Pick<DataSet, 'dataSetId' | 'pdpEndEpoch' | 'providerId'>,
>(
  dataSets: readonly T[],
  providerId: bigint,
): T[] =>
  dataSets.filter(
    (ds) =>
      ds.providerId === providerId &&
      ds.pdpEndEpoch === 0n &&
      ds.dataSetId !== 0n,
  )
