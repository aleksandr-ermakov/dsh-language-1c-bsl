/**
 * The 1C document bodies: a module or a query in the Sidebar's document pane,
 * highlighted by this plugin instead of the built-in code viewer.
 *
 * The document owner hands over accumulated text, the wrap preference, and a
 * scrollport callback. Everything here is presentation: the text is tokenized
 * once per change, each source line becomes one row with its number, and the
 * scroller reports itself to the owner so line navigation (a `:120` link from a
 * tool result, say) can scroll and mark a row.
 *
 * Two entry points, one renderer: a `.sdbl` file is a bare query, so it is read
 * as SDBL from the first character instead of as a module with a query inside a
 * string literal.
 */
import { tokenizeSource } from './lexer.js'
import { renderTokens } from './render.js'
import { CLASS } from './style.js'

/**
 * Render a module (`.bsl`, `.sbsl`, `.os`).
 * @param props - `resourceAddress`, `content`, `wrap`, `scrollportRef`.
 * @returns the highlighted source, or null for content that is not text.
 */
export function BslDocumentBody(props) {
  return renderDocument(props, false)
}

/**
 * Render a query (`.sdbl`).
 * @param props - the same inputs as {@link BslDocumentBody}.
 * @returns the highlighted query, or null for content that is not text.
 */
export function QueryDocumentBody(props) {
  return renderDocument(props, true)
}

/**
 * Render one document body.
 * @param props - owner inputs and the locale seat when one is asked for.
 * @param query - whether the whole text is an SDBL query.
 * @returns the highlighted source, or null for content that is not text.
 */
function renderDocument(props, query) {
  const content = props.content
  const text = content !== undefined && content !== null && content.kind === 'text' ? content.text : null
  const lines = useMemo(function tokenize() {
    return text === null ? null : tokenizeSource(text, { query })
  }, [text, query])
  if (lines === null) return null

  const digits = Math.max(4, String(lines.length).length)
  const rows = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const number = String(index + 1)
    rows.push(h('div', {
      key: index,
      className: CLASS.line,
      'data-textpreview-line': number,
    },
    h('span', { className: CLASS.number, 'aria-hidden': 'true' }, number),
    h('span', { className: CLASS.code }, renderTokens(line.text, line.tokens, 'l' + index))))
  }

  // `data-code-preview` is the document owner's marker for "a code renderer owns
  // the scrolling": its body then becomes a flex column and stops scrolling
  // itself, which is how the built-in code viewer and this one both work.
  return h('div', {
    className: CLASS.view,
    'data-code-preview': '',
    'data-lang1c': query ? 'query' : 'document',
    'data-wrap': props.wrap === true ? 'true' : 'false',
    style: { '--lang1c-digits': String(digits) },
  },
  h('div', {
    className: CLASS.scroll,
    ref: props.scrollportRef,
    role: 'region',
    'aria-label': fileNameOf(props.resourceAddress),
  },
  h('pre', { className: CLASS.pre }, rows)))
}

/**
 * Read the file name out of a document address, for the region label.
 * @param address - complete file resource address.
 * @returns the last path segment, or undefined when there is none.
 */
function fileNameOf(address) {
  const raw = String(address === undefined || address === null ? '' : address)
  const withoutQuery = raw.split(/[?#]/)[0]
  const parts = withoutQuery.split(/[\\/]/)
  const name = parts[parts.length - 1]
  return name === '' ? undefined : name
}
