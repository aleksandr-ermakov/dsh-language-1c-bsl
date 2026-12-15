/**
 * Smoke tests for the built `client.js`.
 *
 * The bundle is the artifact DSH actually loads, and a browser is not available
 * here, so this script loads it the way the page does — through
 * `window.__ModuleLoader__` — with a minimal React stand-in, then exercises the
 * two registrations and renders both components as element trees. It catches
 * what `node --check` cannot: a broken module wrapper, a registration that no
 * longer matches the slot contract, and a component that throws on real props.
 *
 * It is not a substitute for looking at the page; it is the closest check that
 * does not need one.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import vm from 'node:vm'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGE = 'dsh-language-1c-bsl'
let failed = 0

/**
 * Queue-and-report shim, mirroring test/run.js without the test runner.
 * @param name - what the case pins down.
 * @param body - the assertions.
 */
async function check(name, body) {
  try {
    await body()
    console.log('ok   ' + name)
  } catch (error) {
    failed += 1
    console.log('FAIL ' + name)
    console.log(String(error && error.stack ? error.stack : error))
  }
}

/**
 * The clipboard the bundle talks to, and whether it accepts writes.
 * `setClipboard('deny')` makes the next write reject, which exercises the
 * failure label without a browser.
 */
let clipboardMode = 'ok'

/** @returns a React stand-in: elements become plain trees, hooks carry state. */
function createReact() {
  let instance = { states: [], cursor: 0 }
  const React = {
    createElement(type, props) {
      const children = []
      for (let index = 2; index < arguments.length; index += 1) children.push(arguments[index])
      return { type, props: props === null || props === undefined ? {} : props, children: children.flat(Infinity) }
    },
    useMemo(factory) { return factory() },
    useCallback(callback) { return callback },
    useEffect() {},
    useState(initial) {
      const index = instance.cursor
      instance.cursor += 1
      if (!(index in instance.states)) {
        instance.states[index] = typeof initial === 'function' ? initial() : initial
      }
      return [instance.states[index], function set(value) {
        instance.states[index] = typeof value === 'function' ? value(instance.states[index]) : value
      }]
    },
  }
  /**
   * Draw one component instance, keeping its hook state for the next draw.
   * @param component - the plugin component.
   * @param props - its props.
   * @returns the first tree and a redraw function.
   */
  const mount = (component, props) => {
    instance = { states: [], cursor: 0 }
    const draw = (nextProps) => {
      instance.cursor = 0
      return component(nextProps === undefined ? props : nextProps)
    }
    return { tree: draw(), redraw: draw }
  }
  return { React, mount }
}

/**
 * Walk a rendered element tree.
 * @param node - element, array, string or null.
 * @param visit - called for every element and every text run.
 */
function walk(node, visit) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit)
    return
  }
  if (typeof node === 'string' || typeof node === 'number') {
    visit({ text: String(node) })
    return
  }
  visit(node)
  for (const child of node.children) walk(child, visit)
}

/**
 * Concatenate every visible text run of a tree.
 * @param node - rendered element tree.
 * @returns the text the browser would show.
 */
function textOf(node) {
  const parts = []
  walk(node, entry => { if (entry.text !== undefined) parts.push(entry.text) })
  return parts.join('')
}

/**
 * @param node - rendered element tree.
 * @param predicate - element test.
 * @returns every element matching the predicate.
 */
function findAll(node, predicate) {
  const found = []
  walk(node, entry => { if (entry.text === undefined && predicate(entry)) found.push(entry) })
  return found
}

const source = await readFile(join(root, 'client.js'), 'utf8')

await check('the bundle has no module syntax left', () => {
  assert.equal(/^\s*import\s/m.test(source), false, 'import statement survived the build')
  assert.equal(/^\s*export\s/m.test(source), false, 'export statement survived the build')
  assert.equal(source.includes(PACKAGE), true)
})

