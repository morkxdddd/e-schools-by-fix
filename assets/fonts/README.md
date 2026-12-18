# Шрифты сайта

Шрифты лежат рядом с сайтом, внешние сервисы не используются.

| Файл | Шрифт | Начертание | Подмножество |
| --- | --- | --- | --- |
| `golos-text-cyrillic.woff2` | Golos Text | 400–700 (вариативный) | кириллица |
| `golos-text-latin.woff2` | Golos Text | 400–700 (вариативный) | латиница |
| `literata-600-cyrillic.woff2` | Literata | 600 | кириллица |
| `literata-600-latin.woff2` | Literata | 600 | латиница |

Оба шрифта распространяются по лицензии SIL Open Font License 1.1 — тексты лицензий лежат в
`OFL-GolosText.txt` и `OFL-Literata.txt`.

Файлы получены со статических адресов Google Fonts (CSS2 API, subsets cyrillic + latin) и
подключены через `@font-face` в `assets/css/site.css` с `font-display: swap`.
