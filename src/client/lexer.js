/**
 * A BSL / SDBL tokenizer for read-only source (document preview and chat fences).
 *
 * It is a scanner, not a parser: it walks one line at a time, keeps just enough
 * state between lines (an open string literal), and reports spans that should be
 * coloured. Everything it does not report keeps the default text colour, so an
 * unrecognized identifier, an operator or a dot simply reads as plain source.
 *
 * Line-based scanning is what lets both surfaces share it: a streaming chat
 * fence and a paged document both arrive as text and are cheap to re-split.
 *
 * Covered: `//` comments, `"..."` strings with `""` escapes, multi-line string
 * literals continued with `|`, `'20240101'` date literals, plain numbers,
 * compile-time annotations (`&НаКлиенте`), preprocessor directives
 * (`#Если`, `#Область`), labels (`~Метка:`), and SDBL inside a query string.
 */
import {
  CONSTANTS, FENCE_LANGUAGES, FUNCTIONS, KEYWORDS, QUERY_CONSTANTS, QUERY_FENCE_LANGUAGES,
  QUERY_STARTERS, QUERY_WORDS, TYPES,
} from './words.js'

/** Token kinds the renderer knows how to colour. */
export const TOKEN = {
  keyword: 'keyword',
  constant: 'constant',
  type: 'type',
  function: 'function',
  directive: 'directive',
  preprocessor: 'preprocessor',
  parameter: 'parameter',
  string: 'string',
  stringExpression: 'string-expression',
  comment: 'comment',
  number: 'number',
  date: 'date',
  label: 'label',
  punctuation: 'punctuation',
  queryKeyword: 'query-keyword',
}

/** Characters that only structure the source: separators, brackets and the
 * colon that closes a label declaration. Operators are not among them. */
const PUNCTUATION_CHARS = ';,()[]{}:.'

/** Per-line scanner state carried from one source line to the next. */
function createState() {
  return { string: false, query: false }
}

/**
 * Split source text into display lines, dropping the empty tail a trailing
 * newline produces so the last numbered line is real source.
 * @param text - complete or partial source text.
 * @returns the source lines.
 */
export function splitSourceLines(text) {
  const lines = String(text).split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (line.charCodeAt(line.length - 1) === 13) lines[index] = line.slice(0, -1)
  }
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/**
 * Tokenize source text line by line.
 * @param text - complete or partial source text.
 * @param options - `query: true` reads the whole text as an SDBL query instead
 * of a module; a query file has no string wrapper and no compile directives.
 * @returns one entry per source line, each carrying its text and token spans.
 */
export function tokenizeSource(text, options) {
  const lines = splitSourceLines(text)
  const query = options !== undefined && options !== null && options.query === true
  const result = new Array(lines.length)
  if (query) {
    for (let index = 0; index < lines.length; index += 1) {
      const tokens = []
      pushQueryBody(tokens, lines[index], 0, lines[index].length)
      result[index] = { text: lines[index], tokens }
    }
    return result
  }
  const state = createState()
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    result[index] = { text: line, tokens: tokenizeLine(line, state) }
  }
  return result
}

/**
 * Tokenize one source line.
 * @param line - the line without its newline.
 * @param state - scanner state shared across the document, updated in place.
 * @returns spans to colour, in source order and never overlapping.
 */