await check('the stylesheet is inlined and the marker is gone', () => {
  assert.equal(source.includes('@STYLESHEET@'), false, 'the stylesheet marker survived the build')
  assert.ok(source.includes('.lang1c-t-directive'), 'the stylesheet is not in the bundle')
  assert.ok(source.includes('--shiki-token-parameter'), 'the stylesheet lost its token colours')
})

let loaded = null
const context = {
  window: { __ModuleLoader__: { load(definition) { loaded = definition } } },
  console,
  setTimeout,
  clearTimeout,
  navigator: {
    clipboard: {
      writeText() {
        return clipboardMode === 'ok' ? Promise.resolve() : Promise.reject(new Error('denied by the sandbox'))
      },
    },
  },
}
vm.runInNewContext(source, context, { filename: 'client.js' })

await check('the loader receives the package id and a factory', () => {
  assert.ok(loaded !== null, 'window.__ModuleLoader__.load was never called')
  assert.equal(loaded.id, PACKAGE)
  assert.equal(typeof loaded.factory, 'function')
})

const { React, mount } = createReact()
const module = loaded.factory(function require(id) {
  if (id === 'react') return React
  throw new Error('unexpected module request: ' + id)
})

await check('the module exports a plugin with an apply and its services', () => {
  assert.equal(typeof module.apply, 'function')
  assert.deepEqual(Array.from(module.inject), ['slots', 'locale', 'documentPreviews'])
})

/** Registration recorder standing in for the Client context. */
function createContext() {
  const dictionaries = new Map()
  const record = { viewers: [], bodies: [], actions: [], fence: null, styles: [], effects: 0 }
  const ctx = {
    effect(callback) {
      record.effects += 1
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : function noop() {}
    },
    locale: {
      register(namespace, locale, dictionary) {
        if (!dictionaries.has(namespace)) dictionaries.set(namespace, new Map())
        dictionaries.get(namespace).set(locale, dictionary)
        return function dispose() {}
      },
      bind(namespace) {
        return function translate(key) {
          const byLocale = dictionaries.get(namespace)
          const dictionary = byLocale === undefined ? undefined : byLocale.get('en')
          const value = dictionary === undefined ? undefined : dictionary[key]
          return value === undefined ? key : value
        }
      },
    },
    documentPreviews: {
      register(definition) {
        record.viewers.push(definition)
        return function dispose() {}
      },
    },
    slots: {
      inject(name, callback) {
        // The real service runs the callback while the slot declaration is alive.
        const dispose = callback()
        return function disposeInjection() {
          if (typeof dispose === 'function') dispose()
        }
      },
      register(options, component) {
        if (options.name === 'sidebar.right.tab.document') record.bodies.push({ options, component })
        if (options.name === 'sidebar.right.tab.document.action') record.actions.push({ options, component })
        if (options.name === 'conversation.chat.markdown.fence') record.fence = { options, component }
        return function dispose() {}
      },
    },
  }
  return { ctx, record }
}

const { ctx, record } = createContext()
module.apply(ctx)

/**
 * @param {readonly {id: string}[]} list - registered implementations or bodies.
 * @param {string} id - the implementation id to find.
 * @returns the matching registration, or undefined.
 */
function byId(list, id) {
  return list.find(entry => (entry.options === undefined ? entry.id : entry.options.key) === id)
}

const moduleViewer = byId(record.viewers, module.VIEWER_ID)
const queryViewer = byId(record.viewers, module.QUERY_VIEWER_ID)

await check('each suffix group has its own implementation, both outranking the code viewer', () => {
  assert.equal(record.viewers.length, 2, 'expected a module viewer and a query viewer')
  assert.equal(moduleViewer.priority, 'extension')
  assert.deepEqual(Array.from(moduleViewer.extensions).sort(), ['bsl', 'os', 'sbsl'])
  assert.equal(moduleViewer.loading, 'text-pages')
  assert.equal(moduleViewer.wrap, true)
  assert.equal(moduleViewer.sourceLines, true)
  assert.equal(moduleViewer.title(), '1C: BSL')

  assert.equal(queryViewer.priority, 'extension')
  assert.deepEqual(Array.from(queryViewer.extensions), ['sdbl'])
  assert.equal(queryViewer.title(), '1C: query')
})

