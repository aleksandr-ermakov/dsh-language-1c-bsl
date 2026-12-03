/**
 * The Chat fence layer: a fenced code block whose language is 1C.
 *
 * The fence slot is a layer chain around one Markdown code fence. A layer that
 * returns its own element replaces the inner block, which is how the host draws
 * math and diffs; this layer does the same for `bsl`, `sbsl`, `1c`, `os`,
 * `sdbl` and their spellings, and returns the untouched `children` for every
 * other language so other layers keep working.
 *
 * The card mirrors a host code block — a title bar naming the language with the
 * copy action over a scrollable body — using the Markdown code-block tokens. The
 * copy action is withheld while the fence is still streaming, because a copy
 * then would silently hand over half the code.
 */
import { isOneCLanguage, isQueryLanguage, tokenizeSource } from './lexer.js'
import { renderCodeBlock } from './render.js'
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
  const streaming = props.streaming === true
  const ours = isOneCLanguage(language)
  // A ```sdbl block is a whole query, not a module with a query in a string.
  const query = isQueryLanguage(language)
  const lines = useMemo(function tokenize() {
    return ours ? tokenizeSource(code, { query }) : null
  }, [ours, query, code])
  const [status, setStatus] = useState('idle')

  useEffect(function resetStatus() {
    if (status === 'idle') return undefined
    const timer = setTimeout(function forget() { setStatus('idle') }, 1600)
    return function clear() { clearTimeout(timer) }
  }, [status])

  const copy = useCallback(function onCopy() {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard === undefined || clipboard === null || typeof clipboard.writeText !== 'function') {
      setStatus('failed')
      return
    }
    const result = clipboard.writeText(code)
    if (result !== undefined && typeof result.then === 'function') {
      result.then(function done() { setStatus('copied') }, function failed() { setStatus('failed') })
    }
  }, [code])

  if (!ours || lines === null) return props.children === undefined ? null : props.children

  const t = typeof props.t === 'function' ? props.t : fallbackLabel
  const label = status === 'copied' ? t('copied') : status === 'failed' ? t('copyFailed') : t('copy')
  return h('div', { className: CLASS.fence, 'data-lang1c': 'fence' },
    h('div', { className: CLASS.fenceBar },
      h('span', { className: CLASS.fenceTitle }, languageLabel(language, t)),
      streaming
        ? null
        : h('button', {
          type: 'button',
          className: CLASS.fenceCopy,
          onClick: copy,
          title: label,
          'aria-live': 'polite',
        }, label)),
    h('div', { className: CLASS.fenceBody }, renderCodeBlock(lines)))
}

/**
 * Name the block by the language the author wrote, as a host code block does.
 * @param language - the fence's language word.
 * @param t - locale reader, used when the fence names no language at all.
 * @returns the title bar label.
 */
function languageLabel(language, t) {
  const word = String(language === undefined || language === null ? '' : language).trim()
  return word === '' ? t('fenceTitle') : word.toUpperCase()
}

/**
 * Label reader used when the slot supplies no locale seat.
 * @param key - dictionary key.
 * @returns the same key.
 */
function fallbackLabel(key) {
  return key
}
