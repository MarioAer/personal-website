import { readFile, writeFile, readdir, mkdir, rm, cp } from 'node:fs/promises'
import { join, relative, basename, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isEmail, isRecord, isRegistry, validateRegistry } from './lib/registry.ts'
import type { Registry } from './lib/registry.ts'
import { checkVariant } from './lib/contract.ts'
import { insertAtHeadStart, rewriteScriptSrc } from './lib/html.ts'
import { HEAD_MARKUP } from './lib/policy.ts'
import type { VariantFiles } from './lib/contract.ts'
import { specVersions } from './lib/spec.ts'
import { legalPage, PLACEHOLDER_LEGAL_EMAIL } from './lib/legal.ts'

/** A file found under a directory, with both its absolute path and its path relative to that root. */
interface FoundFile {
  absolute: string
  relative: string
}

/** The inputs of a build. */
export interface BuildOptions {
  /** Repository root: the folder holding `variants.json`, `variants/`, `shell/` and `spec/`. */
  root: string
  /** Output folder. Its basename must be `dist`, because it is removed recursively. */
  outDir: string
  /** Deployment base path, normalised by `normaliseBasePath`. Defaults to `/`. */
  basePath?: string | undefined
  /** The address the legal page shows, from `LEGAL_EMAIL`. Empty or missing means not configured. */
  legalEmail?: string | undefined
  /** A deployment build: fails when no `legalEmail` is configured instead of using a placeholder. */
  requireLegalEmail?: boolean | undefined
}

export interface BuildResult {
  warnings: string[]
}

const TEXT_EXTENSIONS = new Set(['.html', '.css', '.js', '.svg', '.json', '.txt', '.md'])

export function normaliseBasePath(value: string | undefined | null): string {
  const raw = (value ?? '').trim()
  if (raw === '' || raw === '/') return '/'
  return `/${raw.replace(/^\/+/, '').replace(/\/+$/, '')}/`
}

async function listFiles(dir: string, prefix = ''): Promise<FoundFile[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: FoundFile[] = []
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...(await listFiles(path, `${prefix}${entry.name}/`)))
    else files.push({ absolute: path, relative: `${prefix}${entry.name}` })
  }
  return files
}

/** The entries of a variant folder, sorted, split by how the build treats them. */
interface VariantTree {
  /** Regular files, which are checked and published. */
  files: FoundFile[]
  /** Dot entries (`.claude/`, `.DS_Store`), which are neither checked nor published. */
  skipped: string[]
  /** Symbolic links and other entries that are not a regular file or directory; each fails the build. */
  unsupported: string[]
}

/** True for an entry the build does not publish: tool state and system files such as `.DS_Store`. */
const isDotEntry = (name: string): boolean => name.startsWith('.')

/**
 * Walks a variant folder without following links. A link could name any file on the machine that
 * runs the build, and copying it would publish that file's contents.
 */
async function readVariantTree(dir: string, prefix = ''): Promise<VariantTree> {
  const tree: VariantTree = { files: [], skipped: [], unsupported: [] }
  const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    const path = join(dir, entry.name)
    const relativePath = `${prefix}${entry.name}`
    if (isDotEntry(entry.name)) tree.skipped.push(relativePath)
    else if (entry.isDirectory()) {
      const inner = await readVariantTree(path, `${relativePath}/`)
      tree.files.push(...inner.files)
      tree.skipped.push(...inner.skipped)
      tree.unsupported.push(...inner.unsupported)
    } else if (entry.isFile()) tree.files.push({ absolute: path, relative: relativePath })
    else tree.unsupported.push(relativePath)
  }
  return tree
}

async function readVariantFiles(found: FoundFile[]): Promise<VariantFiles> {
  const files: VariantFiles = new Map()
  for (const file of found) {
    const extension = file.relative.slice(file.relative.lastIndexOf('.'))
    files.set(file.relative, TEXT_EXTENSIONS.has(extension) ? await readFile(file.absolute, 'utf8') : null)
  }
  return files
}

/** Copies a variant folder, leaving out the dot entries that readVariantTree skipped. */
const copyVariant = (from: string, to: string): Promise<void> =>
  cp(from, to, { recursive: true, filter: (source) => source === from || !isDotEntry(basename(source)) })

