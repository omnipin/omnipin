export class MissingKeyError extends Error {
  name = 'MissingKeyError'
  constructor(key: string) {
    super(`OMNIPIN_${key} is missing.`)
  }
}

export class MissingCLIArgsError extends Error {
  name = 'MissingCLIArgsError'
  constructor(args: string[]) {
    super(`Missing CLI arguments: ${args.join(', ')}`)
  }
}