await check('a suffix belongs to exactly one implementation', () => {
  const seen = new Map()
  for (const viewer of record.viewers) {
    for (const extension of viewer.extensions) {
      assert.equal(seen.has(extension), false, extension + ' is claimed twice')
      seen.set(extension, viewer.id)
    }
  }
})

await check('each body and copy action occupies its own implementation key', () => {
  for (const viewer of record.viewers) {
    const body = byId(record.bodies, viewer.id)
    assert.ok(body !== undefined, 'no body for ' + viewer.id)
    assert.equal(typeof body.component, 'function')
    const action = byId(record.actions, viewer.id)
    assert.ok(action !== undefined, 'no copy action for ' + viewer.id)
  }
  assert.equal(record.bodies.length, 2)
  assert.equal(record.actions.length, 2)
})

const moduleBody = byId(record.bodies, module.VIEWER_ID).component
const queryBody = byId(record.bodies, module.QUERY_VIEWER_ID).component
const queryAction = byId(record.actions, module.QUERY_VIEWER_ID).component
const moduleAction = byId(record.actions, module.VIEWER_ID).component

await check('the chat fence is a wildcard layer nested inside the host layers', () => {
  assert.ok(record.fence !== null, 'no fence layer registered')
  assert.equal(record.fence.options.id, module.FENCE_ID)
  assert.equal(record.fence.options.locale, 'dshLanguage1cBsl')
  assert.equal(record.fence.options.order, 10)
  assert.equal(record.fence.options.key, undefined, 'an exact key would not serve unknown languages')
})

await check('the document body renders one numbered row per source line', () => {
  const text = 'Процедура А()\n\tСообщить("да");\nКонецПроцедуры'
  let scrollport = null
  const tree = moduleBody({
    resourceAddress: 'file:///w/module.bsl',
    content: { kind: 'text', text, pages: [], eof: true },
    wrap: true,
    scrollportRef(node) { scrollport = node },
    addResource() {},
    setResources() {},
  })
  assert.equal(tree.props['data-code-preview'], '')
  assert.equal(tree.props['data-wrap'], 'true')
  // One gutter width for every row, so the code column cannot shift by digit count.
  assert.equal(tree.props.style['--lang1c-digits'], '4')
  const scroll = findAll(tree, entry => entry.props.className === 'lang1c-scroll')[0]
  assert.equal(scroll.props.role, 'region')
  assert.equal(scroll.props['aria-label'], 'module.bsl')
  const rows = findAll(tree, entry => entry.props['data-textpreview-line'] !== undefined)
  assert.equal(rows.length, 3)
  assert.deepEqual(rows.map(row => row.props['data-textpreview-line']), ['1', '2', '3'])
  assert.equal(textOf(rows[0]), '1Процедура А()')
  assert.equal(textOf(rows[2]), '3КонецПроцедуры')
  const keywords = findAll(tree, entry => entry.props.className === 'lang1c-t-keyword')
  assert.deepEqual(keywords.map(keyword => textOf(keyword)), ['Процедура', 'КонецПроцедуры'])
})

