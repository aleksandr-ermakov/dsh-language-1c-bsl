/**
 * The document viewer's own toolbar action: copy the whole file.
 *
 * A renderer that replaces the built-in code viewer also takes over its copy
 * action, so this keeps that affordance where the host puts renderer controls —
 * the keyed `sidebar.right.tab.document.action` seat, rendered in the document
 * header before the reload button, for the selected implementation only.
 *
 * The control is icon-only, sized like the pane's own 28px buttons. Its
 * accessible name carries the state (`Copy file` → `Copied`), and a visually
 * hidden live region announces that change for screen readers.
 */
import { CLASS } from './style.js'

/**
 * Render the copy action.
 * @param props - the owner's `content` and the locale seat.
 * @returns the button, or null while there is no text to copy.
 */
export function BslDocumentAction(props) {
  const content = props.content
  const text = content !== undefined && content !== null && content.kind === 'text' ? content.text : null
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
    const result = clipboard.writeText(text === null ? '' : text)
    if (result !== undefined && typeof result.then === 'function') {
      result.then(function done() { setStatus('copied') }, function failed() { setStatus('failed') })
    }
  }, [text])

  if (text === null) return null
  const t = typeof props.t === 'function' ? props.t : fallbackLabel
  const label = status === 'copied' ? t('copied') : status === 'failed' ? t('copyFailed') : t('copyFile')
  return h('button', {
    type: 'button',
    className: CLASS.tool,
    onClick: copy,
    title: label,
    'aria-label': label,
    'data-lang1c': 'copy-file',
  },
  status === 'copied' ? h(CheckIcon) : h(CopyIcon),
  h('span', { className: CLASS.sr, 'aria-live': 'polite' }, status === 'idle' ? '' : label))
}

/**
 * Label reader used when the slot supplies no locale seat.
 * @param key - dictionary key.
 * @returns the same key.
 */
function fallbackLabel(key) {
  return key
}

/** Copy glyph: two overlapping sheets, stroked in the current colour. */
function CopyIcon() {
  return h('svg', {
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.4,
    'aria-hidden': 'true',
  },
  h('rect', { x: 2.6, y: 5.6, width: 7.8, height: 7.8, rx: 1.6 }),
  h('path', { d: 'M5.6 3.4a1.3 1.3 0 0 1 1.3-1.3h5.4a1.3 1.3 0 0 1 1.3 1.3v5.4a1.3 1.3 0 0 1-1.3 1.3' }))
}

/** Confirmation glyph shown for a moment after a successful copy. */
function CheckIcon() {
  return h('svg', {
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.6,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  },
  h('path', { d: 'M3 8.6 L6.4 12 L13 4.8' }))
}