export function tokenizeLine(line, state) {
  const tokens = []
  const length = line.length
  let position = 0

  // A preprocessor line is one instruction for the compiler, so it reads as one
  // marker: `#Если Сервер Тогда` is a single coloured span, not a directive word
  // followed by ordinary code.
  let first = 0
  while (first < length && (line[first] === ' ' || line[first] === '\t')) first += 1
  if (line[first] === '#') {
    tokens.push({ t: TOKEN.preprocessor, s: first, e: length })
    // A `#` line never opens a string, but a dangling state must not leak into it.
    state.string = false
    state.query = false
    return tokens
  }

  if (state.string) {
    const closing = findClosingQuote(line, 0)
    const end = closing === -1 ? length : closing + 1
    if (state.query) pushQuerySpan(tokens, line, 0, end, closing !== -1)
    else tokens.push({ t: TOKEN.string, s: 0, e: end })
    if (closing === -1) return tokens
    state.string = false
    state.query = false
    position = end
  }

  while (position < length) {
    const char = line[position]

    if (char === ' ' || char === '\t') {
      position += 1
      continue
    }
    if (char === '/' && line[position + 1] === '/') {
      tokens.push({ t: TOKEN.comment, s: position, e: length })
      break
    }
    if (char === '"') {
      const closing = findClosingQuote(line, position + 1)
      const end = closing === -1 ? length : closing + 1
      const content = line.slice(position + 1, closing === -1 ? length : closing)
      if (isQueryStart(content)) {
        pushQuerySpan(tokens, line, position, end, closing !== -1)
        state.query = true
      } else {
        tokens.push({ t: TOKEN.string, s: position, e: end })
      }
      if (closing === -1) {
        state.string = true
        break
      }
      position = end
      continue
    }
    if (char === "'") {
      const closing = line.indexOf("'", position + 1)
      const end = closing === -1 ? length : closing + 1
      tokens.push({ t: TOKEN.date, s: position, e: end })
      position = end
      continue
    }
    if (char === '&' && onlySpaceBefore(line, position)) {
      let end = position + 1
      while (end < length && isWordPart(line[end])) end += 1
      tokens.push({ t: TOKEN.directive, s: position, e: end })
      position = end
      continue
    }
    if (char === '~' && onlySpaceBefore(line, position)) {
      let end = position + 1
      while (end < length && isWordPart(line[end])) end += 1
      if (end > position + 1) {
        // The name is "other" text; the colon that closes the declaration is
        // punctuation and is painted as such.
        tokens.push({ t: TOKEN.label, s: position, e: end })
        if (line[end] === ':') {
          tokens.push({ t: TOKEN.punctuation, s: end, e: end + 1 })
          end += 1
        }
        position = end
        continue
      }
    }
    if (isDigit(char)) {
      position = pushNumber(tokens, line, position, length)
      continue
    }
    if (isWordStart(char)) {
      let end = position + 1
      while (end < length && isWordPart(line[end])) end += 1
      pushWord(tokens, line, position, end)
      position = end
      continue
    }
    if (isPunctuation(char)) {
      tokens.push({ t: TOKEN.punctuation, s: position, e: position + 1 })
      position += 1
      continue
    }
    // Everything else - operators above all - stays plain text and keeps the
    // theme's ordinary foreground: the palette has no entry for operators, and
    // inventing one would be a new concept.
    position += 1
  }

  return tokens
}

/**
 * Whether a Markdown fence language should be rendered as 1C code.
 * @param language - the fence's language word, as the Markdown delegate reports it.
 * @returns true for `bsl`, `1c`, `os`, `sdbl` and their spellings.
 */
export function isOneCLanguage(language) {
  return FENCE_LANGUAGES.has(String(language ?? '').trim().toLowerCase())
}

/**
 * Whether a fence language holds a query rather than a module.
 * @param language - the fence's language word.
 * @returns true for `sdbl` and `1c-query`.
 */
export function isQueryLanguage(language) {
  return QUERY_FENCE_LANGUAGES.has(String(language ?? '').trim().toLowerCase())
}

/**
 * Classify one identifier and record its span when it carries a colour.
 * @param tokens - output spans.
 * @param line - the source line.
 * @param start - identifier start offset.
 * @param end - identifier end offset.
 */
function pushWord(tokens, line, start, end) {
  const word = line.slice(start, end).toLowerCase()
  const kind = classifyWord(line, start, end, word)
  if (kind !== null) tokens.push({ t: kind, s: start, e: end })
}

/**
 * Pick the colour of a word.
 * @param line - the source line.
 * @param start - identifier start offset.
 * @param end - offset just past the word.
 * @param word - lowercase word.
 * @returns the token kind, or null for a plain identifier.
 */
