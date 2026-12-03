/**
 * Word lists for the BSL / SDBL tokenizer.
 *
 * 1C:Enterprise is case-insensitive, so every list holds lowercase forms and the
 * tokenizer compares `word.replace(/[A-ZА-ЯЁ]/g, ...)`-style lowered text.
 * Russian and English spellings of the language are both accepted: a module may
 * be written in either, and platform translators rely on the English forms.
 *
 * The lists are deliberately curated rather than exhaustive. A missing name only
 * loses a colour; a wrong one colours an identifier the reader expects plain.
 */

/** Control-flow, declaration and operator words (`Если`, `Procedure`, `И`, ...). */
export const KEYWORDS = toSet([
  // Russian
  'процедура', 'функция', 'конецпроцедуры', 'конецфункции',
  'если', 'тогда', 'иначеесли', 'иначе', 'конецесли',
  'для', 'каждого', 'из', 'по', 'цикл', 'конеццикла', 'пока',
  'перем', 'перейти', 'возврат', 'попытка', 'исключение', 'вызватьисключение', 'конецпопытки',
  'новый', 'и', 'или', 'не', 'выполнить', 'знач', 'асинх', 'ждать',
  'продолжить', 'прервать',
  // English
  'procedure', 'endprocedure', 'function', 'endfunction',
  'if', 'then', 'elsif', 'elseif', 'else', 'endif',
  'for', 'each', 'to', 'do', 'enddo', 'while',
  'var', 'goto', 'return', 'try', 'except', 'endtry', 'raise',
  'new', 'and', 'or', 'not', 'execute', 'val', 'async', 'await', 'break', 'continue',
])

/** Literal values: `Истина`, `Ложь`, `Неопределено`, `Null`, `True`, ... */
export const CONSTANTS = toSet([
  'истина', 'ложь', 'неопределено', 'null', 'true', 'false', 'undefined',
])

/**
 * Type names and global collections: primitive types, metadata collections
 * (`Справочники`, `Документы`, ...), documents of the platform object model.
 * They read as data, not as calls, so they share the constant colour.
 */
export const TYPES = toSet([
  'строка', 'число', 'дата', 'булево', 'массив', 'структура', 'соответствие',
  'таблицазначений', 'деревозначений', 'списокзначений', 'таблица', 'запрос',
  'тип', 'ссылка', 'метаданные', 'этаформа', 'этотобъект', 'этассылка',
  'хранилищезначения', 'двоичныеданные', 'уникальныйидентификатор', 'картинка',
  'текстовыйдокумент', 'табличныйдокумент', 'компоновщикмакета', 'схемакомпоновкиданных',
  'поток', 'файл', 'системнаяинформация', 'пользователиинформационнойбазы',
  'сеансыинформационнойбазы', 'журналрегистрации', 'регламентныезадания',
  'фоновыезадания', 'блокировкаданных', 'менеджервременныхтаблиц',
  'построительзапроса', 'построительотчета', 'документрезультата',
  // metadata collections
  'справочник', 'документ', 'обработка', 'отчет', 'планвидовхарактеристик',
  'плансчетов', 'планобмена', 'планвидоврасчета', 'регистрсведений',
  'регистрнакопления', 'регистрбухгалтерии', 'регистррасчета', 'перечисление',
  'константа', 'журналдокументов', 'последовательность', 'критерийотбора',
  'бизнеспроцесс', 'задача', 'внешняяобработка', 'внешнийотчет',
])

