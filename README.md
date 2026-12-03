# dsh-language-1c-bsl

Подсветка синтаксиса 1С:Предприятия в DeepSeek Harness: файлы с кодом в панели
документов справа и блоки кода в чате. Запросы тоже подсвечиваются — и отдельным
файлом, и строкой внутри кода.

Цвета берутся из темы, поэтому подсветка совпадает с остальным кодом в интерфейсе
и переключается вместе со светлой и тёмной темой.

Какие файлы и метки блоков поддерживаются и что именно подсвечивается —
[в деталях плагина](docs/DETAIL.md), там же палитра токенов.

## Установка

Нужен DSH `>= 0.2.2-rc.5 < 0.3.0`; текущий релиз проверен на **DSH 0.2.2-rc.5**.

### Из npm (рекомендуется)

```powershell
dsh plugin --profile desktop add dsh-language-1c-bsl@0.1.2
```

Без версии поставится последняя опубликованная:
[dsh-language-1c-bsl](https://www.npmjs.com/package/dsh-language-1c-bsl). Замените
`desktop` на имя своего профиля (`web`, `desktop`, …). После установки
перезапустите DSH и обновите страницу.

### Из GitHub

```powershell
dsh plugin --profile desktop add "github:aleksandr-ermakov/dsh-language-1c-bsl#v0.1.2"
```

Обновление — та же команда с новым тегом.

### Из архива релиза

Скачайте `dsh-language-1c-bsl-0.1.2.tgz` со
[страницы релиза](https://github.com/aleksandr-ermakov/dsh-language-1c-bsl/releases/tag/v0.1.2)
и установите его как локальный файл:

```powershell
dsh plugin --profile desktop add "file:C:\Users\<вы>\Downloads\dsh-language-1c-bsl-0.1.2.tgz"
```
