/**
 * Verify that the Chat code card still copies the host's own code block.
 *
 * The plugin cannot import `@deepseek-ai/dsh-client-ui-primitives` (Harness
 * packages are off limits to plugins), so the card's markup, CSS values and
 * icon geometry are copied by hand from that package. A DSH upgrade can move
 * any of those values, and a copy that silently lags would make this plugin's
 * blocks drift away from the ones the host draws.
 *
 * This script reads the primitives release named by {@link HOST_PRIMITIVES_VERSION}
 * — from the registry, or from a local tarball given with `--tarball` — takes the
 * values the host actually uses (`CodeCard.module.css`, `CodeBlock.module.css`,
 * `icons/artwork.ts`), and checks that our stylesheet and fence component still
 * carry them. No Harness package is imported and no toolchain is required: the
 * tarball is unpacked in memory.
 *
 * Usage: node scripts/check-host-card.mjs [--version <v>] [--tarball <file>]
 * Exit codes: 0 match, 1 drift, 2 the host package could not be read.
 */
import { gunzipSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The primitives release this plugin's card was copied from. */
const HOST_PRIMITIVES_VERSION = '0.2.2-rc.5'

/** Registry location of one primitives release. */
const REGISTRY = 'https://registry.npmjs.org/@deepseek-ai/dsh-client-ui-primitives/-/dsh-client-ui-primitives-'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Read a command line flag's value.
 * @param name - flag name without dashes.
 * @param fallback - value when the flag is absent.
 * @returns the flag value, or undefined when the flag is absent.
 */
function option(name, fallback) {
  const index = process.argv.indexOf('--' + name)
  if (index === -1) return fallback
  const value = process.argv[index + 1]
  return value === undefined || value.startsWith('--') ? undefined : value
}

/**
 * Read one rule block from CSS text.
 * @param css - stylesheet text.
 * @param selector - exact selector, without the trailing `{`.
 * @returns the declarations inside the block, or null when the block is absent.
 */
function ruleOf(css, selector) {
  const pattern = new RegExp(escapeRegex(selector) + '\\s*\\{([^}]*)\\}')
  const match = pattern.exec(css)
  return match === null ? null : match[1]
}

/**
 * Read one declaration of a rule block.
 * @param css - stylesheet text.
 * @param selector - exact selector.
 * @param property - CSS property name.
 * @returns the value, or null when the rule or the declaration is absent.
 */
function declarationOf(css, selector, property) {
  const block = ruleOf(css, selector)
  if (block === null) return null
  const pattern = new RegExp('(?:^|;)\\s*' + escapeRegex(property) + '\\s*:\\s*([^;]+)')
  const match = pattern.exec(block)
  return match === null ? null : match[1].trim()
}

/** @param text - literal text. @returns the text as a regular expression. */
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Collect the SVG path data of one glyph entry in the host artwork.
 * @param artwork - artwork source text.
 * @param glyph - glyph key, such as `wrap-fill`.
 * @returns every `d` attribute value of that entry.
 */
function glyphPaths(artwork, glyph) {
  const start = artwork.indexOf("'" + glyph + "':")
  if (start === -1) return []
  // Every artwork entry is one line; take that line, not the next quote, which
  // would be the opening quote of the entry's own SVG string.
  const lineStart = artwork.lastIndexOf('\n', start) + 1
  const lineEnd = artwork.indexOf('\n', start)
  const entry = artwork.slice(lineStart, lineEnd === -1 ? artwork.length : lineEnd)
  const paths = []
  for (const match of entry.matchAll(/\sd="([^"]+)"/g)) paths.push(match[1])
  return paths
}

/**
 * Unpack a gzipped tar archive in memory.
 * @param tarball - `.tgz` bytes.
 * @returns file contents by archive path.
 */
function untarGzip(tarball) {
  const tar = gunzipSync(tarball)
  const files = new Map()
  let offset = 0
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    const name = header.subarray(0, 100).toString('utf8').replace(/\0[\s\S]*$/, '')
    if (name === '') break
    const size = parseInt(header.subarray(124, 136).toString('ascii').replace(/\0[\s\S]*$/, '').trim() || '0', 8)
    const type = header[156]
    const dataStart = offset + 512
    if (type === 48 || type === 0) files.set(name, tar.subarray(dataStart, dataStart + size))
    offset = dataStart + Math.ceil(size / 512) * 512
  }
  return files
}

