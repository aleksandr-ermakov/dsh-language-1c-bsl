/**
 * Shared rendering of tokenized source lines.
 *
 * A line is rendered as its plain text with the tokenized spans wrapped in
 * `<span class="lang1c-t-*">`. Characters between spans are emitted as plain
 * strings, so an uncolourized operator, dot or identifier costs one text node
 * instead of a styled element.
 */
import { TOKEN_CLASS } from './style.js'

/**
 * Render one tokenized line's children.
 * @param line - the line's text.
 * @param tokens - the line's spans, in source order.
 * @param keyPrefix - unique prefix for this line, so siblings keep stable keys.
 * @returns either the untouched text (no spans) or an array of text and spans.
 */
export function renderTokens(line, tokens, keyPrefix) {
  if (tokens === undefined || tokens.length === 0) return line
  const children = []
  let position = 0
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token.s > position) children.push(line.slice(position, token.s))
    const text = line.slice(token.s, token.e)
    const className = TOKEN_CLASS[token.t]
    children.push(className === undefined
      ? text
      : h('span', { key: keyPrefix + ':' + index, className }, text))
    position = token.e
  }
  if (position < line.length) children.push(line.slice(position))
  return children
}

/**
 * Render a source block as `<code>` children, the way the host's code block
 * draws its lines: one `<span class="line">` per source line, joined by
 * newlines, so the DOM shape matches a Shiki block.
 * @param lines - tokenized source lines.
 * @returns the `<code>` children holding every line and its newlines.
 */
export function renderCodeLines(lines) {
  const children = []
  for (let index = 0; index < lines.length; index += 1) {
    if (index > 0) children.push('\n')
    const parts = renderTokens(lines[index].text, lines[index].tokens, 'l' + index)
    const lineChildren = typeof parts === 'string' ? [parts] : parts
    children.push(h('span', { key: 'line' + index, className: 'line' }, lineChildren))
  }
  return children
}