await check('a query file is read as SDBL from the first character', () => {
  const text = [
    '// Пробный запрос',
    'ВЫБРАТЬ ПЕРВЫЕ 10',
    '\tНоменклатура.Наименование КАК Наименование',
    'ИЗ',
    '\tСправочник.Номенклатура КАК Номенклатура',
    'ГДЕ',
    '\tНоменклатура.ПометкаУдаления = ЛОЖЬ',
    '\tИ Номенклатура.Ссылка = &Ссылка',
    'ИТОГИ СУММА(1) ПО Наименование',
  ].join('\n')
  const tree = queryBody({
    resourceAddress: 'file:///w/query.sdbl',
    content: { kind: 'text', text, pages: [], eof: true },
    wrap: false,
    scrollportRef() {},
    addResource() {},
    setResources() {},
  })
  assert.equal(tree.props['data-lang1c'], 'query')
  const words = findAll(tree, entry => entry.props.className === 'lang1c-t-query-keyword')
  assert.deepEqual(words.map(entry => textOf(entry)), ['ВЫБРАТЬ', 'ПЕРВЫЕ', 'КАК', 'ИЗ', 'КАК', 'ГДЕ', 'И', 'ИТОГИ', 'ПО'])
  const params = findAll(tree, entry => entry.props.className === 'lang1c-t-parameter')
  assert.deepEqual(params.map(entry => textOf(entry)), ['&Ссылка'])
  const constants = findAll(tree, entry => entry.props.className === 'lang1c-t-constant')
  assert.deepEqual(constants.map(entry => textOf(entry)), ['ЛОЖЬ'])
  const calls = findAll(tree, entry => entry.props.className === 'lang1c-t-function')
  assert.deepEqual(calls.map(entry => textOf(entry)).filter(name => name === 'СУММА'), ['СУММА'])
  // A query file has no annotations: `&Ссылка` must not read as a directive.
  assert.equal(findAll(tree, entry => entry.props.className === 'lang1c-t-directive').length, 0)
  const comments = findAll(tree, entry => entry.props.className === 'lang1c-t-comment')
  assert.deepEqual(comments.map(entry => textOf(entry)), ['// Пробный запрос'])
})

await check('the query viewer has its own copy action', () => {
  assert.ok(queryAction !== undefined, 'no copy action for the query viewer')
  const tree = queryAction({ content: { kind: 'text', text: 'ВЫБРАТЬ 1' }, t: key => key })
  assert.equal(tree.props['data-lang1c'], 'copy-file')
})

await check('a preprocessor directive is coloured like a compile-time annotation', () => {
  const text = '#Область Модуль\n&НаКлиенте\n#Если Сервер Тогда'
  const tree = moduleBody({
    resourceAddress: 'module.bsl',
    content: { kind: 'text', text, pages: [], eof: true },
    wrap: false,
    scrollportRef() {},
    addResource() {},
    setResources() {},
  })
  const directives = findAll(tree, entry => entry.props.className === 'lang1c-t-directive')
  // A `#` line is one span: its condition must not pick up keyword colours.
  assert.deepEqual(directives.map(entry => textOf(entry)), ['#Область Модуль', '&НаКлиенте', '#Если Сервер Тогда'])
  assert.equal(findAll(tree, entry => entry.props.className === 'lang1c-t-keyword').length, 0)
  const stray = findAll(tree, entry => entry.props.className === 'lang1c-t-preprocessor')
  assert.equal(stray.length, 0, 'preprocessor directives must not have a colour of their own')
})

await check('a label keeps its name in the "other" colour and paints only the colon', () => {
  const tree = moduleBody({
    resourceAddress: 'module.bsl',
    content: { kind: 'text', text: '\tПерейти ~Метка;\n\t~Метка:', pages: [], eof: true },
    wrap: false,
    scrollportRef() {},
    addResource() {},
    setResources() {},
  })
  const labels = findAll(tree, entry => entry.props.className === 'lang1c-t-label')
  assert.deepEqual(labels.map(entry => textOf(entry)), ['~Метка'])
  const punctuation = findAll(tree, entry => entry.props.className === 'lang1c-t-punctuation')
  assert.deepEqual(punctuation.map(entry => textOf(entry)), [';', ':'])
})

await check('a long file widens the gutter for every row', () => {
  const text = new Array(12345).fill('А = 1;').join('\n')
  const tree = moduleBody({
    resourceAddress: 'module.bsl',
    content: { kind: 'text', text, pages: [], eof: true },
    wrap: false,
    scrollportRef() {},
    addResource() {},
    setResources() {},
  })
  assert.equal(tree.props.style['--lang1c-digits'], '5')
})

