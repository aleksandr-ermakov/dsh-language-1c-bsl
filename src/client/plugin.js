/**
 * Client half of dsh-language-1c-bsl.
 *
 * Two surfaces, one tokenizer:
 *
 *   1. DOCUMENT PREVIEW - the Sidebar's document pane resolves a body by file
 *      suffix through `ctx.documentPreviews`. A registration with
 *      `priority: 'extension'` outranks the built-in code viewer, so modules
 *      (`.bsl`, `.sbsl`, `.os`) and bare queries (`.sdbl`) open highlighted,
 *      with line numbers, the wrap toggle honored, and source-line navigation
 *      answered. The viewer's own toolbar seat carries the copy action the
 *      built-in viewer had.
 *
 *   2. CHAT FENCES - a ```` ```bsl ```` block is drawn by this plugin instead of
 *      the Shiki code block, which has no 1C grammar. The fence slot is a layer
 *      chain: a wildcard layer (no `key`) is asked for every fence and returns
 *      the inner content unchanged for languages it does not own.
 *
 * Nothing is written outside these registrations, no Harness client package is
 * imported as a module, and every style value comes from a theme token.
 *
 * There is no `Config` on purpose: the file suffixes, the fence languages, the
 * word lists and the colours are constants, because the defaults are the
 * feature. Add options only when someone asks for them.
 */
import { BslFence } from './chat-fence.js'
import { BslDocumentAction } from './document-action.js'
import { BslDocumentBody, QueryDocumentBody } from './document-body.js'
import { EN, NS, RU } from './locales.js'
import { installStyles } from './style.js'

/**
 * Document implementations. A suffix belongs to exactly one of them: a `.sdbl`
 * file is a whole query, so it must not be read as a module with a query inside
 * a string literal.
 */
const VIEWERS = [
  {
    id: 'dsh-language-1c-bsl/preview',
    extensions: ['bsl', 'sbsl', 'os'],
    titleKey: 'viewer.title',
    body: BslDocumentBody,
  },
  {
    id: 'dsh-language-1c-bsl/query',
    extensions: ['sdbl'],
    titleKey: 'viewer.queryTitle',
    body: QueryDocumentBody,
  },
]

/** Module viewer id, also the keyed slot key of its body. */
export const VIEWER_ID = VIEWERS[0].id

/** Query viewer id. */
export const QUERY_VIEWER_ID = VIEWERS[1].id

/** Chat fence layer id. */
export const FENCE_ID = 'dsh-language-1c-bsl/fence'

/**
 * Nesting position of the fence layer: the lowest order is the outermost layer,
 * and this one only ever replaces the code block, so it belongs closest to it,
 * inside the host's own `math` / `diff` layers.
 */
export const FENCE_ORDER = 10

/** Client services this plugin needs; without them it stays inactive. */
export const inject = ['slots', 'locale', 'documentPreviews']

/**
 * Register the viewers, their copy actions, and the chat fence layer.
 * @param ctx - the Client plugin context.
 */
export function apply(ctx) {
  ctx.effect(function registerStyles() {
    return installStyles()
  }, 'dsh-language-1c-bsl: styles')

  ctx.effect(function registerCopy() {
    const disposers = []
    const add = function add(locale, dictionary) {
      try {
        const dispose = ctx.locale.register(NS, locale, dictionary)
        if (typeof dispose === 'function') disposers.push(dispose)
      } catch (error) {
        // The page-language fallback still resolves the namespace.
      }
    }
    add('en', EN)
    add('ru', RU)
    return function removeCopy() {
      for (let index = 0; index < disposers.length; index += 1) {
        try { disposers[index]() } catch (error) { /* already gone */ }
      }
    }
  }, 'dsh-language-1c-bsl: dictionaries')

  const translate = bindTranslate(ctx)

  for (const viewer of VIEWERS) {
    ctx.effect(function registerViewer() {
      return ctx.documentPreviews.register({
        id: viewer.id,
        extensions: viewer.extensions,
        priority: 'extension',
        title: function viewerTitle() { return translate(viewer.titleKey) },
        loading: 'text-pages',
        wrap: true,
        sourceLines: true,
      })
    }, 'dsh-language-1c-bsl: implementation ' + viewer.id)

    ctx.effect(function registerBody() {
      return ctx.slots.inject('sidebar.right.tab.document', function () {
        return ctx.slots.register({ name: 'sidebar.right.tab.document', key: viewer.id }, viewer.body)
      })
    }, 'dsh-language-1c-bsl: body ' + viewer.id)

    ctx.effect(function registerAction() {
      return ctx.slots.inject('sidebar.right.tab.document.action', function () {
        return ctx.slots.register({
          name: 'sidebar.right.tab.document.action',
          key: viewer.id,
          locale: NS,
        }, BslDocumentAction)
      })
    }, 'dsh-language-1c-bsl: copy action ' + viewer.id)
  }

  ctx.effect(function registerFence() {
    return ctx.slots.inject('conversation.chat.markdown.fence', function () {
      return ctx.slots.register({
        name: 'conversation.chat.markdown.fence',
        id: FENCE_ID,
        order: FENCE_ORDER,
        locale: NS,
      }, BslFence)
    })
  }, 'dsh-language-1c-bsl: chat fence')
}

/**
 * Bind the namespace reader, tolerating an older locale service.
 * @param ctx - the Client plugin context.
 * @returns a reader returning the key itself when the namespace is unavailable.
 */
function bindTranslate(ctx) {
  try {
    if (typeof ctx.locale.bind === 'function') return ctx.locale.bind(NS)
  } catch (error) {
    // Fall through to the identity reader.
  }
  return function identity(key) { return key }
}
