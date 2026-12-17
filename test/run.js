/**
 * Tokenizer tests. Run with `node test/run.js` (or `npm test`).
 *
 * The tokenizer is the only part of the plugin with real logic, so it is the
 * only part tested directly; the React surfaces depend on live slots.
 *
 * The runner is a dozen lines instead of `node --test`, because the test
 * runner's child processes need piped stdio, which a confined session denies.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isOneCLanguage, isQueryLanguage, splitSourceLines, tokenizeSource } from '../src/client/lexer.js'

const STYLESHEET = readFileSync(new URL('../src/client/stylesheet.css', import.meta.url), 'utf8')

/**
 * Read the palette entry a token class is painted with.
 * @param className - token class without the leading dot.
 * @returns the CSS custom property name, or null when the rule is missing.
 */
function paletteEntryOf(className) {
  const block = new RegExp('\\.' + className + '\\s*\\{([^}]*)\\}').exec(STYLESHEET)
  if (block === null) return null
  const color = /color:\s*var\((--shiki-[a-z-]+)/.exec(block[1])
  return color === null ? null : color[1]
}

const cases = []

/**
 * Queue one test case.
 * @param name - what the case pins down.
 * @param body - the assertions.
 */
function test(name, body) {
  cases.push({ name, body })
}

let failed = 0

/**
 * Run every queued case and report, keeping the process exit code honest.
 */
function run() {
  for (const entry of cases) {
    try {
      entry.body()
      console.log('ok   ' + entry.name)
    } catch (error) {
      failed += 1
      console.log('FAIL ' + entry.name)
      console.log(String(error && error.message ? error.message : error))
    }
  }
  console.log('')
  console.log((cases.length - failed) + '/' + cases.length + ' passed')
  if (failed > 0) process.exitCode = 1
}

/**
 * Collect the text of the tokens of one kind on one line.
 * @param lines - tokenized source.
 * @param index - line index.
 * @param kind - token kind to filter.
 * @returns the matched source slices.
 */
function textsOfKind(lines, index, kind) {
  return lines[index].tokens.filter(token => token.t === kind).map(token => lines[index].text.slice(token.s, token.e))
}

test('keywords are recognized in both spellings and any case', () => {
  const lines = tokenizeSource('Если ЭтоТогда Тогда\nENDIF;')
  assert.deepEqual(textsOfKind(lines, 0, 'keyword'), ['Если', 'Тогда'])
  assert.deepEqual(textsOfKind(lines, 1, 'keyword'), ['ENDIF'])
})

test('an operator word is a keyword, a plain identifier is not', () => {
  const lines = tokenizeSource('Если А И Б Тогда\nШтука = ДругаяШтука;')
  assert.deepEqual(textsOfKind(lines, 0, 'keyword'), ['Если', 'И', 'Тогда'])
  // The identifier carries no colour; only the closing `;` is a token now.
  assert.deepEqual(lines[1].tokens.map(token => token.t).filter(kind => kind !== 'punctuation'), [])
})

test('compile-time annotations are recognized only at line start', () => {
  const lines = tokenizeSource('&НаКлиенте\n  &AtServer\nА & Б')
  assert.deepEqual(textsOfKind(lines, 0, 'directive'), ['&НаКлиенте'])
  assert.deepEqual(textsOfKind(lines, 1, 'directive'), ['&AtServer'])
  assert.deepEqual(textsOfKind(lines, 2, 'directive'), [])
})

test('a preprocessor line is one span for the whole line', () => {
  const lines = tokenizeSource('#Если Сервер Тогда\n#КонецЕсли\n  #Область Модуль\n// #Если в комментарии')
  assert.deepEqual(textsOfKind(lines, 0, 'preprocessor'), ['#Если Сервер Тогда'])
  assert.deepEqual(textsOfKind(lines, 0, 'keyword'), [])

  assert.deepEqual(textsOfKind(lines, 1, 'preprocessor'), ['#КонецЕсли'])
  // The span starts at `#`, so indentation stays plain text in front of it.
  assert.deepEqual(textsOfKind(lines, 2, 'preprocessor'), ['#Область Модуль'])
  // A `#` that is not the first non-space character is not a preprocessor line.
  assert.deepEqual(textsOfKind(lines, 3, 'preprocessor'), [])
  assert.deepEqual(textsOfKind(lines, 3, 'comment'), ['// #Если в комментарии'])
})

test('a comment runs to the end of the line and does not swallow the string after it', () => {
  const lines = tokenizeSource('// комментарий "не строка"\nСтрока = "текст"; // хвост')
  assert.deepEqual(textsOfKind(lines, 0, 'comment'), ['// комментарий "не строка"'])
  assert.deepEqual(textsOfKind(lines, 1, 'comment'), ['// хвост'])
  assert.deepEqual(textsOfKind(lines, 1, 'string'), ['"текст"'])
})

test('a doubled quote escapes and stays inside one string', () => {
  const lines = tokenizeSource('Сообщить("ООО ""Ромашка""");')
  assert.deepEqual(textsOfKind(lines, 0, 'string'), ['"ООО ""Ромашка"""'])
})

test('a slashed string stays a string, not a comment', () => {
  const lines = tokenizeSource('Адрес = "https://example.org/a";')
  assert.deepEqual(textsOfKind(lines, 0, 'string'), ['"https://example.org/a"'])
  assert.deepEqual(textsOfKind(lines, 0, 'comment'), [])
})

test('a format string stays one string and Формат is a call', () => {
  const [line] = tokenizeSource('ЦенаТекстом = Формат(Стоимость, "ЧДЦ=2; ЧН=0,00; ЧРД=,");')
  const lines = [line]
  assert.deepEqual(textsOfKind(lines, 0, 'function'), ['Формат'])
  // Semicolons and equals signs inside the format string are text, not syntax.
  assert.deepEqual(textsOfKind(lines, 0, 'string'), ['"ЧДЦ=2; ЧН=0,00; ЧРД=,"'])
  assert.deepEqual(textsOfKind(lines, 0, 'punctuation'), ['(', ',', ')', ';'])
  assert.deepEqual(textsOfKind(lines, 0, 'query-keyword'), [])
})

test('a multi-line query string highlights SDBL and closes on the last line', () => {
  const source = [
    'Запрос.Текст = "ВЫБРАТЬ',
    '|\tСсылка',
    '|ИЗ Справочник.Номенклатура";',
    'Сообщить(Истина);',
  ].join('\n')
  const lines = tokenizeSource(source)
  assert.equal(lines.length, 4)
  assert.deepEqual(textsOfKind(lines, 0, 'query-keyword'), ['ВЫБРАТЬ'])
  assert.deepEqual(textsOfKind(lines, 2, 'query-keyword'), ['ИЗ'])
  // The quotes that open and close the literal and the `|` continuation markers
  // are punctuation, not text of the query.
  assert.deepEqual(textsOfKind(lines, 1, 'punctuation'), ['|'])
  assert.deepEqual(textsOfKind(lines, 2, 'punctuation'), ['|', '.', '"', ';'])
  // The literal closed, so the next line is ordinary code again.
  assert.deepEqual(textsOfKind(lines, 3, 'constant'), ['Истина'])
  assert.deepEqual(textsOfKind(lines, 3, 'string'), [])
})

test('an inline single-line query keeps its quotes as punctuation', () => {
  const [line] = tokenizeSource('Текст = "ВЫБРАТЬ Ссылка ИЗ Справочник.Номенклатура";')
  const lines = [line]
  assert.deepEqual(textsOfKind(lines, 0, 'query-keyword'), ['ВЫБРАТЬ', 'ИЗ'])
  assert.deepEqual(textsOfKind(lines, 0, 'punctuation'), ['"', '.', '"', ';'])
  assert.deepEqual(textsOfKind(lines, 0, 'string'), [])
})

test('a non-query string is one token even when it spans lines', () => {
  const lines = tokenizeSource('Текст = "первая\n|вторая";')
  assert.deepEqual(textsOfKind(lines, 0, 'string'), ['"первая'])
  assert.deepEqual(textsOfKind(lines, 1, 'string'), ['|вторая"'])
  assert.deepEqual(textsOfKind(lines, 0, 'query-keyword'), [])
})

test('date, number and label literals are recognized', () => {
  const lines = tokenizeSource("Дата = '20240101';\nСумма = 3.1415;\n~Метка:\nПерейти ~Метка;")
  assert.deepEqual(textsOfKind(lines, 0, 'date'), ["'20240101'"])
  assert.deepEqual(textsOfKind(lines, 1, 'number'), ['3.1415'])
  assert.deepEqual(textsOfKind(lines, 2, 'label'), ['~Метка'])
  assert.deepEqual(textsOfKind(lines, 2, 'punctuation'), [':'])
  assert.deepEqual(textsOfKind(lines, 3, 'label'), [])
})

test('1C has no exponent form, so `1e5` is not read as one number', () => {
  const lines = tokenizeSource('Х = 1e5;')
  assert.deepEqual(textsOfKind(lines, 0, 'number'), ['1'])
})

test('ordinary text keeps the theme foreground; only a label takes the link entry', () => {
  assert.equal(paletteEntryOf('lang1c-pre'), '--shiki-foreground')
  assert.equal(paletteEntryOf('lang1c-fence-pre'), '--shiki-foreground')
  assert.equal(paletteEntryOf('lang1c-t-label'), '--shiki-token-link')
})

test('punctuation is punctuation, and operators stay "other" text', () => {
  // The user-visible rule: `; , ( ) . :` are punctuation, while `+ - * / % = < >`
  // are not - they read in the base "other" colour.
  assert.equal(paletteEntryOf('lang1c-t-punctuation'), '--shiki-token-punctuation')
  const lines = tokenizeSource('Сумма = (А + Б) * 2 / 3 - 1; Если А <> Б Тогда')
  assert.deepEqual(textsOfKind(lines, 0, 'punctuation'), ['(', ')', ';'])
  const coloured = lines[0].tokens.map(token => lines[0].text.slice(token.s, token.e))
  for (const operator of ['=', '+', '*', '/', '-', '<>']) {
    assert.equal(coloured.includes(operator), false, 'operator became a token: ' + operator)
  }
  assert.deepEqual(textsOfKind(lines, 0, 'keyword'), ['Если', 'Тогда'])
})

test('a called name is a function, an uncalled one stays plain', () => {
  const lines = tokenizeSource('Результат = МояФункция(1);\nХ = Значение;')
  assert.deepEqual(textsOfKind(lines, 0, 'function'), ['МояФункция'])
  assert.deepEqual(lines[1].tokens.map(token => token.t).filter(kind => kind !== 'punctuation'), [])
})

test('platform names are typed rather than plain', () => {
  const lines = tokenizeSource('Значения = Новый Массив;\nДлина = СтрДлина("аб");')
  assert.deepEqual(textsOfKind(lines, 0, 'type'), ['Массив'])
  assert.deepEqual(textsOfKind(lines, 0, 'keyword'), ['Новый'])
  assert.deepEqual(textsOfKind(lines, 1, 'function'), ['СтрДлина'])
})

test('tokens never overlap and never leave their line', () => {
  const source = [
    '#Область Описание',
    '&НаСервере',
    'Функция Тест(Знач Параметр) Экспорт',
    '\tЗапрос = Новый Запрос("ВЫБРАТЬ Ссылка ИЗ Справочник.Номенклатура ГДЕ Ссылка = &Ссылка");',
    '\tЗапрос.УстановитьПараметр("Ссылка", Параметр);',
    "\tВозврат Запрос.Выполнить().Выбрать(); // строка '20240101' и текст",
    'КонецФункции',
    '#КонецОбласти',
  ].join('\n')
  const lines = tokenizeSource(source)
  for (const line of lines) {
    let previousEnd = 0
    for (const token of line.tokens) {
      assert.ok(token.s >= previousEnd, `overlapping token in "${line.text}"`)
      assert.ok(token.e > token.s, `empty token in "${line.text}"`)
      assert.ok(token.e <= line.text.length, `token past the line end in "${line.text}"`)
      previousEnd = token.e
    }
  }
})

test('source splitting drops only the empty tail of a trailing newline', () => {
  assert.deepEqual(splitSourceLines('a\nb'), ['a', 'b'])
  assert.deepEqual(splitSourceLines('a\nb\n'), ['a', 'b'])
  assert.deepEqual(splitSourceLines('a\n\n'), ['a', ''])
  assert.deepEqual(splitSourceLines('a\r\nb\r\n'), ['a', 'b'])
  assert.deepEqual(splitSourceLines(''), [''])
})

test('fence languages cover 1C and exclude everything else', () => {
  for (const language of ['bsl', 'BSL', 'sbsl', '1c', '1С', 'os', 'oscript', 'OneScript', 'sdbl', '1c-query']) {
    assert.equal(isOneCLanguage(language), true, language)
  }
  for (const language of ['javascript', 'sql', 'python', '', 'bslx', undefined, null]) {
    assert.equal(isOneCLanguage(language), false, String(language))
  }
})

test('a method after a dot is a call, not a keyword', () => {
  // The user-visible rule: `Выполнить` is a language word on its own, but
  // `Запрос.Выполнить()` is a method and must match `Выгрузить()` beside it.
  const lines = tokenizeSource('\tРезультат = Запрос.Выполнить().Выгрузить();')
  assert.deepEqual(textsOfKind(lines, 0, 'function'), ['Выполнить', 'Выгрузить'])
  assert.deepEqual(textsOfKind(lines, 0, 'keyword'), [])

  const globalCall = tokenizeSource('\tВыполнить("Сообщить(1)");')
  assert.deepEqual(textsOfKind(globalCall, 0, 'keyword'), ['Выполнить'])
})

test('a property named like a keyword stays plain', () => {
  const lines = tokenizeSource('\tДействие = Объект.Выполнить;')
  // Only the dot and the `;` are tokens: the property keeps the base colour.
  const kinds = lines[0].tokens.map(token => token.t).filter(kind => kind !== 'punctuation')
  assert.deepEqual(kinds, [])
})

test('numbers, dates and strings take three different palette entries', () => {
  const number = paletteEntryOf('lang1c-t-number')
  const date = paletteEntryOf('lang1c-t-date')
  const string = paletteEntryOf('lang1c-t-string')
  assert.ok(number !== null, 'no rule for numbers')
  assert.ok(date !== null, 'no rule for dates')
  assert.ok(string !== null, 'no rule for strings')
  assert.equal(
    new Set([number, date, string]).size,
    3,
    'shared palette entry: number=' + number + ' date=' + date + ' string=' + string,
  )
})

test('a date takes the string-expression entry', () => {
  assert.equal(paletteEntryOf('lang1c-t-date'), '--shiki-token-string-expression')
})

test('query mode reads a whole line as SDBL', () => {
  const lines = tokenizeSource(
    'ВЫБРАТЬ Номенклатура.Ссылка ИЗ Справочник.Номенклатура ГДЕ Ссылка = &Дата',
    { query: true },
  )
  assert.deepEqual(textsOfKind(lines, 0, 'query-keyword'), ['ВЫБРАТЬ', 'ИЗ', 'ГДЕ'])
  assert.deepEqual(textsOfKind(lines, 0, 'parameter'), ['&Дата'])
  assert.deepEqual(textsOfKind(lines, 0, 'keyword'), [])
})

test('a query parameter is a parameter, while an annotation stays a directive', () => {
  const queryLines = tokenizeSource('&ДатаОтчёта И &Склад', { query: true })
  assert.deepEqual(textsOfKind(queryLines, 0, 'parameter'), ['&ДатаОтчёта', '&Склад'])
  assert.deepEqual(textsOfKind(queryLines, 0, 'directive'), [])

  const moduleLines = tokenizeSource('&НаКлиенте')
  assert.deepEqual(textsOfKind(moduleLines, 0, 'directive'), ['&НаКлиенте'])
  assert.deepEqual(textsOfKind(moduleLines, 0, 'parameter'), [])
})

test('query literals and aggregate calls are recognized', () => {
  const lines = tokenizeSource(
    'ГДЕ ПометкаУдаления = ЛОЖЬ И ЕСТЬNULL(Цена, 0) = 0\nИТОГИ СУММА(Стоимость) ПО Склад',
    { query: true },
  )
  assert.deepEqual(textsOfKind(lines, 0, 'constant'), ['ЛОЖЬ'])
  assert.deepEqual(textsOfKind(lines, 0, 'function'), ['ЕСТЬNULL'])
  assert.deepEqual(textsOfKind(lines, 1, 'function'), ['СУММА'])
  assert.deepEqual(textsOfKind(lines, 1, 'query-keyword'), ['ИТОГИ', 'ПО'])
})

test('a query keeps its strings and its comments', () => {
  const lines = tokenizeSource('ГДЕ Наименование ПОДОБНО "Ромашка%" // образец', { query: true })
  assert.deepEqual(textsOfKind(lines, 0, 'string-expression'), ['"Ромашка%"'])
  assert.deepEqual(textsOfKind(lines, 0, 'comment'), ['// образец'])
  assert.deepEqual(textsOfKind(lines, 0, 'query-keyword'), ['ГДЕ', 'ПОДОБНО'])
})

test('a query call is recognised by its parenthesis, not by its word', () => {
  // `ВЫРАЗИТЬ(…)` is a cast function, not a statement word; and `Количество` in
  // `КАК Количество` is an alias with no parenthesis, so it must stay plain.
  const lines = tokenizeSource('ВЫРАЗИТЬ(Остатки.Количество КАК ЧИСЛО(15, 3)) КАК Количество,', { query: true })
  assert.deepEqual(textsOfKind(lines, 0, 'function'), ['ВЫРАЗИТЬ', 'ЧИСЛО'])
  assert.deepEqual(textsOfKind(lines, 0, 'query-keyword'), ['КАК', 'КАК'])
})

test('a virtual table after a dot stays plain in a query', () => {
  // `…ТоварыНаСкладах.Остатки(&Дата, Склад = &Склад)` is a table with parameters,
  // not a function call, so it keeps the ordinary colour.
  const lines = tokenizeSource(
    'ИЗ РегистрНакопления.ТоварыНаСкладах.Остатки(&Дата, Склад = &Склад) КАК Остатки',
    { query: true },
  )
  assert.deepEqual(textsOfKind(lines, 0, 'function'), [])
  assert.deepEqual(textsOfKind(lines, 0, 'parameter'), ['&Дата', '&Склад'])
  assert.deepEqual(textsOfKind(lines, 0, 'query-keyword'), ['ИЗ', 'КАК'])
})

test('an aggregate is a call only when a parenthesis follows it', () => {
  const call = tokenizeSource('ИТОГИ СУММА(Стоимость) ПО Склад', { query: true })
  assert.deepEqual(textsOfKind(call, 0, 'function'), ['СУММА'])
  const alias = tokenizeSource('ВЫБРАТЬ 1 КАК Сумма', { query: true })
  assert.deepEqual(textsOfKind(alias, 0, 'function'), [])
  assert.deepEqual(textsOfKind(alias, 0, 'query-keyword'), ['ВЫБРАТЬ', 'КАК'])
})

test('a type name is painted as ordinary text, but its conversion is a call', () => {
  // Types double as variable names (`Строка = …`), so they must not add markup,
  // while `Строка(5)`, `Число(А)`, `Дата(Х)` are method calls.
  assert.equal(paletteEntryOf('lang1c-t-type'), '--shiki-foreground')
  assert.equal(paletteEntryOf('lang1c-t-constant'), '--shiki-token-constant')

  const calls = tokenizeSource('Текст = Строка(5); ЧислоПоле = Число(А); ДатаПоле = Дата(Х);')
  assert.deepEqual(textsOfKind(calls, 0, 'function'), ['Строка', 'Число', 'Дата'])

  const names = tokenizeSource('Строка = "текст";\nДата = \'20240101\';')
  assert.deepEqual(textsOfKind(names, 0, 'type'), ['Строка'])
  assert.deepEqual(textsOfKind(names, 1, 'type'), ['Дата'])
})

test('a query parameter takes the link entry', () => {
  assert.equal(paletteEntryOf('lang1c-t-parameter'), '--shiki-token-link')
  // A compile-time annotation keeps the marker colour.
  assert.equal(paletteEntryOf('lang1c-t-directive'), '--shiki-token-parameter')
})

test('query fence languages are separated from module ones', () => {
  for (const language of ['sdbl', 'SDBL', '1c-query']) {
    assert.equal(isQueryLanguage(language), true, language)
    assert.equal(isOneCLanguage(language), true, language)
  }
  for (const language of ['bsl', '1c', 'os', 'javascript', '', undefined]) {
    assert.equal(isQueryLanguage(language), false, String(language))
  }
})

/**
 * Compare two semantic versions, prerelease identifiers included.
 * @param left - semantic version text.
 * @param right - semantic version text.
 * @returns negative, zero or positive, following semver precedence.
 */
function compareSemver(left, right) {
  const parse = text => {
    const [core, pre] = text.split('-')
    return { core: core.split('.').map(Number), pre: pre === undefined ? [] : pre.split('.') }
  }
  const a = parse(left)
  const b = parse(right)
  for (let index = 0; index < 3; index += 1) {
    if (a.core[index] !== b.core[index]) return a.core[index] < b.core[index] ? -1 : 1
  }
  if (a.pre.length === 0 && b.pre.length === 0) return 0
  if (a.pre.length === 0) return 1
  if (b.pre.length === 0) return -1
  for (let index = 0; index < Math.max(a.pre.length, b.pre.length); index += 1) {
    if (a.pre[index] === undefined) return -1
    if (b.pre[index] === undefined) return 1
    const an = /^\d+$/.test(a.pre[index]) ? Number(a.pre[index]) : a.pre[index]
    const bn = /^\d+$/.test(b.pre[index]) ? Number(b.pre[index]) : b.pre[index]
    if (an === bn) continue
    if (typeof an === 'number' && typeof bn === 'number') return an < bn ? -1 : 1
    if (typeof an === 'number') return -1
    if (typeof bn === 'number') return 1
    return an < bn ? -1 : 1
  }
  return 0
}

/**
 * Evaluate a space-separated comparator range, the way DSH matches engines.dsh.
 * @param version - semantic version text.
 * @param range - comparator range, such as `>=0.2.2-rc.5 <0.4.0`.
 * @returns whether the version satisfies every comparator.
 */
function satisfies(version, range) {
  return range.split(/\s+/).filter(Boolean).every(part => {
    const match = /^(>=|<=|>|<|=)?(.+)$/.exec(part)
    assert.ok(match !== null, 'unsupported range token: ' + part)
    const order = compareSemver(version, match[2])
    switch (match[1]) {
      case '>=': return order >= 0
      case '>': return order > 0
      case '<=': return order <= 0
      case '<': return order < 0
      default: return order === 0
    }
  })
}

test('the manifest admits the current DSH and keeps the previous release', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const range = manifest.engines.dsh
  assert.equal(typeof range, 'string')
  assert.equal(satisfies('0.2.2-rc.5', range), true, 'the previous release stays supported: ' + range)
  assert.equal(satisfies('0.3.0-rc.2', range), true, 'the current release is supported: ' + range)
  assert.equal(satisfies('0.3.0-rc.3', range), true, 'the current release is supported: ' + range)
  assert.equal(satisfies('0.4.0', range), false, 'the next minor is not promised: ' + range)
  assert.equal(satisfies('0.2.2-alpha.2', range), false, 'an older prerelease is not supported: ' + range)
})

run()

