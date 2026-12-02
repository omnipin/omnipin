/** `JSON.stringify` that renders bigints as decimal strings instead of throwing. */
export const stringifyJson = (value: unknown, space: number = 2): string =>
  JSON.stringify(
    value,
    (_, v) => (typeof v === 'bigint' ? v.toString() : v),
    space,
  )
