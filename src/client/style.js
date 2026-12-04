/**
 * Class names, token colours, and the style element's lifecycle.
 *
 * The CSS itself lives in `stylesheet.css` and is inlined by the build, so it is
 * edited as CSS rather than as a JavaScript string. This module owns the names
 * the components use, the token-kind → class table, and installing the sheet.
 */

/** Id of the style element, so a re-applied module replaces its own sheet. */
const STYLE_ID = 'dsh-language-1c-bsl'

/** Class names used by the components. Kept in one place to stay greppable. */
export const CLASS = {
  view: 'lang1c-view',
  scroll: 'lang1c-scroll',
  pre: 'lang1c-pre',
  line: 'lang1c-line',
  number: 'lang1c-number',
  code: 'lang1c-code',
  fence: 'lang1c-fence',
  bannerWrap: 'lang1c-fence-banner-wrap',
  header: 'lang1c-fence-header',
  heading: 'lang1c-fence-heading',
  language: 'lang1c-fence-language',
  actions: 'lang1c-fence-actions',
  action: 'lang1c-fence-action',
  content: 'lang1c-fence-content',
  pre: 'lang1c-fence-pre',
  tool: 'lang1c-tool',
  sr: 'lang1c-sr',
}

/**
 * Token kind to class name. A kind missing here is simply not colourized, which
 * is the safe default for anything new the tokenizer learns.
 */
export const TOKEN_CLASS = {
  keyword: 'lang1c-t-keyword',
  constant: 'lang1c-t-constant',
  type: 'lang1c-t-type',
  function: 'lang1c-t-function',
  directive: 'lang1c-t-directive',
  // Preprocessor directives are the same kind of instruction as compile-time
  // annotations, so they share one class and one colour.
  preprocessor: 'lang1c-t-directive',
  parameter: 'lang1c-t-parameter',
  string: 'lang1c-t-string',
  'string-expression': 'lang1c-t-string-expression',
  comment: 'lang1c-t-comment',
  number: 'lang1c-t-number',
  date: 'lang1c-t-date',
  label: 'lang1c-t-label',
  punctuation: 'lang1c-t-punctuation',
  'query-keyword': 'lang1c-t-query-keyword',
}


/**
 * Placeholder the build replaces with the contents of `stylesheet.css`. Keeping
 * the CSS out of a template literal means a backtick or `${` in a CSS comment
 * cannot break the generated bundle.
 */
const STYLESHEET = '@STYLESHEET@'

/**
 * Add the plugin stylesheet to the page.
 * @returns a disposer that removes this module's own style element.
 */
export function installStyles() {
  if (typeof document === 'undefined' || document.head === null) return function noop() {}
  const previous = document.getElementById(STYLE_ID)
  if (previous !== null) previous.remove()
  const element = document.createElement('style')
  element.id = STYLE_ID
  element.textContent = STYLESHEET
  document.head.appendChild(element)
  return function removeStyles() {
    if (element.parentNode !== null) element.remove()
  }
}
