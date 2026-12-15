/**
 * The Chat fence layer: a fenced code block whose language is 1C.
 *
 * The fence slot is a layer chain around one Markdown code fence. A layer that
 * returns its own element replaces the inner block, which is how the host draws
 * math and diffs; this layer does the same for `bsl`, `sbsl`, `1c`, `os`,
 * `sdbl`, their query spellings and their diff spellings, and returns the
 * untouched `children` for every other language so other layers keep working.
 *
 * The card reproduces the host's own code card: the same block/banner/content
 * structure, the same typography and colours (declared in `stylesheet.css` from
 * the host's variables), the language word as written, and the two icon actions
 * of the host toolbar — wrap toggle and copy — with the host's glyph geometry.
 * No Harness package is imported: the markup and artwork are copied.
 */
import { isOneCLanguage, isQueryLanguage, tokenizeSource } from './lexer.js'
import { renderCodeLines } from './render.js'
import { CLASS } from './style.js'

/**
 * Render one fenced code block.
 * @param props - the fence (`lang`, `code`, `streaming`), the inner layer
 * content, and the locale seat.
 * @returns the highlighted block for a 1C language, otherwise the inner content.
 */
export function BslFence(props) {
  const language = props.lang
  const code = props.code === undefined || props.code === null ? '' : String(props.code)
  const ours = isOneCLanguage(language)
  // A ```sdbl block is a whole query, not a module with a query in a string.
  const query = isQueryLanguage(language)
  const lines = useMemo(function tokenize() {
    return ours ? tokenizeSource(code, { query }) : null
  }, [ours, query, code])
  const [copied, setCopied] = useState(false)
  const [wrapped, setWrapped] = useState(true)

  useEffect(function resetCopied() {
    if (!copied) return undefined
    const timer = setTimeout(function forget() { setCopied(false) }, 1000)
    return function clear() { clearTimeout(timer) }
  }, [copied])

  const copy = useCallback(function onCopy() {
    if (copied) return
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard === undefined || clipboard === null || typeof clipboard.writeText !== 'function') return
    const result = clipboard.writeText(code)
    if (result !== undefined && typeof result.then === 'function') {
      result.then(function done() { setCopied(true) }, function failed() { /* no clipboard permission */ })
    }
  }, [code, copied])

  const toggleWrap = useCallback(function onWrap() {
    setWrapped(function flip(value) { return !value })
  }, [])

  if (!ours || lines === null) return props.children === undefined ? null : props.children

  const t = typeof props.t === 'function' ? props.t : fallbackLabel
  const copyLabel = copied ? t('copied') : t('copy')
  const wrapAction = wrapped ? t('unwrap') : t('wrap')
  return h('div', {
    className: CLASS.fence,
    'data-lang1c': 'fence',
    'data-code-wrap': wrapped ? 'true' : 'false',
  },
  h('div', { className: CLASS.bannerWrap },
    h('div', { className: CLASS.header, 'data-code-block-banner': '' },
      h('div', { className: CLASS.heading },
        h('span', { className: CLASS.language }, languageLabel(language, t))),
      h('div', { className: CLASS.actions },
        h('button', {
          type: 'button',
          className: CLASS.action,
          'aria-label': wrapAction,
          'aria-pressed': wrapped,
          title: wrapAction,
          onClick: toggleWrap,
        }, wrapped ? h(IconNowrap) : h(IconWrap)),
        h('button', {
          type: 'button',
          className: CLASS.action,
          'aria-label': copyLabel,
          title: copyLabel,
          onClick: copy,
        }, copied ? h(IconCheck) : h(IconCopy))))),
  h('div', { className: CLASS.content, 'data-code-block-content': '' },
    h('pre', {
      className: CLASS.pre,
      style: { backgroundColor: 'var(--shiki-background)', color: 'var(--shiki-foreground)' },
      tabIndex: 0,
    }, h('code', null, renderCodeLines(lines)))))
}

/**
 * Name the block by the language the author wrote, as a host code block does:
 * the word stays in its own case.
 * @param language - the fence's language word.
 * @param t - locale reader, used when the fence names no language at all.
 * @returns the title bar label.
 */
function languageLabel(language, t) {
  const word = String(language === undefined || language === null ? '' : language).trim()
  return word === '' ? t('fenceTitle') : word
}

/**
 * Label reader used when the slot supplies no locale seat.
 * @param key - dictionary key.
 * @returns the same key.
 */
function fallbackLabel(key) {
  return key
}

/** Host glyph `wrap-fill`: wrapping on, a line turning back. */
function IconWrap() {
  return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M10.9999 8C10.9999 6.89543 10.1046 6 9 6H4.5V5H9C10.6568 5 11.9999 6.34315 11.9999 8C11.9999 9.65685 10.6568 11 9 11H6.20703L6.85351 11.6465L6.14648 12.3535L4.64652 10.8536C4.45126 10.6583 4.45126 10.3417 4.64652 10.1464L6.14648 8.64648L6.85351 9.35352L6.20703 10H9C10.1046 10 10.9999 9.10457 10.9999 8Z', fill: 'currentColor' }),
    h('path', { d: 'M2 15H1V1H2V15Z', fill: 'currentColor' }),
    h('path', { d: 'M15 15H14V1H15V15Z', fill: 'currentColor' }))
}

/** Host glyph `nowrap-fill`: wrapping off, the line runs straight. */
function IconNowrap() {
  return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M2 15H1V1H2V15Z', fill: 'currentColor' }),
    h('path', { d: 'M12.3535 7.64645C12.5487 7.84171 12.5487 8.15829 12.3535 8.35355L9.85352 10.8535L9.14648 10.1465L10.793 8.5H3.5V7.5H10.793L9.14648 5.85352L9.85352 5.14648L12.3535 7.64645Z', fill: 'currentColor' }),
    h('path', { d: 'M15 15H14V1H15V15Z', fill: 'currentColor' }))
}

/** Host glyph `copy-outline`. */
function IconCopy() {
  return h('svg', {
    width: 14,
    height: 14,
    viewBox: '0 0 16 16',
    fill: 'none',
    'stroke-width': 1,
    'aria-hidden': 'true',
  },
  h('rect', { 'vector-effect': 'non-scaling-stroke', x: 1.52075, y: 4.07373, width: 10.3932, height: 10.3932, rx: 2, stroke: 'currentColor' }),
  h('path', {
    d: 'M11.9792 1.53296C13.36 1.53296 14.4792 2.65225 14.4792 4.03296V9.42847C14.4792 10.3756 13.9521 11.1987 13.1755 11.6228V10.3298C13.3652 10.0787 13.4792 9.7674 13.4792 9.42847V4.03296C13.4792 3.20453 12.8077 2.53296 11.9792 2.53296H6.58374C6.27966 2.53301 5.99684 2.6235 5.7605 2.77905H4.42358C4.85652 2.03463 5.66056 1.53304 6.58374 1.53296H11.9792Z',
    fill: 'currentColor',
  }))
}

/** Host glyph `check-outline`, shown for a moment after a copy. */
function IconCheck() {
  return h('svg', {
    width: 14,
    height: 14,
    viewBox: '0 0 16 16',
    fill: 'none',
    'stroke-width': 1,
    'aria-hidden': 'true',
  },
  h('path', {
    'vector-effect': 'non-scaling-stroke',
    d: 'M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4',
    stroke: 'currentColor',
  }))
}
