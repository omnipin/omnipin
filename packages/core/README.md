# @omnipin/core

The library behind the [omnipin](https://www.npmjs.com/package/omnipin) CLI: deploy websites to IPFS, Filecoin and Swarm providers, pin and unpin CIDs, and check pin status from code.

## Install

```sh
pnpm add @omnipin/core
```

## Usage

```ts
import * as omnipin from '@omnipin/core'
import { packDirectory } from '@omnipin/core/fs'

const client = omnipin.create({
  providers: {
    pinata: { token: process.env.PINATA_TOKEN! },
    filebase: { token: process.env.FILEBASE_TOKEN!, bucketName: 'my-site' },
  },
  logger: console, // silent by default
})

const { cid, errors } = await client.deploy(await packDirectory('./dist'))

await client.status(cid)
await client.pin(cid, { providers: ['pinata'] })
```

`deploy` hands the CAR to the first upload-capable provider and has the rest pin it by CID. It collects provider errors and only throws `AllProvidersFailedError` when every provider fails, unless you pass `{ strict: true }`.

When a Swarm provider (`bee`, `swarmy`, `hoverfly`) is configured, `client.protocol` is `'swarm'`. Pack a TAR for it with `packDirectory(dir, { protocol: 'swarm' })`.

### Logging and events

`logger` takes anything shaped like `console`: `debug`, `info`, `warn` and `error`, plus optional `start` and `success`. `onEvent` receives structured progress:

```ts
omnipin.create({
  providers,
  onEvent: (event) => {
    if (event.type === 'provider:end' && event.error)
      console.error(`${event.name} failed`, event.error)
  },
})
```

| Event | When |
| --- | --- |
| `provider:start`, `provider:skip`, `provider:end` | `deploy` and `pin` move through providers |
| `request` | A provider API request finished |
| `upload:progress` | A provider reports upload progress |
| `finality:start`, `finality:end` | A bridge waits for source-chain finality |

The operations are also exported on their own (`deploy`, `pin`, `status` and `unpin`). They take providers from `resolveProviders(config)` and an optional `ctx` from `createContext({ logger, onEvent })`.

## Entry points

| Import | What it covers | Runtime |
| --- | --- | --- |
| `@omnipin/core` | `create`, operations, provider registry, `packCAR`, `packTAR`, errors | Any |
| `@omnipin/core/providers` | Individual provider functions | Any |
| `@omnipin/core/ipfs` | CAR packing, UnixFS importer | Any |
| `@omnipin/core/swarm` | TAR packing, Swarm references, postage batches | Any |
| `@omnipin/core/ens` | ENS content hash updates and resolvers | Any |
| `@omnipin/core/safe` | Safe transaction proposals | Any |
| `@omnipin/core/dnslink` | DNSLink updates through Cloudflare | Any |
| `@omnipin/core/tx` | Transaction helpers | Any |
| `@omnipin/core/filecoin`, `/aioz`, `/fula` | Bridging and deposits for paid providers | Any |
| `@omnipin/core/fs` | `walk`, `packDirectory` | Node.js |
| `@omnipin/core/hoverfly` | Hoverfly daemon client | Node.js |

The main entry contains no Node.js built-ins. The Hoverfly provider throws outside Node.js because it talks to a local daemon over a UNIX socket.

## License

MIT
