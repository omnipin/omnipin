export const CLOUDFLARE_API_URL = 'https://api.cloudflare.com/client/v4'

export type EthereumChain = {
  id: 1 | 11_155_111
  name: 'Ethereum' | 'Sepolia'
  blockExplorers: {
    default: {
      name: string
      url: string
    }
  }
}

export const chains = {
  mainnet: {
    id: 1,
    name: 'Ethereum',
    blockExplorers: {
      default: {
        name: 'Etherscan',
        url: 'https://etherscan.io',
      },
    },
  },
  sepolia: {
    id: 11_155_111,
    name: 'Sepolia',
    blockExplorers: {
      default: {
        name: 'Etherscan',
        url: 'https://sepolia.etherscan.io',
      },
    },
  },
} as const satisfies Record<'mainnet' | 'sepolia', EthereumChain>