await check('the document copy action is a header button with a state label', async () => {
  assert.ok(moduleAction !== undefined, 'no copy action registered')
  assert.equal(byId(record.actions, module.VIEWER_ID).options.key, moduleViewer.id)
  const mounted = mount(moduleAction, { content: { kind: 'text', text: 'Процедура А()' }, t: key => key })
  const tree = mounted.tree
  assert.equal(tree.type, 'button')
  assert.equal(tree.props.className, 'lang1c-tool')
  assert.equal(tree.props['aria-label'], 'copyFile')
  assert.equal(tree.props['data-lang1c'], 'copy-file')
  const live = findAll(tree, entry => entry.props['aria-live'] !== undefined)
  assert.equal(live.length, 1, 'no live region for the copy confirmation')

  tree.props.onClick()
  await Promise.resolve()
  const copied = mounted.redraw()
  assert.equal(copied.props['aria-label'], 'copied')
  assert.equal(textOf(findAll(copied, entry => entry.props['aria-live'] !== undefined)[0]), 'copied')
})

await check('the document copy action declines byte content', () => {
  const tree = moduleAction({ content: { kind: 'bytes', data: new Uint8Array([1]) }, t: key => key })
  assert.equal(tree, null)
})

await check('the document body declines byte content instead of rendering it', () => {
  const tree = moduleBody({
    resourceAddress: 'file:///w/logo.png',
    content: { kind: 'bytes', data: new Uint8Array([1, 2, 3]) },
    wrap: false,
    scrollportRef() {},
    addResource() {},
    setResources() {},
  })
  assert.equal(tree, null)
})

await check('a 1C fence reproduces the host card: language as written and two icon actions', () => {
  const tree = record.fence.component({
    lang: 'bsl',
    code: 'Если Истина Тогда\n\tСообщить("да");\nКонецЕсли',
    streaming: false,
    t: key => key,
  })
  assert.equal(tree.props['data-lang1c'], 'fence')
  assert.equal(tree.props['data-code-wrap'], 'true')
  const language = findAll(tree, entry => entry.props.className === 'lang1c-fence-language')[0]
  assert.equal(textOf(language), 'bsl', 'the language must keep the case the author wrote')
  const actions = findAll(tree, entry => entry.props.className === 'lang1c-fence-action')
  assert.equal(actions.length, 2, 'the toolbar carries the wrap toggle and the copy action')
  assert.equal(actions[0].props['aria-label'], 'unwrap')
  assert.equal(actions[0].props['aria-pressed'], true)
  assert.equal(actions[1].props['aria-label'], 'copy')
  const pre = findAll(tree, entry => entry.type === 'pre')[0]
  assert.equal(pre.props.tabIndex, 0)
  assert.equal(pre.props.className, 'lang1c-fence-pre')
  const keywords = findAll(tree, entry => entry.props.className === 'lang1c-t-keyword')
  assert.deepEqual(keywords.map(keyword => textOf(keyword)), ['Если', 'Тогда', 'КонецЕсли'])
})

await check('the copy and check icons keep their stroke width at 14px, like the host', () => {
  const tree = record.fence.component({ lang: 'bsl', code: 'А = 1;', streaming: false, t: key => key })
  const actions = findAll(tree, entry => entry.props.className === 'lang1c-fence-action')
  const iconOf = action => {
    const icon = action.children.find(child => child !== null && typeof child === 'object' && typeof child.type === 'function')
    assert.ok(icon !== undefined, 'the action carries no icon element')
    return icon.type(icon.props)
  }
  const copySvg = iconOf(actions[1])
  assert.equal(
    findAll(copySvg, entry => entry.props['vector-effect'] === 'non-scaling-stroke').length,
    1,
    'the copy glyph must keep a one-pixel stroke in the 0.3 host',
  )
  const wrapSvg = iconOf(actions[0])
  assert.equal(
    findAll(wrapSvg, entry => entry.props['vector-effect'] !== undefined).length,
    0,
    'fill glyphs have no stroke to scale',
  )

  clipboardMode = 'ok'
  const mounted = mount(record.fence.component, { lang: 'bsl', code: 'А = 1;', streaming: false, t: key => key })
  const copy = findAll(mounted.tree, entry => entry.props.className === 'lang1c-fence-action')[1]
  copy.props.onClick()
  return Promise.resolve().then(() => {
    const after = findAll(mounted.redraw(), entry => entry.props.className === 'lang1c-fence-action')[1]
    assert.equal(
      findAll(iconOf(after), entry => entry.props['vector-effect'] === 'non-scaling-stroke').length,
      1,
      'the check glyph must keep a one-pixel stroke in the 0.3 host',
    )
  })
})

