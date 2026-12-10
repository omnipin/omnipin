# Library

Everything the CLI does with providers is available as a library, [`@omnipin/core`](https://www.npmjs.com/package/@omnipin/core). Use it to deploy from a build script, a server or a browser app without shelling out to `omnipin`.

:::code-group

```bash [npm]
npm i @omnipin/core
```

```bash [pnpm]
pnpm add @omnipin/core
```

```bash [bun]
bun add @omnipin/core
```

:::

## Deploy a directory

```ts
import * as omnipin from '@omnipin/core'
import { packDirectory } from '@omnipin/core/fs'

const client = omnipin.create({
  providers: {
    pinata: { token: process.env.PINATA_TOKEN! },
    filebase: { token: process.env.FILEBASE_TOKEN!, bucketName: 'my-site' },
  },
  logger: console,
})

const { cid } = await client.deploy(await packDirectory('./dist'))
```

The library never reads environment variables. Providers take their credentials from the `providers` object, with one key per provider: `filebase`, `4everland`, `pinata`, `spec`, `quicknode`, `lighthouse`, `aleph`, `simplepage`, `filecoin`, `aioz`, `fula`, `swarmy`, `bee` and `hoverfly`. The `ProvidersConfig` type documents each provider's fields.

`deploy` sends the CAR to the first provider that accepts uploads, and the rest pin it by CID, as [`omnipin deploy`](/cli/) does. Pass `{ strict: true }` to stop at the first provider error, and `{ skipPinned: true }` to skip providers that already pin the CID.

## Pin, status and unpin

```ts
await client.pin(cid)
const statuses = await client.status(cid)
await client.unpin(cid, { providers: ['pinata'] })
```

Every operation takes a `providers` list to run on a subset of the configured providers.

## Logging

The library prints nothing by default. Pass a `logger` shaped like `console` to see progress, and `onEvent` to receive structured events, such as `provider:start` and `provider:end` for each provider a deploy goes through. The `OmnipinEvent` type lists them all.

## Browsers

The main `@omnipin/core` entry contains no Node.js built-ins, so it runs in browsers. `@omnipin/core/fs` (walking and packing directories) and the Hoverfly provider need Node.js. In a browser, build the CAR with `packCAR` instead:

```ts
import { packCAR } from '@omnipin/core'

const entries = await Promise.all(
  files.map(async (file) => ({
    path: file.name,
    content: new Uint8Array(await file.arrayBuffer()),
  })),
)
const { rootCID, bytes } = await packCAR(entries)
const size = files.reduce((total, file) => total + file.size, 0)

await client.deploy({ cid: rootCID.toString(), name: 'my-site', bytes, size })
```

## ENS, DNSLink and Safe

Content hash updates, DNSLink and Safe proposals are available as building blocks under `@omnipin/core/ens`, `@omnipin/core/dnslink` and `@omnipin/core/safe`.
