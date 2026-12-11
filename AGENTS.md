# Omnipin Developer Guide

Guidelines for agentic coding agents operating in this repository.

The repo is a pnpm workspace:

- `packages/core`: `@omnipin/core`, the library (providers, packing, ENS, Safe, bridges)
- `packages/cli`: `omnipin`, the CLI. It reads `OMNIPIN_*` env vars and bundles core into one file
- `packages/foc`: `@omnipin/foc`, Filecoin Onchain Cloud toolkit (npm and JSR)
- `packages/filebase-upload`: `@omnipin/filebase-upload`, Filebase S3 uploads (npm and JSR)
- `docs`: the VitePress site (private)

---

## 1. Build, Lint, and Test Commands

```bash
pnpm install         # Install dependencies
pnpm build           # Build core (tsc to dist/) and the CLI (rslib to dist/)
pnpm types           # TypeScript type checking in every package
pnpm check           # Biome linter/formatter
pnpm test            # Run all tests
pnpm test:report     # Run tests with coverage

# One package / one file (run inside packages/<name>)
pnpm --filter @omnipin/core test
node --experimental-test-module-mocks --import ./test/register.ts --test path  # Run specific test file
node --env-file=.env.local --experimental-test-module-mocks --import ./test/register.ts --test path  # With env vars
```

During development `@omnipin/core` resolves to its TypeScript sources (`exports` in `packages/core/package.json`); `publishConfig.exports` swaps in `dist/` on publish.

`@omnipin/foc` and `@omnipin/filebase-upload` resolve to their built `dist/`, because core is compiled with `tsc`. `pnpm install` builds them (`prepare`); rebuild with `pnpm --filter @omnipin/foc build` after editing them. Both are also published to JSR, so their sources import each other with `.ts` extensions (rewritten to `.js` at build), and `deno.json` holds the JSR config. foc keeps its tests next to the sources (`src/**/*.test.ts`).

---

## 2. Code Style Guidelines

### Formatting
- **Indent**: 2 spaces
- **Quotes**: Single quotes (`'`)
- **Semicolons**: As needed (Biome handles this)

### Imports
- Use explicit `.js` extensions for local imports: `import { foo } from './bar.js'`
- The CLI imports core through its entry points (`@omnipin/core`, `@omnipin/core/ens`, ...), never through relative paths
- Group order: Node built-ins → External packages → Internal modules
- Use `import type` for type-only imports

### Library rules (`packages/core`)
- No `console.*`, `process.env` or `process.stdout`. Log through `ctx.logger`, report progress through `ctx.emit`, and take settings as parameters
- The same rules apply to `packages/foc` and `packages/filebase-upload`
- No Node.js built-ins outside `src/fs.ts`, `src/hoverfly.ts`, `src/internal/hoverfly.ts`, `src/utils/fs.ts`, `src/utils/hoverfly-daemon.ts` and `src/providers/swarm/hoverfly.ts`. Biome's `noNodejsModules` enforces this
- Error messages talk about config fields, not env vars. The CLI translates them (`toCliError` in `packages/cli/src/utils/env.ts`)

### Types
- Use TypeScript for all new code
- Avoid `any` - use proper generic types
- Use `T = object` as default generic for provider configs
- CID values must be CIDv1 (`bafybe...`), never CIDv0 (`Qm...`)

### Naming Conventions
| Type | Convention | Example |
|------|------------|---------|
| Variables | camelCase | `providerName` |
| Constants | UPPER_SNAKE_CASE | `PROVIDERS` |
| Functions | camelCase | `pinOnAioz` |
| Classes | PascalCase | `DeployError` |
| Files | kebab-case | `aioz.ts` |

### Provider Function Naming
- `uploadOn{Provider}` - handles both upload and pin
- `pinOn{Provider}` - pin-only provider
- `statusOn{Provider}` - status check function

### Error Handling
Use custom error classes from `packages/core/src/errors.ts`:
```typescript
throw new DeployError(providerName, errorMessage)
throw new UploadNotSupportedError(providerName)
throw new MissingConfigError(providerName, 'bucketName')
```
The CLI-only `MissingKeyError` and `MissingCLIArgsError` live in `packages/cli/src/errors.ts`.

---

## 3. Writing Providers

Create provider file at `packages/core/src/providers/ipfs/{provider}.ts`:

```typescript
import { emitRequest, silentContext } from '../../context.js'
import { DeployError, UploadNotSupportedError } from '../../errors.js'
import type { UploadFunction } from '../../types.js'

const providerName = 'ProviderName'

export const pinOnProvider: UploadFunction = async ({
  first, token, ctx = silentContext, name = '', cid
}) => {
  if (first) throw new UploadNotSupportedError(providerName)

  const res = await fetch('https://api.provider.example/pin', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ cid, name }),
  })

  emitRequest(ctx, 'POST', res)

  const json = await res.json()
  if (!res.ok) {
    throw new DeployError(providerName, json.message || 'Pinning failed')
  }

  return { cid: json.data.cid }
}
```

