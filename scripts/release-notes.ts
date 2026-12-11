/**
 * Print the GitHub release notes for a package version in Changesets' format:
 * the version's CHANGELOG.md section without its heading, each entry prefixed
 * with the commit that added its change file.
 *
 * Usage: node scripts/release-notes.ts <package name> <version>
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const [name, version] = process.argv.slice(2)
if (!name || !version) {
  console.error('Usage: node scripts/release-notes.ts <package name> <version>')
  process.exit(1)
}

const packageDirs = new Map<string, string>()
for (const entry of readdirSync('packages')) {
  const manifest = join('packages', entry, 'package.json')
  if (existsSync(manifest))
    packageDirs.set(JSON.parse(readFileSync(manifest, 'utf8')).name, entry)
}

/** Lines of a version's CHANGELOG.md section, without its heading. */
const section = (pkg: string, ver: string): string[] => {
  const dir = packageDirs.get(pkg)
  const changelog = dir && join('packages', dir, 'CHANGELOG.md')
  if (!changelog || !existsSync(changelog)) return []
  const lines = readFileSync(changelog, 'utf8').split('\n')
  const start = lines.indexOf(`## ${ver}`)
  if (start === -1) return []
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '))
  return lines.slice(start + 1, end === -1 ? undefined : end)
}

/** Short hash of the commit that added the change file containing `text`. */
const commitOf = (text: string): string | undefined =>
  execFileSync(
    'git',
    [
      'log',
      '--diff-filter=A',
      '--format=%h',
      '-n',
      '1',
      '-S',
      text,
      '--',
      '.changeset',
    ],
    { encoding: 'utf8' },
  ).trim() || undefined

const isDependencyUpdate = (line: string) =>
  line.startsWith('- Updated dependencies')

/** Commits behind a version's own entries, for its dependents' notes. */
const entryCommits = (pkg: string, ver: string): string[] =>
  section(pkg, ver)
    .filter((line) => line.startsWith('- ') && !isDependencyUpdate(line))
    .map((line) => commitOf(line.slice(2)))
    .filter((hash): hash is string => Boolean(hash))

const out: string[] = []
const lines = section(name, version)
for (let i = 0; i < lines.length; i++) {
  const line = lines[i] as string
  if (isDependencyUpdate(line)) {
    // `- Updated dependencies:` followed by `  - <name>@<version>` lines
    const deps: string[] = []
    while (lines[i + 1]?.startsWith('  - ')) deps.push(lines[++i] as string)
    const hashes = new Set(
      deps.flatMap((dep) => {
        const spec = dep.slice(4)
        const at = spec.lastIndexOf('@')
        return entryCommits(spec.slice(0, at), spec.slice(at + 1))
      }),
    )
    if (hashes.size === 0) out.push('- Updated dependencies')
    for (const hash of hashes) out.push(`- Updated dependencies [${hash}]`)
    out.push(...deps)
  } else if (line.startsWith('- ')) {
    const hash = commitOf(line.slice(2))
    out.push(hash ? `- ${hash}: ${line.slice(2)}` : line)
  } else if (line.startsWith('#')) {
    if (out.length && out.at(-1) !== '') out.push('')
    out.push(line, '')
  } else if (line.trim() !== '') {
    // Blank lines between entries are dropped for a compact list
    out.push(line)
  }
}

console.log(out.join('\n').trim())
