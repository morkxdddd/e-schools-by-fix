# Сайт ЭЖ+ (site/)

Статический сайт-лендинг и справочные страницы «Электронного журнала+». Сборщика и фреймворка нет:
чистый HTML, один CSS-файл и один JS-файл. Каталог `site/` копируется в `_site` скриптом сборки,
который подставляет токены (см. ниже) во все текстовые файлы.

## Структура

```
index.html                 главная (hero, #what, #install, #first-mark, #features, #deputy, #security, #faq, CTA)
ustanovka/chrome/          подробная установка в Chrome / Chromium
ustanovka/android/         подробная установка на Android
kak-polzovatsya/           инструкция учителя
dlya-zavucha/              роли и админ-панель
voprosy/                   вопросы и решение проблем
bezopasnost/               безопасность, данные и ограничения
404.html                   страница не найдена (ссылки и ассеты через токен BASE)
robots.txt, sitemap.xml    используют токен SITE_URL
assets/css/site.css        токены, компоненты, тёмная тема, печать, reduced-motion
assets/js/site.js          тема, меню, ARIA-табы, автоопределение платформы, скачивание, копирование, TOC
assets/img/icon-128.png    официальная иконка расширения (icons/icon128.png из корня репозитория)
assets/fonts/              Golos Text и Literata (WOFF2, кириллица + латиница) и тексты OFL
```

## Токены

В HTML, `robots.txt` и `sitemap.xml` используются только плейсхолдеры вида `двойные фигурные скобки + ИМЯ`:
`BASE`, `SITE_URL`, `REPO_URL`, `RELEASES_URL`, `ISSUES_URL`, `LICENSE_URL`,
`CHROME_VERSION`, `CHROME_FILENAME`, `CHROME_SIZE`, `CHROME_DATE`, `CHROME_SHA256`, `CHROME_SHA_SHORT`, `CHROME_HREF`,
`ANDROID_VERSION`, `ANDROID_FILENAME`, `ANDROID_SIZE`, `ANDROID_DATE`, `ANDROID_SHA256`, `ANDROID_SHA_SHORT`, `ANDROID_HREF`,
`UPDATED_AT`, `YEAR`. Других плейсхолдеров быть не должно, иначе сборка упадёт.

Все внутренние ссылки и ассеты — через `BASE` (корень сайта со слешем на конце), например
`href="BASE#install"`, `src="BASEassets/js/site.js"` (в файлах вместо слова BASE подставлены фигурные скобки).
`<html data-base="BASE">` использует JS. Версии, размеры, даты и хеши в тексте не захардкожены — только токены.

## Поведение JS (data-атрибуты)

- `data-tabs` + `data-tab-id` на кнопках `role="tab"` — переключатели; группы с одинаковым `data-tabs-group="platform"`
  (hero и блок установки) синхронизируются. Без JS табы скрыты, все панели и шаги видны.
- `data-download="chrome|android"` на ссылках скачивания: JS не отменяет переход, переключает платформу,
  подсвечивает шаг 1 (`[data-step="1"]`), пишет статус в `[data-download-status]` и прокручивает к `#install`.
- `data-copy` + `data-copy-value` — кнопки копирования, статус в `[data-copy-status]` внутри `.copy-row`.
- `data-platform-module`, `data-platform-note`, `data-ios-notice` — автоопределение платформы в hero (без автозагрузки файлов).
- `data-theme-toggle` (тема хранится в `localStorage`, ключ `esplus-theme`), `data-menu-toggle` / `data-mobile-menu`.
- `data-toc` — оглавление на страницах-инструкциях; активный пункт получает `aria-current="location"`.

## Правки

Страницы — обычные статические файлы: шапка, подвал и `<head>` продублированы в каждом HTML (это ожидаемо).
При изменении шапки или подвала обновите их во всех восьми файлах одинаково. Токены в шапке/подвале не трогайте.
После правок проверьте:

- в `site/` нет литеральных версий, размеров, дат и хешей;
- `node --check assets/js/site.js`;
- нет внешних шрифтов, CDN, картинок и счётчиков (внешние ссылки — только на GitHub);
- в файлах нет посторонних фигурных плейсхолдеров.

## Шрифты

См. `assets/fonts/README.md`: Golos Text (400–700) и Literata (600, только H1/H2), лицензия SIL OFL 1.1.