Use `ctx.logger.debug` for detail that only `--verbose` should show, and `ctx.logger.info` for progress the user always sees.

Register it in `packages/core/src/providers/index.ts`: add its typed config to `ProvidersConfig`, and an entry to `PROVIDERS` that maps the config onto the provider function:
```typescript
export type ProvidersConfig = {
  provider?: { token: string }
}

export const PROVIDERS: Registry = {
  provider: {
    name: 'ProviderName',
    protocol: 'ipfs', // or 'swarm'
    supported: 'pin', // 'pin' | 'upload' | 'both'
    upload: ({ token }, args) => pinOnProvider({ ...withBytes(args), token }),
  },
}
```

Then wire up the CLI in `packages/cli/src/utils/env.ts`: add the token env var to `TOKEN_ENV`, and read any extra env vars in `providersFromEnv`.

---

## 4. Tests

- Core tests live in `packages/core/test/` (`providers/<provider>.test.ts`, `utils/`), CLI tests in `packages/cli/test/`
- Use the `node:test` runner with `node:assert`
- Use CIDv1 for test CIDs (`bafybe...`)
- Skip live API tests if no token: pass `{ skip: !hasToken }` to `it()`
- Test `deploy` / `pin` / `status` / `unpin` with the stub providers in `packages/core/test/helpers/providers.ts`

```typescript
import * as assert from 'node:assert'
import { describe, it } from 'node:test'
import { UploadNotSupportedError } from '../../src/errors.js'
import { pinOnProvider } from '../../src/providers/ipfs/provider.js'

const hasToken = Boolean(process.env.OMNIPIN_PROVIDER_TOKEN)

describe('ProviderName', () => {
  it('should throw if first provider', async () => {
    await assert.rejects(
      pinOnProvider({ first: true, token: 'key', cid: '...', name: 'test', bytes: new Uint8Array(), size: 0 }),
      UploadNotSupportedError,
    )
  })

  it('should pin successfully', { skip: !hasToken, timeout: 30_000 }, async () => {
    // Live test
  })
})
```

---

## 5. Environment Variables

The CLI reads tokens with the `OMNIPIN_` prefix (the library takes them as config):
```
OMNIPIN_PINATA_TOKEN=xxx
OMNIPIN_AIOZ_TOKEN=api_key:api_secret
```

---

## 6. Project Structure

```
/packages/core/src
  index.ts        # Main entry: create, deploy/pin/status/unpin, registry, errors
  create.ts       # create() client
  deploy.ts       # deploy orchestration
  pin.ts          # pin, status, unpin
  context.ts      # Logger, events, createContext
  fs.ts           # @omnipin/core/fs (Node.js only)
  *.ts            # Other entry points (ens, safe, ipfs, swarm, ...)
  /providers      # Provider registry (index.ts), /ipfs and /swarm providers
  /utils          # Packing, ENS, Safe, bridges, deposits
/packages/cli/src
  cli.ts          # CLI entry point
  /actions        # CLI actions (deploy, pin, status, ...)
  /utils          # env → config mapping, logger, progress bar
/packages/foc/src      # @omnipin/foc, one directory per entry point (fil-pay, warm-storage, ...)
/packages/filebase-upload/src  # @omnipin/filebase-upload
/docs             # VitePress site
```

---

## 7. Key Patterns

### Supported Methods
- `pin` - Only pinning supported
- `upload` - Only upload supported
- `both` - Both upload and pin supported

### Token Parsing
The CLI parses `OMNIPIN_*` env vars in `packages/cli/src/utils/env.ts` and turns them into a `ProvidersConfig` with `providersFromEnv`.

### Releases
Record every change to a published package with `pnpm change` (or `pnpm change <pkg> --bump none` when it needs no release). CI turns pending intents into a "Version packages" PR: `pnpm version -r` deletes the change files it consumes and writes each package's `CHANGELOG.md`, which the GitHub releases are made from. Merging it stages the new versions on npm, which go live after `pnpm stage approve`. Packages with a `deno.json` are published to JSR in the same run. npm only accepts a trusted publisher for an existing package, so publish a new package's first version by hand (`pnpm --filter <pkg> publish --access public`) after the "Version packages" PR is opened and before it is merged; CI tags it and publishes it to JSR. Add the trusted publisher (`npm trust github <pkg> --repo omnipin/omnipin --file release.yml --allow-stage-publish`) right before the package's next release: npm expires a configuration that sees no publish within 2 days.

### Documentation
Use `context7` tools to search docs when needed.
