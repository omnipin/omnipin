export class UploadNotSupportedError extends Error {
  name = 'UploadNotSupportedError'
  providerName: string
  constructor(providerName: string) {
    super(`Provider ${providerName} upload API is not supported yet.`)
    this.providerName = providerName
  }
}
export class PinningNotSupportedError extends Error {
  name = 'PinningNotSupportedError'
  providerName: string
  constructor(providerName: string) {
    super(`Provider ${providerName} pinning API is not supported yet.`)
    this.providerName = providerName
  }
}

export class UnknownProviderError extends Error {
  name = 'UnknownProviderError'
  providerName: string
  constructor(providerName: string) {
    super(`Unknown provider ${providerName}.`)
    this.providerName = providerName
  }
}

export class GatewayError extends Error {
  name = 'GatewayError'
  providerName: string
  constructor(providerName: string, status: number, statusText: string) {
    super(`${providerName}: ${status} ${statusText}.`)
    this.providerName = providerName
  }
}

export class DeployError extends Error {
  name = 'DeployError'
  providerName: string
  constructor(
    providerName: string,
    originalMessage: string,
    { cause }: { cause?: unknown } = {},
  ) {
    super(`Failed to deploy on ${providerName}: ${originalMessage}`, { cause })
    this.providerName = providerName
  }
}

export class NoProvidersError extends Error {
  name = 'NoProvidersError'
  constructor() {
    super('No providers detected.')
  }
}

export class UnpinNotSupportedError extends Error {
  name = 'UnpinNotSupportedError'
  providerName: string
  constructor(providerName: string) {
    super(`Provider ${providerName} unpin API is not supported yet.`)
    this.providerName = providerName
  }
}

type ProviderOperation = 'deploy' | 'pin' | 'unpin' | 'status'

const operationLabel: Record<ProviderOperation, string> = {
  deploy: 'Deploy',
  pin: 'Pinning',
  unpin: 'Unpinning',
  status: 'Status check',
}

export class AllProvidersFailedError extends AggregateError {
  name = 'AllProvidersFailedError'
  operation: ProviderOperation
  constructor(operation: ProviderOperation, errors: Error[]) {
    super(errors, `${operationLabel[operation]} failed on all providers.`)
    this.operation = operation
  }
}

/** A provider was used without a required config field. */
export class MissingConfigError extends Error {
  name = 'MissingConfigError'
  providerName: string
  field: string
  constructor(providerName: string, field: string) {
    super(`${providerName}: \`${field}\` is missing.`)
    this.providerName = providerName
    this.field = field
  }
}

export class ProviderNotConfiguredError extends Error {
  name = 'ProviderNotConfiguredError'
  providerName: string
  constructor(providerName: string) {
    super(`Provider ${providerName} is not configured.`)
    this.providerName = providerName
  }
}

export class InvalidCIDError extends Error {
  name = 'InvalidCIDError'
  constructor(cid: string) {
    super(`${cid} is not a valid IPFS CID.`)
  }
}

export class MissingDirectoryError extends Error {
  name = 'MissingDirectoryError'
  constructor(dir: string) {
    super(`Directory ${dir} is missing.`)
  }
}

export class DnsLinkError extends Error {
  name = 'DnsLinkError'
  constructor(error: unknown) {
    super(`Error updating DNSLink: ${error}`)
  }
}

export class MissingDnsLinkError extends Error {
  name = 'MissingDnsLinkError'
  constructor() {
    super(
      `No DNSLink gateway was found. Create one first.\nhttps://omnipin.eth.link/docs/dnslink.html`,
    )
  }
}

export class InvalidLabelhashError extends Error {
  name = 'InvalidLabelhashError'
  constructor({ labelhash, details }: { labelhash: string; details: string }) {
    super(`${labelhash}: ${details}`)
  }
}