function classifyWord(line, start, end, word) {
  // After a dot the word is a property or method name, not a language word:
  // `Запрос.Выполнить()` is a call, while `Объект.Выполнить` stays plain.
  const called = nextIsParen(line, end, line.length)
  if (!afterDot(line, start)) {
    if (KEYWORDS.has(word)) return TOKEN.keyword
    if (CONSTANTS.has(word)) return TOKEN.constant
    // A conversion is a method call: `Строка(5)`, `Число(А)`, `Дата(Х)` take the
    // call colour, while the same word without a parenthesis is a type name.
    if (called) return TOKEN.function
    if (TYPES.has(word)) return TOKEN.type
    if (FUNCTIONS.has(word)) return TOKEN.function
    return null
  }
  return called ? TOKEN.function : null
}

/**
 * Record a numeric literal: an integer part and an optional fractional part.
 * 1C has no exponent form, so `1e5` is not read as one number.
 * @param tokens - output spans.
 * @param line - the source line.
 * @param start - offset of the first digit.
 * @param length - line length.
 * @returns offset just past the literal.
 */
function pushNumber(tokens, line, start, length) {
  let end = start
  while (end < length && isDigit(line[end])) end += 1
  if (line[end] === '.' && isDigit(line[end + 1])) {
    end += 1
    while (end < length && isDigit(line[end])) end += 1
  }
  tokens.push({ t: TOKEN.number, s: start, e: end })
  return end
}

/**
 * Record one string literal that holds an SDBL query.
 *
 * The quotes and the `|` continuation marker keep the string colour, the query
 * words inside get the keyword colour, and a query-level `//` comment is
 * reported as a comment.
 * @param tokens - output spans.
 * @param line - the source line.
 * @param start - offset where the literal (or its continuation) starts.
 * @param end - offset just past the closing quote, or the line end.
 * @param closed - whether `end` is the closing quote.
 */
function pushQuerySpan(tokens, line, start, end, closed) {
  let position = start

  // A continuation line leads with `|` after its indentation, and the literal is
  // opened and closed by a quote: those three are punctuation, not text of the
  // query, so they read like the punctuation of the enclosing code.
  while (position < end && (line[position] === ' ' || line[position] === '\t')) position += 1
  while (position < end && line[position] === '|') {
    tokens.push({ t: TOKEN.punctuation, s: position, e: position + 1 })
    position += 1
  }
  if (line[position] === '"') {
    tokens.push({ t: TOKEN.punctuation, s: position, e: position + 1 })
    position += 1
  }

  const bodyEnd = closed && end > position && line[end - 1] === '"' ? end - 1 : end
  pushQueryBody(tokens, line, position, bodyEnd)

  if (bodyEnd < end) tokens.push({ t: TOKEN.punctuation, s: bodyEnd, e: end })
}

/**
 * Record the SDBL words of a query string body.
 * @param tokens - output spans.
 * @param line - the source line.
 * @param from - body start offset.
 * @param to - body end offset.
 */
function pushQueryBody(tokens, line, from, to) {
  let position = from
  while (position < to) {
    const char = line[position]
    if (char === '/' && line[position + 1] === '/') {
      tokens.push({ t: TOKEN.comment, s: position, e: to })
      return
    }
    if (char === '"') {
      const closing = line.indexOf('"', position + 1)
      const end = closing === -1 || closing >= to ? to : closing + 1
      tokens.push({ t: TOKEN.stringExpression, s: position, e: end })
      position = end
      continue
    }
    // A query parameter: `&ДатаОтчёта`.
    if (char === '&') {
      let end = position + 1
      while (end < to && isWordPart(line[end])) end += 1
      if (end > position + 1) {
        tokens.push({ t: TOKEN.parameter, s: position, e: end })
        position = end
        continue
      }
    }
    if (isWordStart(char)) {
      let end = position + 1
      while (end < to && isWordPart(line[end])) end += 1
      // A call is recognised by its parenthesis, not by a word list: `СУММА(…)`
      // and `ВЫРАЗИТЬ(…)` are functions, while the same words as field aliases
      // (`КАК Количество`) stay plain text.
      if (!afterDot(line, position)) {
        const word = line.slice(position, end).toLowerCase()
        if (QUERY_CONSTANTS.has(word)) tokens.push({ t: TOKEN.constant, s: position, e: end })
        else if (QUERY_WORDS.has(word)) tokens.push({ t: TOKEN.queryKeyword, s: position, e: end })
        else if (nextIsParen(line, end, to)) tokens.push({ t: TOKEN.function, s: position, e: end })
      }
      // After a dot the word names a field or a virtual table
      // (`…ТоварыНаСкладах.Остатки(&Дата, …)`), so it keeps the plain colour even
      // when a parenthesis with its parameters follows.
      position = end
      continue
    }
    if (isDigit(char)) {
      position = pushNumber(tokens, line.slice(0, to), position, to)
      continue
    }
    if (isPunctuation(char)) {
      tokens.push({ t: TOKEN.punctuation, s: position, e: position + 1 })
      position += 1
      continue
    }
    position += 1
  }
}