/**
 * Load the host sources this check compares against.
 * @param version - primitives release.
 * @param tarballPath - local `.tgz`, when the registry must not be used.
 * @returns the module CSS of the card, the code block, and the icon artwork.
 */
async function loadHostSources(version, tarballPath) {
  let tarball
  if (tarballPath !== undefined) {
    tarball = await readFile(tarballPath)
  } else {
    const response = await fetch(REGISTRY + version + '.tgz')
    if (!response.ok) throw new Error('registry answered ' + response.status + ' for ' + version)
    tarball = Buffer.from(await response.arrayBuffer())
  }
  const files = untarGzip(tarball)
  const text = path => {
    const content = files.get(path)
    if (content === undefined) throw new Error('package does not contain ' + path)
    return content.toString('utf8')
  }
  return {
    card: text('package/src/CodeCard.module.css'),
    block: text('package/src/markdown/CodeBlock.module.css'),
    artwork: text('package/src/icons/artwork.ts'),
  }
}

/**
 * Record one expectation that the host source satisfies and our copy must too.
 * @param report - collected problems.
 * @param label - what is checked.
 * @param file - our file text.
 * @param expected - the value the host uses.
 */
function expectInside(report, label, file, expected) {
  if (expected === null || expected === undefined || expected === '') {
    report.push(label + ': the host source no longer declares it')
    return
  }
  if (!file.includes(expected)) report.push(label + ': host uses "' + expected + '", our copy does not')
}

async function main() {
  const version = option('version', HOST_PRIMITIVES_VERSION)
  const tarballPath = option('tarball', undefined)

  let host
  try {
    host = await loadHostSources(version, tarballPath)
  } catch (error) {
    console.error('cannot read @deepseek-ai/dsh-client-ui-primitives@' + version + ': ' + error.message)
    console.error('Pass --tarball <file> with a previously downloaded package to check offline.')
    return 2
  }

  const ours = await readFile(join(root, 'src', 'client', 'stylesheet.css'), 'utf8')
  const fence = await readFile(join(root, 'src', 'client', 'chat-fence.js'), 'utf8')
  const report = []

  // Banner geometry and colours.
  expectInside(report, 'banner padding', ours, declarationOf(host.card, '.header', 'padding'))
  expectInside(report, 'banner font', ours, declarationOf(host.card, '.header', 'font'))
  expectInside(report, 'banner text colour', ours, declarationOf(host.card, '.header', 'color'))
  expectInside(report, 'language colour', ours, declarationOf(host.card, '.language', 'color'))
  expectInside(report, 'language font', ours, declarationOf(host.card, '.language', 'font-family'))
  // Action buttons.
  expectInside(report, 'action width', ours, declarationOf(host.card, '.action', 'width'))
  expectInside(report, 'action height', ours, declarationOf(host.card, '.action', 'height'))
  expectInside(report, 'action radius', ours, declarationOf(host.card, '.action', 'border-radius'))
  expectInside(report, 'actions gap', ours, declarationOf(host.card, '.actions', 'gap'))
  // Card and code body.
  expectInside(report, 'card radius', ours, declarationOf(host.block, '.block', 'border-radius'))
  expectInside(report, 'card margin', ours, declarationOf(host.block, '.block', 'margin'))
  expectInside(report, 'card background', ours, declarationOf(host.block, '.block', 'background'))
  expectInside(report, 'code padding', ours, declarationOf(host.block, '.card :where(pre)', 'padding'))
  expectInside(report, 'code wrapping', ours, declarationOf(host.block, '.block :where(pre)', 'white-space'))
  expectInside(report, 'code overflow wrap', ours, declarationOf(host.block, '.card :where(pre)', 'overflow-wrap'))
  // Icon geometry.
  for (const glyph of ['wrap-fill', 'nowrap-fill', 'copy-outline', 'check-outline']) {
    const paths = glyphPaths(host.artwork, glyph)
    if (paths.length === 0) report.push('icon ' + glyph + ': no artwork found in the host package')
    for (const path of paths) expectInside(report, 'icon ' + glyph, fence, path)
  }

  console.log('host primitives: @deepseek-ai/dsh-client-ui-primitives@' + version)
  if (report.length === 0) {
    console.log('ok: the chat card matches the host code card')
    return 0
  }
  console.log('drift detected:')
  for (const line of report) console.log('  - ' + line)
  console.log('')
  console.log('Refresh the copies from the same package (src/client/stylesheet.css,')
  console.log('src/client/chat-fence.js), then re-run this check. Do not import the package.')
  return 1
}

process.exitCode = await main()
