# Шрифты «СЕКТОР 17: Эхо Гелиоса»

Все шрифты подключены локально (woff2, подмножества `cyrillic` + `latin`), без внешних CDN.
Файлы загружены из Google Fonts и распространяются по лицензии **SIL Open Font License 1.1**.
Тексты лицензий лежат рядом: `OFL-RussoOne.txt`, `OFL-Manrope.txt`, `OFL-IBMPlexMono.txt`.

| Шрифт | Назначение | Файлы | Авторы / источник |
|---|---|---|---|
| **Russo One** | логотип, заголовки, крупные цифры | `russo-one-cyrillic.woff2`, `russo-one-latin.woff2` | Jovanny Lemonad, Google Fonts |
| **Manrope** (variable 400–800) | основной текст интерфейса | `manrope-cyrillic.woff2`, `manrope-latin.woff2` | The Manrope Project Authors, Google Fonts |
| **IBM Plex Mono** (400/500/600) | HUD, цифры, технические подписи | `ibm-plex-mono-{400,500,600}-{cyrillic,latin}.woff2` | IBM Corp., Google Fonts |

Подключение — `@font-face` в `css/game.css`. Фолбэки: `Impact / Arial Narrow / system-ui` для Russo One,
`system-ui / Segoe UI / Arial` для Manrope, `Consolas / ui-monospace / monospace` для IBM Plex Mono.