await check('the wrap toggle pins the source columns and comes back', async () => {
  const mounted = mount(record.fence.component, { lang: 'bsl', code: 'А = 1;', streaming: false, t: key => key })
  const toggle = findAll(mounted.tree, entry => entry.props.className === 'lang1c-fence-action')[0]
  toggle.props.onClick()
  const unwrapped = mounted.redraw()
  assert.equal(unwrapped.props['data-code-wrap'], 'false')
  const back = findAll(unwrapped, entry => entry.props.className === 'lang1c-fence-action')[0]
  assert.equal(back.props['aria-label'], 'wrap')
  assert.equal(back.props['aria-pressed'], false)
  back.props.onClick()
  assert.equal(mounted.redraw().props['data-code-wrap'], 'true')
})

await check('a query fence is named by its language and read as SDBL', () => {
  const tree = record.fence.component({ lang: 'sdbl', code: 'ВЫБРАТЬ 1 КАК Год', streaming: false, t: key => key })
  const language = findAll(tree, entry => entry.props.className === 'lang1c-fence-language')[0]
  assert.equal(textOf(language), 'sdbl')
  const words = findAll(tree, entry => entry.props.className === 'lang1c-t-query-keyword')
  assert.deepEqual(words.map(entry => textOf(entry)), ['ВЫБРАТЬ', 'КАК'])
})

await check('the toolbar is the same while the fence streams', () => {
  const tree = record.fence.component({ lang: 'bsl', code: 'Если Истина', streaming: true, t: key => key })
  const actions = findAll(tree, entry => entry.props.className === 'lang1c-fence-action')
  assert.equal(actions.length, 2, 'the host keeps both controls while streaming')
})

await check('the chat copy action reports success and failure', async () => {
  clipboardMode = 'ok'
  const mounted = mount(record.fence.component, { lang: 'bsl', code: 'А = 1;', streaming: false, t: key => key })
  const button = findAll(mounted.tree, entry => entry.props.className === 'lang1c-fence-action')[1]
  assert.equal(button.props['aria-label'], 'copy')
  button.props.onClick()
  await Promise.resolve()
  const copied = findAll(mounted.redraw(), entry => entry.props.className === 'lang1c-fence-action')[1]
  assert.equal(copied.props['aria-label'], 'copied')

  clipboardMode = 'deny'
  const failing = mount(record.fence.component, { lang: 'bsl', code: 'А = 1;', streaming: false, t: key => key })
  const failButton = findAll(failing.tree, entry => entry.props.className === 'lang1c-fence-action')[1]
  failButton.props.onClick()
  await Promise.resolve()
  // The host says nothing on a refused clipboard: the label stays idle.
  const failed = findAll(failing.redraw(), entry => entry.props.className === 'lang1c-fence-action')[1]
  assert.equal(failed.props['aria-label'], 'copy')
  clipboardMode = 'ok'
})

await check('a foreign fence is passed through untouched', () => {
  const children = { type: 'pre', props: {}, children: [] }
  const tree = record.fence.component({ lang: 'python', code: 'print(1)', streaming: false, t: key => key, children })
  assert.equal(tree, children)
})