/**
 * Whether a string literal's opening content starts a query.
 * @param content - text right after the opening quote.
 * @returns true when the first word is an SDBL statement word.
 */
function isQueryStart(content) {
  let start = 0
  while (start < content.length && (content[start] === ' ' || content[start] === '\t' || content[start] === '|')) {
    start += 1
  }
  let end = start
  while (end < content.length && isWordPart(content[end])) end += 1
  if (end === start) return false
  return QUERY_STARTERS.has(content.slice(start, end).toLowerCase())
}

/**
 * Find the closing quote of a string literal, honoring `""` escapes.
 * @param line - the source line.
 * @param from - offset to start scanning at.
 * @returns the closing quote offset, or -1 when the literal continues.
 */
function findClosingQuote(line, from) {
  for (let index = from; index < line.length; index += 1) {
    if (line[index] !== '"') continue
    if (line[index + 1] === '"') {
      index += 1
      continue
    }
    return index
  }
  return -1
}

/**
 * Whether the word at an offset is a member of something (`Объект.Метод`).
 * @param line - the source line.
 * @param start - word start offset.
 * @returns true when the nearest non-space character before it is a dot.
 */
function afterDot(line, start) {
  let index = start - 1
  while (index >= 0 && (line[index] === ' ' || line[index] === '\t')) index -= 1
  return index >= 0 && line[index] === '.'
}

/**
 * Whether a call's opening parenthesis follows a word.
 * @param line - the source line.
 * @param end - offset just past the word.
 * @param limit - offset where the scan must stop.
 * @returns true when the next non-space character is `(`.
 */
function nextIsParen(line, end, limit) {
  let index = end
  while (index < limit && (line[index] === ' ' || line[index] === '\t')) index += 1
  return index < limit && line[index] === '('
}

/**
 * Whether everything before an offset is indentation.
 * @param line - the source line.
 * @param offset - offset to test.
 * @returns true when only spaces and tabs precede the offset.
 */
function onlySpaceBefore(line, offset) {
  for (let index = 0; index < offset; index += 1) {
    const char = line[index]
    if (char !== ' ' && char !== '\t') return false
  }
  return true
}

/** @param char - one character. @returns true for a punctuation character. */
function isPunctuation(char) {
  return char !== undefined && PUNCTUATION_CHARS.indexOf(char) !== -1
}

/** @param char - one character. @returns true for an ASCII digit. */
function isDigit(char) {
  return char >= '0' && char <= '9'
}

/** @param char - one character. @returns true when it may start a BSL identifier. */
function isWordStart(char) {
  if (char === undefined) return false
  if ((char >= 'A' && char <= 'Z') || (char >= 'a' && char <= 'z') || char === '_') return true
  return (char >= 'А' && char <= 'я') || char === 'Ё' || char === 'ё'
}

/** @param char - one character. @returns true when it may continue a BSL identifier. */
function isWordPart(char) {
  if (isWordStart(char)) return true
  return isDigit(char)
}