/** Global platform functions and procedures. A curated subset of the stdlib. */
export const FUNCTIONS = toSet([
  // strings
  'стршаблон', 'стрнайти', 'стрзаменить', 'стрдлина', 'стрразделить', 'стрсоединить',
  'стрначинаетсяс', 'стрзаканчиваетсяна', 'стрполучитьстроку', 'стрчислострок',
  'стрчисловхождений', 'стрсравнить', 'стрсвернуть', 'стрразвернуть',
  'лев', 'прав', 'сред', 'найти', 'врег', 'нрег', 'трег', 'сокрл', 'сокрп', 'сокрлп',
  'пустаястрока', 'формат', 'числопрописью', 'представлениепериода',
  // conversions
  'число', 'строка', 'дата', 'булево', 'типзнч', 'xmlстрока', 'xmlзначение',
  'значениезаполнено', 'заполнитьзначениясвойств', 'значениевстроку', 'значениеизстроки',
  'значениевстрокувнутр', 'значениеизстрокивнутр', 'base64строка', 'base64значение',
  // dates
  'год', 'месяц', 'день', 'час', 'минута', 'секунда', 'деньнедели', 'деньгода',
  'началогода', 'конецгода', 'началоквартала', 'конецквартала', 'началомесяца',
  'конецмесяца', 'началонедели', 'конецнедели', 'началодня', 'конецдня',
  'добавитьмесяц', 'разностьдат', 'текущаядата', 'текущаяуниверсальнаядата',
  'текущаяуниверсальнаядатавмиллисекундах', 'местноевремя',
  // transactions and locks
  'начатьтранзакцию', 'зафиксироватьтранзакцию', 'отменитьтранзакцию',
  'заблокироватьданныедляредактирования', 'разблокироватьданныедляредактирования',
  'заблокироватьданные', 'установитьвремяожиданияблокировкиданных',
  'транзакцияактивна', 'установитьблокировкуданных',
  // user interaction and forms
  'подключитьобработчикожидания', 'отключитьобработчикожидания',
  'показатьвопрос', 'показатьоповещениепользователя', 'открытьформу',
  'открытьформумодально', 'открытьзначение', 'ввестистроку', 'ввестичисло',
  'ввестидату', 'ввестизначение', 'получитьформу', 'оповеститьобизменении',
  'использоватьсерверныйвызов', 'предупреждение',
  // files and external components
  'начатьпомещениефайла', 'поместитьфайл', 'начатьполучениефайла', 'получитьфайл',
  'копироватьфайл', 'переместитьфайл', 'найтифайлы', 'удалитьфайлы', 'создатькаталог',
  'каталогвременныхфайлов', 'каталогпрограммы', 'каталогдокументов',
  'подключитьвнешнююкомпоненту', 'начатьподключениевнешнейкомпоненты',
  // common object services
  'поместитьвовременноехранилище', 'получитьизвременногохранилища',
  'удалитьизвременногохранилища', 'получитьобщиймакет', 'получитьмакет',
  'предопределенноезначение', 'новый', 'вычислить',
])

/**
 * SDBL (the 1C query language) words. They appear inside string literals that
 * hold a query, which is how 1C code embeds SDBL.
 */
export const QUERY_WORDS = toSet([
  'выбрать', 'из', 'где', 'сгруппировать', 'упорядочить', 'по', 'как',
  'соединение', 'левое', 'правое', 'полное', 'внутреннее', 'внешнее',
  'объединить', 'все', 'различные', 'первые', 'для', 'изменения',
  'добавить', 'уничтожить', 'в', 'и', 'или', 'не', 'есть', 'подобно', 'убыв', 'возр',
  'выбор', 'когда', 'тогда', 'иначе', 'конец', 'поместить', 'индексировать',
  'автоупорядочивание', 'обновить', 'набор', 'параметры', 'дополнить',
  'иерархия', 'иерархии', 'свертка', 'итоги', 'группирующие', 'наборы',
  'пустая', 'временная', 'читать', 'блокировка', 'сгруппировано', 'на',
  'select', 'from', 'where', 'group', 'order', 'by', 'as', 'join', 'left',
  'right', 'full', 'inner', 'outer', 'union', 'all', 'distinct', 'top',
  'first', 'update', 'into', 'insert', 'delete', 'drop', 'and', 'or', 'not',
  'is', 'value', 'cast', 'type', 'case', 'when', 'then', 'else', 'end', 'on',
  'having', 'limit', 'exists', 'like', 'asc', 'desc',
])

/** Literal values of the query language. */
export const QUERY_CONSTANTS = toSet(['истина', 'ложь', 'null', 'true', 'false'])

/**
 * First words that mark a string literal as holding an SDBL query.
 */
export const QUERY_STARTERS = toSet([
  'выбрать', 'уничтожить', 'добавить', 'обновить', 'select', 'drop', 'add', 'update',
])

/** Language words of a Markdown fence that should be highlighted as 1C code. */
export const FENCE_LANGUAGES = toSet([
  'bsl', 'sbsl', '1c', '1с', 'os', 'oscript', 'onescript', 'sdbl', '1c-query', '1c-bsl',
])

/** Fence language words whose whole body is a query rather than a module. */
export const QUERY_FENCE_LANGUAGES = toSet(['sdbl', '1c-query'])

/**
 * Build a lookup set from a word list.
 * @param words - lowercase words.
 * @returns the same words as a Set for O(1) membership tests.
 */
function toSet(words) {
  const set = new Set()
  for (let index = 0; index < words.length; index += 1) set.add(words[index])
  return set
}