async function listVariantFolders(root: string): Promise<string[]> {
  try {
    const entries = await readdir(join(root, 'variants'), { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
  } catch {
    return []
  }
}

function rewriteShellPath(html: string, basePath: string): string {
  return rewriteScriptSrc(html, '/shell/shell.js', `${basePath}shell/shell.js`)
}

/** Places the security policy and the theme script at the start of the page's head. */
function withPolicy(html: string, path: string): string {
  try {
    return insertAtHeadStart(html, HEAD_MARKUP)
  } catch (cause) {
    throw new Error(`${path}: ${cause instanceof Error ? cause.message : String(cause)}`)
  }
}

async function listSpecVersions(root: string): Promise<string[]> {
  try {
    return specVersions(await readdir(join(root, 'spec')))
  } catch {
    return []
  }
}

export async function build({ root, outDir, basePath, legalEmail, requireLegalEmail }: BuildOptions): Promise<BuildResult> {
  const base = normaliseBasePath(basePath)
  const configuredEmail = (legalEmail ?? '').trim()
  // Neither message may hold the value: build logs are readable by more people than the page's source is.
  if (configuredEmail !== '' && !isEmail(configuredEmail)) throw new Error('LEGAL_EMAIL is not a valid email address')
  if (configuredEmail === '' && requireLegalEmail) throw new Error('LEGAL_EMAIL is required for a deployment build but is not set')
  const registryPath = join(root, 'variants.json')

  let parsed: unknown
  try {
    parsed = JSON.parse(await readFile(registryPath, 'utf8'))
  } catch (cause) {
    throw new Error(`variants.json could not be read as JSON: ${cause instanceof Error ? cause.message : String(cause)}`)
  }

  const variantFolders = await listVariantFolders(root)
  const parsedDefault = isRecord(parsed) ? parsed.default : undefined
  const defaultTopLevelEntries = typeof parsedDefault === 'string' && variantFolders.includes(parsedDefault)
    ? (await readdir(join(root, 'variants', parsedDefault))).sort()
    : []

  const versions = await listSpecVersions(root)
  const specVersion = versions.at(-1)
  if (!specVersion) throw new Error('No specification found: spec/ must hold at least one <YYYY-MM-DD>.md file')

  const registryErrors = validateRegistry(parsed, { variantFolders, defaultTopLevelEntries, specVersions: versions })
  if (registryErrors.length > 0) throw new Error(`The registry is invalid:\n  ${registryErrors.join('\n  ')}`)
  // validateRegistry has already established every field below; this narrows the parsed JSON.
  if (!isRegistry(parsed)) throw new Error('The registry is invalid:\n  variants.json does not have the expected shape')
  const registry: Registry = parsed

  const warnings: string[] = []
  if (configuredEmail === '') warnings.push('LEGAL_EMAIL is not set; the legal page shows a placeholder address')
  for (const variant of registry.variants) {
    const tree = await readVariantTree(join(root, 'variants', variant.id))
    if (tree.unsupported.length > 0) {
      const errors = tree.unsupported.map((path) => `variants/${variant.id}/${path}: a symbolic link or special file is not allowed; variants hold regular files only`)
      throw new Error(`Variant "${variant.id}" breaks the contract:\n  ${errors.join('\n  ')}`)
    }
    warnings.push(...tree.skipped.map((path) => `variants/${variant.id}/${path}: dot entries are not published`))
    const files = await readVariantFiles(tree.files)
    const result = checkVariant({ id: variant.id, files })
    if (result.errors.length > 0) throw new Error(`Variant "${variant.id}" breaks the contract:\n  ${result.errors.join('\n  ')}`)
    warnings.push(...result.warnings)
  }

  if (basename(outDir) !== 'dist') {
    throw new Error(`outDir must end in "dist" before it is recursively removed, got "${outDir}"`)
  }
  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })

  await copyVariant(join(root, 'variants', registry.default), outDir)
  for (const variant of registry.variants) {
    await copyVariant(join(root, 'variants', variant.id), join(outDir, variant.id))
  }

  for (const file of await listFiles(outDir)) {
    if (!file.relative.endsWith('.html')) continue
    const html = await readFile(file.absolute, 'utf8')
    await writeFile(file.absolute, withPolicy(rewriteShellPath(html, base), file.relative))
  }

  await cp(join(root, 'shell'), join(outDir, 'shell'), { recursive: true })
  // Browsers request /favicon.ico for pages that declare no icon; variants that declare one keep it.
  await cp(join(root, 'shell', 'favicon.ico'), join(outDir, 'favicon.ico'))

  // The shell does not read `legal`, so the published registry leaves it out.
  const { legal: _legal, ...published } = registry
  await writeFile(join(outDir, 'variants.json'), `${JSON.stringify({ ...published, specVersion }, null, 2)}\n`)

  await writeFile(join(outDir, '.nojekyll'), '')
  await writeFile(join(outDir, '404.html'), withPolicy(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found</title>
<script type="module" src="${base}shell/shell.js"></script>
<style>
:root { color-scheme: light dark; --bg: #fbfaf8; --fg: #1b1b1a; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg: #14140f; --fg: #eceadf; } }
:root[data-theme="dark"] { --bg: #14140f; --fg: #eceadf; }
body{margin:0;padding-top:var(--shell-height,56px);background:var(--bg);color:var(--fg);font:16px/1.6 ui-sans-serif,system-ui,sans-serif}
main{max-width:40rem;margin:0 auto;padding:3rem 1rem}
</style>
</head>
<body>
<main>
<h1>Page not found</h1>
<p>Use the model switcher in the bar above to open one of the published versions of this site.</p>
</main>
</body>
</html>
`, '404.html'))
  await writeFile(join(outDir, 'legal.html'), withPolicy(legalPage(registry.legal, configuredEmail === '' ? PLACEHOLDER_LEGAL_EMAIL : configuredEmail, registry.contact, base), 'legal.html'))

  return { warnings }
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (invokedDirectly) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const { warnings } = await build({
    root,
    outDir: join(root, 'dist'),
    basePath: process.env.BASE_PATH,
    legalEmail: process.env.LEGAL_EMAIL,
    requireLegalEmail: process.env.REQUIRE_LEGAL_EMAIL === '1',
  })
  for (const warning of warnings) console.warn(`warning: ${warning}`)
  console.log(`Built ${relative(root, join(root, 'dist'))} for base path ${normaliseBasePath(process.env.BASE_PATH)}`)
}
