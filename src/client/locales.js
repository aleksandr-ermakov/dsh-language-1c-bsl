/**
 * Copy for the two surfaces.
 *
 * Keys are flat and dotted by hand: the locale service accepts a flat dictionary
 * for a namespace outside the typed merge table, and dotted keys keep the
 * namespace readable in one glance.
 */

/** Locale namespace this plugin registers. */
export const NS = 'dshLanguage1cBsl'

/** English dictionary, also the fallback for every other language. */
export const EN = {
  'viewer.title': '1C: BSL',
  'viewer.queryTitle': '1C: query',
  'fenceTitle': '1C',
  'copy': 'Copy',
  'copied': 'Copied',
  'copyFailed': 'Copy failed',
  'copyFile': 'Copy file',
  'wrap': 'Wrap lines',
  'unwrap': 'Do not wrap lines',
}

/** Russian dictionary. */
export const RU = {
  'viewer.title': '1С: BSL',
  'viewer.queryTitle': '1С: запрос',
  'fenceTitle': '1С',
  'copy': 'Копировать',
  'copied': 'Скопировано',
  'copyFailed': 'Не удалось скопировать',
  'copyFile': 'Копировать файл',
  'wrap': 'Переносить строки',
  'unwrap': 'Не переносить строки',
}
