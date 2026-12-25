# «СЕКТОР 17: Эхо Гелиоса» — рабочий контракт сборки

> Внутренний документ команды. Финальные материалы для игрока — в `projects/sector-17/README.md` и `docs/`.
> Все файлы игры — в `projects/sector-17/`. Кодировка UTF-8 без BOM, переводы строк LF.
> Никаких внешних CDN, библиотек и сетевых запросов в рантайме. Только локальные файлы.

## 1. Игра

**Название:** «СЕКТОР 17: Эхо Гелиоса» (`СЕКТОР 17` на логотипе, подзаголовок `ЭХО ГЕЛИОСА`).
**Жанр:** изометрический open-world survival shooter с RPG-элементами. Браузер, Canvas 2D, vanilla ES-модули, Web Audio.
**Слоган:** «Зона не прощает. Она запоминает.»
**Время/место:** 2027 год, альтернативная реальность. Закрытая зона отчуждения вокруг научного комплекса «Гелиос-17». После «Инверсии» 1991 года здесь появились аномалии, артефакты и мутанты. Люди делят Зону на сферы влияния.
**Игрок:** сталкер-одиночка с позывным «Курьер». Пришёл в Зону на голос «Эха» — сигнал, который называет его по имени и звучит голосом сестры, пропавшей в «Тихом-7». Нужно пройти Зону, собрать ключи и решить судьбу «Гелиоса».
**Тон:** суровый, grounded, немного мистический; без пафоса и без пародии. Русский интерфейс, живой язык, короткие ёмкие тексты. Оригинальный IP: не использовать названия, логотипы и персонажей S.T.A.L.K.E.R., а также чужие ассеты.

**Столпы:**
1. Зона как персонаж: погода, день/ночь, Выбросы, аномалии, артефакты, экосистема.
2. Риск = награда: детектор, болты, аномальные поля, схроны, Выброс перестраивает мир.
3. Мгновенный вход: 0 загрузок и установок, понятная первая минута, глубина — по желанию.
4. Напряжение и тишина: звук, свет, туман, читаемые угрозы.
5. Живой мир: фракции, патрули, события, заказы, три концовки и пост-игра.

**Ключевые системы (обязательны):** открытый мир 320×320 тайлов (8 регионов, ~25 POI), изометрия Canvas 2D, день/ночь и погода, 5 типов аномалий + детектор + болты, 11 артефактов, 6 стволов + нож, 4 брони, 3 детектора, мутанты и люди (10+ типов, 2 босса), 6 основных и 10+ побочных заданий, 4 фракции и репутация, торговля, апгрейды у техника, крафт, схрон, Выбросы, КПК (карта с туманом, журнал, инвентарь, навыки, кодекс), сохранение, настройки, мобильное управление, три концовки, рекорды/статистика и шаринг.

**Стиль:** «ржавая сталь, мокрый асфальт, янтарный свет». Палитра: уголь `#0a0d0c`, мох/олива `#4c5a3c`, ржавчина `#a05b32`, янтарь `#f2ad55`, токсичный лайм `#b9e05a`, аномальный циан `#7fe7ff`, тревога `#e8563f`, кость `#e7e1cf`, туман `#95a092`. HUD — тёмное стекло, тонкие линии, технический моноширинный шрифт, янтарные акценты, сканлайны/шум умеренно. Без «кислотного киберпанка» и без мультяшности.

**Шрифты (локально, UI-агент):** `Russo One` (логотип/заголовки), `Manrope` (текст), `IBM Plex Mono` (HUD/цифры). Скачать woff2 (cyrillic + latin) в `assets/fonts/`, приложить лицензии OFL. Фолбэк: `Impact/Arial Narrow/system-ui` и `Consolas/monospace`.

## 2. Карта и точки интереса (фиксированные ID и координаты)

Мир 320×320 тайлов. Изометрия 2:1, тайл 64×32 px при zoom=1. `x` — восток, `y` — юг. Север — сверху (малые y). Старт — юго-запад.

**Регионы (`REGIONS`, порядок важен для карты):**

| id | name | danger | center | radius | color |
|---|---|---|---|---|---|
| green_scar | Зелёный шрам | 1 | 66,248 | 44 | #6f8e4e |
| dead_marsh | Мёртвая топь | 2 | 98,210 | 36 | #4f6a59 |
| voshod | Завод «Восход» | 3 | 100,156 | 36 | #8a684a |
| north_ridge | Северный хребет | 3 | 84,86 | 36 | #6f7a70 |
| red_forest | Рыжий бор | 3 | 184,196 | 38 | #8a5a3d |
| quiet_7 | Тихий-7 | 4 | 226,154 | 36 | #6e7182 |
| ash_rift | Пепельный разлом | 5 | 218,80 | 36 | #6e5d56 |
| helios | Гелиос-17 | 5 | 158,64 | 36 | #5f6f76 |

**POI (`POIS`, массив; все поля обязательны):**
`id, name, type, region, x, y, radius, danger, icon, desc, safe?`
Типы `type`: `base` (безопасная база с NPC/костром), `camp` (костёр: отдых/сохранение/крафт), `anomaly` (поле аномалий), `town`, `industrial`, `ruin`, `landmark`, `radio`, `final`.
Для `anomaly` дополнительно: `anomalies: ['gravity'|'electro'|'thermal'|'acid'|'psi', ...]`, `artifacts: [itemId, ...]`, `artifactTier: 1..3`.
Для `base` дополнительно: `npcs: [npcId, ...]`, `services: [...]`.

| id | name | type | region | x,y | r | danger | доп. |
|---|---|---|---|---|---|---|---|
| base_rubezh | Рубеж | base | green_scar | 48,262 | 10 | 1 | npcs: sedoy, shtil, pilyulya, provodnik; safe |
| farm | Заброшенная ферма | ruin | green_scar | 72,278 | 7 | 1 | |
| anomaly_green | Зелёный шрам | anomaly | green_scar | 74,242 | 9 | 1 | anomalies: gravity, electro; artifacts: shard, grav; artifactTier: 1 |
| dry_log | Сухой лог | landmark | dead_marsh | 84,186 | 7 | 2 | |
| anomaly_marsh | Мёртвая топь | anomaly | dead_marsh | 98,210 | 9 | 2 | anomalies: acid, gravity; artifacts: medusa, droplet; artifactTier: 1 |
| camp_marsh | Костёр «Топь» | camp | dead_marsh | 112,204 | 4 | 2 | safe |
| voshod | Завод «Восход» | industrial | voshod | 100,158 | 12 | 3 | |
| camp_road | Костёр «Развилка» | camp | red_forest | 150,224 | 4 | 2 | safe |
| anomaly_electro | Электрокотёл | anomaly | voshod | 126,142 | 8 | 3 | anomalies: electro; artifacts: spark, needle; artifactTier: 2 |
| granite | КПП «Гранит» | base | north_ridge | 78,90 | 9 | 3 | npcs: voron; safe |
| camp_north | Костёр «Северный» | camp | north_ridge | 124,84 | 4 | 3 | safe |
| radio | Радиовышка «Эхо» | radio | red_forest | 168,176 | 7 | 3 | |
| forester | Дом лесника | ruin | red_forest | 192,196 | 6 | 3 | |
| anomaly_witch | Ведьмин круг | anomaly | red_forest | 194,214 | 9 | 4 | anomalies: psi, electro; artifacts: psyshard, soul, needle; artifactTier: 2 |
| crash | Сбитый вертолёт | landmark | red_forest | 142,210 | 6 | 3 | |
| cemetery | Старое кладбище | ruin | red_forest | 202,164 | 6 | 3 | |
| quiet | Тихий-7 | town | quiet_7 | 226,150 | 12 | 4 | |
| school | Школа №7 | ruin | quiet_7 | 230,142 | 5 | 4 | |
| hospital | Госпиталь | ruin | quiet_7 | 236,158 | 5 | 4 | |
| institute | Лаборатория «Верес» | base | quiet_7 | 218,160 | 7 | 4 | npcs: veres; safe |
| house_comm | Дом связи | ruin | quiet_7 | 216,146 | 5 | 4 | |
| anomaly_ash | Стеклянная пустошь | anomaly | ash_rift | 214,92 | 10 | 5 | anomalies: thermal, gravity, psi; artifacts: fiery, heart, compass; artifactTier: 3 |
| camp_ash | Костёр «Последний» | camp | ash_rift | 198,82 | 4 | 5 | safe |
| helios | Гелиос-17 | final | helios | 158,62 | 14 | 5 | |
| camp_helios | Костёр «Порог» | camp | helios | 138,76 | 4 | 4 | safe |

Дороги (для генерации): `base_rubezh → anomaly_marsh → voshod → granite → camp_north → camp_helios → helios`; `base_rubezh → camp_road → radio → forester/anomaly_witch → quiet → institute`; `voshod → anomaly_electro → camp_road`; `quiet → cemetery → anomaly_ash → camp_ash → helios`; `base_rubezh → farm`; `radio` connects to `crash`; `house_comm/school/hospital` внутри `quiet`. Реки/болото — в `dead_marsh`, овраг — `dry_log`, пепел — `ash_rift`.

## 3. Боевая и игровая математика (ориентиры)

- Мир в тайлах; скорость игрока: шаг 4.8 тайла/с, бег 6.8 (расход выносливости 14/с, восстановление 18/с). Рывок: 10 тайлов/с на 0.16 с, КД 1.2 с, 18 выносливости.
- Здоровье игрока 100 (база), выносливость 100, радиация 0..100. Радиация > 35 даёт периодический урон; > 70 — сильный. Антирад снижает. Бинт останавливает кровотечение, аптечка лечит.
- Оружие: урон, скорострельность (выстр/с), магазин, перезарядка (с), разброс (градусы), дальность (тайлы), дробь, крит. Патроны из инвентаря соответствующего калибра. Улучшения у техника: 0..3 уровня на предмет, каждый +12% урона, +10% магазина, −8% перезарядки; цена растёт (250/500/900 × tier).
- Броня: снижение урона `armor` (0.08..0.42), `radResist` (0.05..0.30), бонус к переносу, штраф скорости. Броня не ломается.
- Артефакты: 3 слота, каждый даёт бонус и радиацию (`radiation`). Радиация растёт при ношении (например, 0.25–0.9 ед/с суммарно), антирад и костюм помогают. Эффекты: `maxHealth`, `regen`, `stamina`, `radResist`, `speed`, `damage`, `anomalyResist`, `psiResist`, `detect`, `crit`, `carry`.
- Аномалии: радиус поражения 1.4–2.6 тайла, радиус детекции/триггера; периодический импульс. Болт (Q, КД 0.7 с, летит 0.45 с) подрывает аномалию и на 1.5 с делает её безопасной/раскрывает артефакт; также отвлекает врагов. Артефакт в поле висит в центре аномалии; чтобы взять — подойти и нажать E (или автоматически при касании? лучше E). Вне Выброса артефакты конечны; после Выброса поля восстанавливаются и могут дать артефакт выше тиром.
- Выброс: первый через 210 с после старта, далее каждые 300–420 с. За 35 с — предупреждение (сирена, HUD). Активная фаза 18 с: на открытом воздухе урон 6/с + радиация +6/с (в укрытии/помещении безопасно; у костра/в здании). После — «волна прошла»: артефакты в полях восстанавливаются, редкие становятся доступны, на карте появляются 1–2 новых схрона/события. Игрок в помещении определяется по `shelter`-зоне POI/здания.
- День/ночь: 1 игровой час = 45 с реального времени (сутки ≈ 18 мин), старт 08:00. Ночь темнее, фонарь (F) даёт конус. Погода меняется каждые 2–4 игровых часа: clear/overcast/rain/fog/storm.
- Репутация (`factions`): free, order, syndicate, institute; старт `{free: 10, order: 0, syndicate: -100, institute: 0}`. Убийство бандита +1 free/order, убийство орденца −12 order, и т.д. Скидка у торговцев от репутации (до −15%). Враждебность: орденцы становятся враждебны при order < −40; бандиты всегда враждебны. Для простоты в мире спавнятся только враждебные бандиты/мутанты/стражи Гелиоса; орденцы — дружественные NPC-патрули (не стреляют без враждебности).
- Смерть: экран смерти, «Очнуться у последнего костра» — теряется 20% денег, здоровье 60%, радиация 35, время +1 ч; прогресс сохраняется. Загрузка сохранения тоже доступна.
- Сложность: `normal` «Сталкер», `hard` «Хардкор» (урон врагов ×1.3, Выбросы чаще на 15%, цены продажи ниже). Сохраняется в настройках.

## 4. Предметы (ID фиксированы; характеристики можно уточнять в разумных пределах)

**Оружие (`type:'weapon'`):**
| id | name | класс | ammo | dmg | rate | mag | reload | spread | range | weight | value |
|---|---|---|---|---|---|---|---|---|---|---|---|
| knife | Нож «Коршун» | melee | — | 24 | 2.2 | — | — | — | 1.3 | 0.5 | 40 |
| pm | ПМ «Гроза» | pistol | ammo_9mm | 18 | 3.6 | 8 | 1.5 | 2.2 | 14 | 1.0 | 120 |
| vihr | ПП «Вихрь» | smg | ammo_9mm | 13 | 9.0 | 24 | 2.0 | 4.0 | 12 | 2.2 | 600 |
| saiga | Дробовик «Сайга-12» | shotgun | ammo_12g | 9 | 1.8 | 6 | 2.6 | 9.0 | 8 | 3.2 | 900 |
| akm | АКМ «Ветеран» | rifle | ammo_762 | 26 | 6.5 | 30 | 2.4 | 2.8 | 20 | 3.5 | 1500 |
| svd | СВД «Сова» | sniper | ammo_762 | 85 | 0.8 | 10 | 3.0 | 0.4 | 32 | 4.4 | 2800 |
| groza | «Гроза-17» | rifle | ammo_762 | 32 | 8.5 | 30 | 2.1 | 2.4 | 22 | 3.6 | 3600 |

`saiga` — `pellets: 7`; `svd` — `crit: 25`, `pierce: 1`; `knife` — `melee: true`, `range: 1.3`, `dmg: 24`, `crit: 15`.
`icon` для оружия: `pistol`, `smg`, `shotgun`, `rifle`, `sniper`, `knife`.

**Патроны (`type:'ammo'`):** `ammo_9mm` «9×18 ПМ» (stack 120, weight 0.008, value 3), `ammo_12g` «12×70 Картечь» (stack 40, weight 0.03, value 8), `ammo_762` «7.62×39» (stack 90, weight 0.02, value 6). Поле `caliber` совпадает с `ammo` оружия.

**Броня (`type:'armor'`):** `jacket` «Куртка сталкера» (armor 0.08, radResist 0.05, carry 0, speed 0, weight 2.5, value 150); `combat` «Комбинезон "Булат"» (0.18, 0.15, carry +2, speed 0, weight 4, value 750); `armor` «Бронекостюм "Рубеж"» (0.30, 0.20, carry +4, speed -0.03, weight 6, value 1900); `exo` «Экзоскелет "Гелиос"» (0.42, 0.30, carry +12, speed -0.05, weight 9, value 4800). Поле `icon: 'armor'`.

**Детекторы (`type:'detector'`):** `detector` «Отклик-1» (range 8, precision 0.65, value 0 — стартовый); `detector_2` «Отклик-2» (range 12, precision 0.85, value 950); `detector_3` «Сфера» (range 16, precision 1.0, value 2600). Поле `icon: 'detector'`.

**Артефакты (`type:'artifact'`):** поля `tier` 1..3, `rarity`: common/rare/legendary, `glow` (hex), `radiation` (ед/с), `effects` (см. §3), `weight` 0.4–1.0, `value`, `icon: 'artifact'`, `shape` (для отрисовки: `shard|sphere|drop|star|heart|crystal|disc|needle|orb`).
| id | name | tier | rarity | radiation | effects | value |
|---|---|---|---|---|---|---|
| shard | Осколок | 1 | common | 1.2 | maxHealth +8 | 180 |
| medusa | Медуза | 1 | common | 2.0 | radResist +0.12 | 450 |
| droplet | Капля | 1 | common | 1.5 | stamina +0.15 | 380 |
| spark | Вспышка | 2 | common | 1.8 | speed +0.08 | 420 |
| grav | Гравиконус | 2 | rare | 2.4 | anomalyResist +0.25 | 800 |
| needle | Игла | 2 | rare | 1.2 | crit +0.08 | 520 |
| psyshard | Осколок круга | 2 | rare | 2.6 | psiResist +0.20 | 700 |
| soul | Душа | 2 | rare | 3.0 | regen +0.7 | 900 |
| compass | Компас | 3 | rare | 3.2 | detect +0.25 | 1100 |
| fiery | Огненный шар | 3 | rare | 3.4 | damage +0.10 | 1200 |
| crystal | Кристалл «Эхо» | 3 | legendary | 4.0 | psiResist +0.35 | 1500 |
| heart | Сердце Зоны | 3 | legendary | 5.0 | maxHealth +25, regen +0.3 | 3000 |
(12 артефактов; `shard` и `psyshard` также нужны для квестов.)

**Расходники (`type:'consumable'`):** `medkit` «Аптечка АИ-2» (heal 55, stopBleed, weight 0.4, value 90, stack 5, icon medkit); `bandage` «Бинт» (heal 10, stopBleed, 0.1, 25, stack 10, icon bandage); `antirad` «Антирад» (radiation -45, 0.2, 60, stack 10, icon antirad); `energy` «Энергетик "Заря"» (stamina +50, 0.2, 40, stack 5, icon energy); `ration` «Сухпай» (heal 12, stamina +25, 0.3, 35, stack 5, icon food); `water` «Вода "Родник"» (radiation -8, stamina +20, 0.5, 20, stack 5, icon water).

**Ресурсы (`type:'resource'`):** `cloth` «Ткань» (0.1, 12), `scrap` «Металлолом» (0.4, 18), `parts` «Детали» (0.3, 45), `electronics` «Электроника» (0.2, 55), `medherb` «Полынь» (0.1, 20), `black_box` «Чёрный ящик» (quest, 0.8, 300), `caravan_pda` «КПК каравана» (quest, 0.3, 120), `stash_key` «Ключ от схрона» (quest, 0.1, 80), `package_granite` «Посылка для Гранита» (quest, 1.2, 100), `pda_klesh` «КПК Клеща» (quest, 0.3, 150), `echo_fragment` «Фрагмент Эха» (quest, 0.1, 0), `key_order`/`key_syndicate`/`key_institute`/`key_helios` (quest, 0.1, 0), `mutant_heart` «Сердце псевдогиганта» (trophy, 1.0, 350), `dog_tail` «Хвост слепого пса» (0.2, 45), `boar_tusk` «Клык кабана» (0.3, 70), `snork_foot` «Ступня снорка» (0.2, 90), `bloodsucker_tentacle` «Щупальце кровососа» (0.4, 180).
Обязательные `type:'quest'` предметы нельзя продавать/выбрасывать/класть в схрон. `black_box`, `caravan_pda`, `stash_key`, `pda_klesh` — тоже quest.

**Крафт (`RECIPES`, массив):** `bandage` (2 cloth → 1), `medkit` (1 bandage + 1 medherb + 1 cloth → 1), `antirad` (2 medherb → 1), `ammo_9mm` (2 scrap + 1 parts → 8), `ammo_12g` (3 scrap + 1 parts → 4), `ammo_762` (3 scrap + 2 parts → 6), `energy` (1 medherb + 1 water → 1). Поля: `id, name, desc, needs:[{id,qty}], result:{id,qty}`. Станция `workbench` (доступна у Штиля, в лагере/костре).

**Апгрейды:** `WEAPON_UPGRADES` — уровни 0..3 для каждого оружия (кроме knife) и брони; цена `baseCost` (оружие: 280, 520, 900; броня: 240, 460, 800), материалов не требуется (только деньги) — проще и понятнее. `getUpgradeInfo` вернёт список.

## 5. Враги (`ENEMIES`, объект по id)

Общие поля: `id, name, kind, faction ('mutant'|'bandit'|'order'|'helios'), desc, hp, speed (тайлы/с), damage, attackRange (тайлы), attackCd, windup, detect (тайлы), xp, money:[min,max]|null, loot:[{id, chance, min, max}], radius (коллизия), drawScale, bodyColor/accentColor, barks?`.
`kind` для отрисовки: `dog|boar|snork|bloodsucker|controller|giant|bandit|merc|order|guardian|baron|echo_guardian`.
| id | name | kind | hp | speed | dmg | range | xp | примечание |
|---|---|---|---|---|---|---|---|---|
| blind_dog | Слепой пёс | dog | 34 | 5.2 | 8 | 1.0 | 14 | стая 3–5, быстрый |
| boar | Кабан | boar | 90 | 4.7 | 17 | 1.2 | 28 | рывок |
| snork | Снорк | snork | 62 | 5.8 | 13 | 1.1 | 26 | прыжок |
| bloodsucker | Кровосос | bloodsucker | 135 | 4.9 | 21 | 1.2 | 48 | маскировка, рывок |
| controller | Контролёр | controller | 170 | 3.2 | 16 | 11 | 80 | пси-залпы, телепорт |
| giant | Псевдогигант | giant | 460 | 2.7 | 30 | 2.0 | 160 | AoE-удар, мини-босс |
| bandit | Бандит | bandit | 55 | 3.7 | 9 | 10 | 22 | ПМ/ПП, деньги |
| bandit_veteran | Бандит-ветеран | bandit | 88 | 3.8 | 13 | 12 | 38 | АКМ |
| merc | Наёмник | merc | 82 | 4.0 | 14 | 13 | 40 | Синдикат, АКМ |
| order | Боец Ордена | order | 100 | 3.8 | 15 | 12 | 40 | дружественный патруль (враждебен при order<-40) |
| guardian | Страж «Гелиоса» | guardian | 150 | 4.2 | 18 | 12 | 60 | финальная охрана |
| baron | Барон | baron | 340 | 3.8 | 18 | 13 | 160 | босс «Восхода», АКМ + дробь |
| echo_guardian | Хранитель Эха | echo_guardian | 1600 | 3.4 | 26 | 13 | 500 | финальный босс, 3 фазы |

Лут: `blind_dog` → dog_tail 60%, scrap 25%; `boar` → boar_tusk 65%, scrap 30%; `snork` → snork_foot 55%, cloth 30%; `bloodsucker` → bloodsucker_tentacle 75%, medkit 15%; `controller` → electronics 70%, antirad 35%; `giant` → mutant_heart 100%, parts 2-4; bandits → ammo_9mm/ammo_762, bandage, scrap, деньги; `baron` → key_syndicate (квестовый, выдаётся квестом/дропом), ammo_762, medkit, деньги; `echo_guardian` → ключевые награды выдаются сюжетом.

## 6. Фракции и NPC

`FACTIONS`: `free` «Вольные» (цвет #d9b36c), `order` «Орден» (#9fb4a8), `syndicate` «Синдикат» (#c05a45), `institute` «Институт» (#7fa9c9). Поля: `id, name, short, color, desc`.

`NPCS` (объект по id): `id, name, role, faction, poi, greeting, services: ['trade'|'mechanic'|'heal'|'guide'|'craft'|'quests'], shop: [itemId...], dialogue?: { ... }`.
- `sedoy` — Седой, «Старожил · торговец», free, base_rubezh. Торгует: medkit, bandage, antirad, energy, water, ration, ammo_9mm, ammo_12g, ammo_762, pm, vihr, saiga, jacket, combat, detector_2. Даёт side_dogs, side_supplies, side_caravan, side_stash, side_medusa.
- `shtil` — Штиль, «Техник · мастерская», free, base_rubezh. services: mechanic, craft, trade, quests. Товары: parts, scrap, electronics, cloth, ammo_9mm, ammo_12g, ammo_762, knife. Даёт side_drone, side_emission.
- `pilyulya` — Пилюля, «Полевой медик», free, base_rubezh. services: heal, trade, quests (lechenie 60 ₽, полное). Товары: medkit, bandage, antirad, energy, water. Даёт side_medicine.
- `provodnik` — Проводник, «Проводник», free, base_rubezh. services: guide.
- `voron` — Капитан Ворон, «Орден · комендант "Гранита"», order, granite. services: trade, quests, guide. Товары: ammo_762, ammo_12g, medkit, bandage, antirad, combat, armor, akm, svd, detector_2. Даёт side_baron, side_giant; участвует в main_05.
- `veres` — Доктор Верес, «Институт · полевая лаборатория», institute, institute. services: trade, quests, craft, guide. Товары: antirad, medkit, energy, electronics, parts, detector_2, detector_3, compass. Даёт side_psi, side_ash; участвует в main_03, main_04, main_05.
- `baron` — не NPC (враг).
- `echo` — не NPC (финальный диалог в story.js).
- `stalker` — атмосферный NPC? не обязателен в NPCS.

Торговля: покупка = `value * (1 - repDiscount)` (repDiscount 0..0.15 по репутации фракции NPC), продажа = `value * 0.45 * (1 + repBonus)` (0.45..0.55). Квестовые предметы не продаются. Деньги старт: 350 ₽. Стартовый инвентарь: `medkit` 2, `bandage` 3, `antirad` 1, `energy` 1, `ammo_9mm` 32, `ration` 1. Стартовое снаряжение: `pm` (slot 1), слот 2 пуст, `knife`, `jacket`, `detector`, артефакты пусты. HP 100, выносливость 100, радиация 0, уровень 1, XP 0.

## 7. Квесты (`QUESTS` в `js/story.js`)

Объект по id. Поля: `id, type:'main'|'side', order (для main), title, giver (npcId), region, summary, description, requires?: { quest?: id, flag?: string }, autoStart?: boolean, steps, rewards, next?: questId`.
Шаг: `{ id, type:'talk'|'reach'|'collect'|'kill'|'interact'|'emission'|'choice', text, npc?, poi?, item?, count?, target?, consume?, grant?: [{id,qty}], take?: [{id,qty}], radius?, dialogue?: { speaker, role?, text, choices?: [{ id?, text, action? }] }, spawnWave? }`.
Правила прогресса (реализует root):
- Активен ровно один шаг квеста (steps[step]).
- `talk`: завершается при взаимодействии с NPC `npc` (квест должен быть принят; при первом взаимодействии после принятия). Если `dialogue` — сначала показать диалог, затем завершить шаг. Награды/предметы `grant`/`take` применяются при завершении шага.
- `reach`: завершается, когда игрок в радиусе `radius || 6` от POI `poi` или точки (x,y).
- `collect`: завершается, когда в инвентаре есть `item` в количестве `count`; если `consume` — списать. Проверять при изменении инвентаря и при входе в шаг.
- `kill`: `target` — id врага ИЛИ тег волны. Считать убийства после активации шага; для `target:'baron'` если Барон уже убит — сразу засчитать. `spawnWave` — при активации шага root спавнит волну с тегом `target`.
- `interact`: при взаимодействии с интерактивным объектом `target` (root размещает их: `radio_console`, `school_echo`, `hospital_echo`, `house_comm_echo`, `helios_console`); при необходимости показать `dialogue`.
- `emission`: `count` (по умолчанию 1) — завершается после Выброса, пережитого в укрытии (или просто пережитого; root засчитывает, если игрок в укрытии во время активной фазы).
- `choice`: root показывает `dialogue` с вариантами; `action: 'ending:silence'|'ending:seal'|'ending:echo'` завершает игру концовкой; иначе — обычное продолжение.
- При завершении шага: выдать `grant`, списать `take`, запустить следующий шаг; если шагов больше нет — выдать награды, отметить `done`, запустить `next` (autoStart или доступен у giver), показать тост.
- Побочные квесты можно брать у NPC (UI: `game.acceptQuest(id)`); основные запускаются автоматически (`autoStart:true` для main_01) или через `next`.
- `requires`: side-квест доступен, если выполнены указанные квесты/флаги.

**Основная линия (6 квестов):**
1. `main_01` «Тихий вход» (giver sedoy, autoStart): talk sedoy → reach anomaly_green → collect shard (consume) → talk sedoy. Награда: 250 ₽, 80 XP, medkit×2, ammo_9mm×24, free +10. next main_02.
2. `main_02` «Смотритель»: giver sedoy. talk sedoy (briefing) → reach voshod → collect pda_klesh (consume) → talk sedoy. Награда: 400 ₽, 140 XP, vihr? (лучше saiga или akm? пусть `saiga` + ammo_12g×12), free +10. next main_03.
3. `main_03` «Голос с вышек»: talk sedoy → reach radio → interact radio_console (dialogue) → kill `wave_radio` ×4 (spawnWave:'radio') → talk veres. Награда: 450 ₽, 180 XP, medkit×2, antirad×2, institute +10. next main_04.
4. `main_04` «Мёртвый город»: talk veres → interact school_echo (grant echo_fragment) → interact hospital_echo (grant echo_fragment) → interact house_comm_echo (grant echo_fragment) → talk veres. Награда: 550 ₽, 220 XP, detector_2, institute +15. next main_05.
5. `main_05` «Три ключа»: talk voron (grant key_order) → kill baron (grant key_syndicate) → talk veres (grant key_institute) → reach helios. Награда: 700 ₽, 280 XP, key_helios, medkit×2, antirad×2, order +10, institute +10. next main_06.
6. `main_06` «Эхо Гелиоса»: interact helios_console (dialogue, требует key_helios) → kill echo_guardian → choice (dialogue с тремя концовками). Награда: 1500 ₽, 500 XP. Концовка.
(Убедиться, что ключи/предметы выдаются и не теряются; `key_helios` в награде main_05; Барон появляется на «Восходе».)

**Побочные (10–11):** `side_dogs`, `side_drone`, `side_supplies`, `side_medicine`, `side_medusa`, `side_baron`, `side_caravan`, `side_stash`, `side_psi`, `side_ash`, `side_emission`, `side_giant` (можно 10–12). Условия: `side_psi`/`side_ash` требуют `main_04`; `side_giant` требует `main_03`; `side_baron` доступен с `main_03`; остальные — с начала. Giver по таблице NPC. Награды: деньги 160–900, XP 60–220, предметы, репутация. Шаги — talk/collect/kill/emission. `side_supplies`: при принятии выдать `package_granite` (onAccept в квесте), шаг talk voron с `take: package_granite`, затем награда. Root обязан поддержать `onAccept` (массив предметов). `side_emission`: emission count 1 → talk shtil. `side_giant`: kill giant → talk voron.

**Диалоги:** в `dialogue` шага. Пишем живые реплики 1–3 предложения, с характером; для финала — 3 варианта с `action`:
- `ending:silence` «Замолчать» — заглушить ядро, Эхо исчезает, Зона затихает.
- `ending:seal` «Запечатать» — передать ключ Ордену/Институту, Зона под контролем, сестра остаётся эхом в лаборатории.
- `ending:echo` «Освободить» — отпустить Эхо, Зона меняется, игрок становится её голосом.
В `ENDINGS` (story.js): `{ id, title, tagline, paragraphs: [..], tone, codex? }`. В `ENDING_CHOICES` — три варианта для финального диалога (root может собрать из ENDINGS).

**Кодекс (`CODEX`):** 12–16 записей `{ id, category: 'Зона'|'Угрозы'|'Люди'|'История', title, text, startUnlocked?: bool }`. Темы: Сектор 17, Инверсия, Гелиос-17, Аномалии, Артефакты, Выброс, Детектор и болты, Мутанты, Кровосос, Контролёр, Синдикат, Орден, Институт, Вольные, Эхо, Ключи. Часть открывается по квестам (`codex` в наградах), часть — с старта (`startUnlocked`). Root также может открывать при первом посещении POI, но не обязательно.

**Интро (`INTRO`):** 4 карточки `{ kicker, title, text }` для кинематографичного вступления (можно пропустить). Тон — трейлер, но без спойлеров.

## 8. Интерфейс и API (UI-агент ↔ root)

UI-агент владеет: `index.html`, `css/game.css`, `js/ui.js`, `assets/fonts/`, `assets/` иконки/фавикон. Root владеет: `js/core.js`, `js/world.js`, `js/art.js`, `js/game.js`, `js/main.js`, `js/data.js` (data-агент), `js/story.js` (story-агент), `js/audio.js` (audio-агент), `js/title.js` (title-агент).

UI-модуль экспортирует `class GameUI`:
```js
new GameUI(game)         // game — экземпляр Game; DOM уже в index.html
ui.showTitle(hasSave)    // показать титульный оверлей и запустить title-сцену (TitleScene из title.js)
ui.hideTitle()
ui.showIntro(cards, onDone) // кинематографичные карточки; onDone() после последней/«Пропустить»
ui.showHUD(show)
ui.update(dt)            // каждый кадр: HUD, детектор, таймеры, подсказки, виньетки, миникарта
ui.toast(text, kind='info') // kind: info|success|warn|danger|loot|quest
ui.setPrompt(text)       // «E — поговорить с Седым»; null/"" — скрыть
ui.openPanel(name, opts) // 'map'|'journal'|'inventory'|'skills'|'codex'|'pause'|'settings'|'trade'|'npc'|'mechanic'|'guide'|'craft'|'loot'|'camp'|'death'|'ending'|'records'
ui.closePanel()
ui.isModalOpen()         // true, если открыт любой оверлей/панель/диалог; root останавливает симуляцию
ui.getModalName()
ui.refresh()             // перерисовать открытую панель после действий
ui.showDialogue({ speaker, role, text, choices }, onChoice) // onChoice(choiceId) после клика; UI сам закрывает диалог
ui.showControls()        // необязательно: встроить в настройки/паузу
ui.destroy()
```
Title: `ui.showTitle(hasSave)` сам запускает `TitleScene` на `<canvas id="title-canvas">`; кнопки вызывают `game.startNewGame()` / `game.continueGame()` / открывают кодекс/управление/настройки. Root вызывает `ui.hideTitle()` при старте. `game.returnToTitle()` вызывает `ui.showTitle(game.hasSave())`.

**Кнопки/панели дергают методы `game`:**
- `game.startNewGame()`, `game.continueGame()`, `game.returnToTitle()`, `game.saveGame(manual)` (→ bool), `game.hasSave()`, `game.getSaveInfo()`, `game.respawn()`, `game.finishEnding(id)` (UI не вызывает напрямую — через диалог).
- Инвентарь: `game.useItem(id)`, `game.equipItem(id)`, `game.unequipItem(slot, index?)` (`slot`: `'weapon'|'armor'|'detector'|'artifact'`, для artifact — index 0..2; для weapon — `game.unequipWeapon(slotIndex)` или `equipItem`), `game.dropItem(id)`, `game.sellItem(id)`, `game.stashItem(id)`, `game.takeStashItem(id)`, `game.useQuickItem(kind)` (`'medkit'|'bandage'|'antirad'|'energy'`).
  - Экипировка: `game.equipItem(id)` — если оружие: в активный/свободный слот; броня/детектор/артефакт: надеть (артефакт — в первый свободный слот, либо заменить выбранный через `equipArtifact(id, slotIndex)`). Для артефактов UI вызывает `game.equipArtifact(id, slotIndex)`; `game.unequipArtifact(slotIndex)`. Для оружия: `game.equipWeapon(id, slotIndex)`; `game.unequipWeapon(slotIndex)`. `game.equipItem(id)` — универсальный fallback для остального.
  - `game.getInventoryView()` → `{ items:[{ id, qty, def, weight, canUse, canEquip, canSell, canDrop, slotHint }], weight, capacity, money }`? UI может читать `game.state.inventory` + `ITEMS`; но проще использовать `game.getInventoryView()` — root гарантирует. Аналогично `game.getEquipmentView()`.
- Торговля: `game.getTradeInfo(npcId)` → `{ npc, money, buy:[{id, qty, price, stock}], sell:[{id, qty, price}] }`; `game.buyItem(id)`, `game.sellItem(id)`.
- NPC: `game.getNpcInfo(npcId)` → `{ id, name, role, faction, factionName, greeting, services, quests:[{ id, title, summary, state:'available'|'active'|'done' }] }`; `game.acceptQuest(id)`; `game.npcAction(npcId, action)` где action: `'trade'|'mechanic'|'heal'|'guide'|'craft'|'talk'`; root сам открывает нужную панель/диалог/лечит. UI просто вызывает и не закрывает панель (root откроет новую).
- Механик: `game.getMechanicInfo()` → `{ money, items:[{ itemId, name, kind:'weapon'|'armor', level, maxLevel, cost, canUpgrade, effectText }] }`; `game.upgradeItem(itemId)`.
- Крафт: `game.getCraftInfo()` → `{ recipes:[{ id, name, desc, needs:[{ id, qty, have, ok }], result:{id,qty}, canCraft }] }`; `game.craftItem(id)`.
- Схрон: `game.getStashInfo()` → `{ stash:[...], inventory:[...] }`; `game.stashItem(id)`, `game.takeStashItem(id)`.
- Лут: `game.openLoot(containerId)`? Root сам вызывает `ui.openPanel('loot', { containerId })`; UI: `game.getLootInfo(containerId)` → `{ title, items:[{id, qty, def}] }`; `game.takeLootItem(index)`, `game.takeAllLoot()`. При закрытии панели root должен пометить контейнер (UI вызывает `game.onPanelClosed('loot', opts)`? проще: root в `takeAllLoot`/`takeLootItem` обновляет; пустой контейнер помечается; если закрыли с предметами — можно открыть снова). UI вызывает `ui.closePanel()`; root не обязан знать.
- Костёр: `game.getCampInfo()` → `{ name, canRest }`; `game.restAtCamp()`; `game.npcAction('guide', 'guide')`? Для проводника: `game.getTravelOptions()` → `{ money, destinations:[{ poiId, name, region, cost, discovered }] }`; `game.fastTravel(poiId)`.
- Карта/КПК: `game.getMapData()` → `{ regions, pois, player:{x,y}, waypoint, markers:[{x,y,kind,label,poiId?}], fogCells:Set<number>|Array, discovered, time, weather, emission }`. UI рисует карту на canvas/SVG (можно DOM+canvas). Клик по карте: `game.setWaypoint(x,y)` или по POI `game.setWaypoint(poiId)`; кнопка «Убрать метку». POI должны быть кликабельны; маркеры квестов видны; туман скрывает неоткрытые POI. `game.getJournalInfo()` → `{ active:[...], completed:[...], available? }`; `game.trackQuest(id)`; `game.abandonQuest(id)` (только side). `game.getSkillsInfo()` → `{ level, xp, xpNext, skillPoints, perks:[{id,name,desc,icon,tier,owned,available}], ... }`; `game.choosePerk(id)`. `game.getCodex()` → `{ entries:[{id,category,title,text,unlocked}], }`.
- Записи/рекорды: `game.getRecordsInfo()` → `{ stats, daily?, best }`; UI открывает `'records'` (можно из титула/паузы/концовки).
- Эмиссия/время: `game.getEmissionInfo()` → `{ phase:'calm'|'warning'|'active'|'after', secondsToNext, secondsLeft }`; `game.getClockInfo()` → `{ day, time:'08:00', period:'Утро', weather, weatherLabel }`.
- Концовка: root вызывает `ui.openPanel('ending')`; UI: `game.getEndingInfo()` → `{ ending, title, tagline, paragraphs, stats, shareText }`; кнопки: «В главное меню» (`game.returnToTitle()`), «Продолжить в Зоне» (`game.continueAfterEnding()`), «Поделиться» (копирует `shareText`, `ui.toast`).
- Смерть: root вызывает `ui.openPanel('death')`; UI: `game.getDeathInfo()` → `{ cause, lostMoney, timeAlive, stats }`; кнопки: «Очнуться у костра» (`game.respawn()`), «Загрузить сохранение» (`game.loadGame()`), «В меню» (`game.returnToTitle()`).
- Настройки: `game.settings` (см. ниже), `game.setSetting(key, value)`; UI сохраняет и применяет (root тоже читает в цикле). Настройки: `master`, `music`, `sfx` (0..1), `screenShake` bool, `grain` bool, `damageNumbers` bool, `difficulty` ('normal'|'hard'), `showFps` bool, `autoAim` bool.
- Мобильное управление: UI создаёт джойстики/кнопки при coarse pointer; пишет в `game.input.touch = { moveX, moveY, aimX, aimY, firing, active }` и вызывает `game.interact()`, `game.reload()`, `game.throwBolt()`, `game.useQuickItem('medkit')`, `game.cycleWeapon()`, `game.dodge()`.
- `game.input` — объект root: `{ keys:Set, mouse:{x,y,down,right}, touch:{...} }`.
- Root вызывает `ui.update(dt)`, `ui.toast(...)`, `ui.setPrompt(...)`, `ui.openPanel(...)`, `ui.showDialogue(...)`, `ui.showIntro(...)`, `ui.showTitle(...)`, `ui.hideTitle()`, `ui.showHUD(...)`.

**Экраны/панели UI (обязательны):**
1. Title: canvas-сцена, логотип «СЕКТОР 17», подзаголовок «ЭХО ГЕЛИОСА», слоган, кнопки «Начать спуск» / «Продолжить» / «Кодекс» / «Управление» / «Настройки», строка версии, индикатор сохранения. Атмосфера: дождь, туман, силуэт «Гелиоса», красные огни, сталкер. Анимированный.
2. HUD: верх-лево — уровень/имя/позывной, здоровье, выносливость, радиация, кровотечение; верх-центр — компас/час/погода/день + таймер Выброса (спокойно/тревога/активно); верх-право — деньги, репутация?; низ-лево — оружие, магазин/запас, активные артефакты; низ-центр — быстрые слоты (аптечка, бинт, антирад, энергетик) + подсказка взаимодействия; низ-право — детектор (шкала сигнала, тип аномалии, артефакт рядом) и мини-карта/кнопки КПК; трекер задания справа-сверху под часами; тосты слева-снизу/по центру. Всё адаптивно; на мобильных — компактнее, джойстики и кнопки.
3. КПК (модальное окно с вкладками): Карта (туман, POI, регионы, маркеры, игрок, waypoint, легенда), Журнал (активные/выполненные, шаги, награды), Инвентарь (экипировка + рюкзак + вес/деньги + детали предмета + действия; артефакты; схрон на базе), Навыки (уровень, XP, перки), Кодекс (категории/записи), Рекорды (статистика, рекорды, шаринг). Вкладки переключаются; можно открывать сразу нужную.
4. Торговля: buy/sell, деньги, цены, репутационная скидка, предметы с иконками, количество, кнопки.
5. NPC-панель: имя, роль, фракция, приветствие, доступные задания (взять), сервисы (торговля, мастерская, лечение, проводник, крафт, поговорить), активные квесты.
6. Механик/апгрейды, Крафт, Схрон, Лут, Костёр, Проводник.
7. Диалог: спикер, роль, текст, варианты; кинематографичная плашка снизу, портрет-эмблема.
8. Пауза/настройки/управление; экран смерти; экран концовки; интро-карточки; загрузочный экран (если нужен).
9. Touch-управление.

**Иконки:** SVG-спрайт в `index.html` (line-style, 24×24, stroke currentColor), как минимум: логотип, сердце, выносливость (молния), радиация, кровь, монета, часы, карта, журнал, рюкзак, навыки, кодекс, рекорды, настройки, пауза, звук, закрыть, стрелка, плюс, минус, крестик, череп, щит, детектор, артефакт, оружие (pistol/smg/shotgun/rifle/sniper/knife), патрон, аптечка, бинт, антирад, энергетик, еда, вода, ресурс, деталь, электроника, трава, ключ, квест, схрон, костёр, торговля, мастерская, лечение, проводник, крафт, взаимодействие (E), болт, фонарь. Для артефактов — цветной ромб/сфера с градиентом по `glow`; можно генерировать в UI по `icon` + `glow`.

**Дизайн-требования:** премиальный, цельный, «как у большой игры»: плотная типографика, аккуратные отступы, тонкие рамки, стеклянные панели, шум/сканлайны, мягкие свечения, читаемость на 1366×768 и 390×844. Не перегружать экран. Анимации появления 150–250 мс. Никаких стандартных синих ссылок/дефолтных кнопок. `prefers-reduced-motion` — поддержать.

## 9. Аудио (`js/audio.js`, audio-агент)

Экспорт `class AudioEngine`:
```js
new AudioEngine()
await audio.unlock()                  // после жеста пользователя
audio.setVolumes({ master, music, sfx })
audio.setScene('title'|'explore'|'combat'|'emission'|'ending'|'menu')
audio.update(dt, info)                // info: { threat, radiation, hp, anomalyNear, emissionPhase, timeOfDay, weather }
audio.play(name, opts)                // SFX, см. список
audio.startMusic(scene) / stopMusic()
audio.setMuted(bool)
```
SFX (обязательные имена): `ui_click`, `ui_hover`, `ui_open`, `ui_close`, `ui_confirm`, `ui_error`, `shoot_pistol`, `shoot_smg`, `shoot_shotgun`, `shoot_rifle`, `shoot_sniper`, `reload`, `empty`, `knife`, `hit`, `hurt`, `death`, `mutant_bite`, `mutant_growl`, `mutant_death`, `bandit_shout`, `bolt_throw`, `bolt_land`, `anomaly_pulse`, `anomaly_electro`, `anomaly_thermal`, `anomaly_gravity`, `anomaly_acid`, `anomaly_psi`, `artifact_pickup`, `artifact_hum`, `loot`, `pickup`, `heal`, `bandage`, `antirad`, `emission_siren`, `emission_blast`, `emission_end`, `thunder`, `rain`, `footstep`, `dodge`, `quest_complete`, `quest_new`, `trade`, `level_up`, `detector_beep`, `detector_artifact`, `flashlight`, `radio_static`, `boss_roar`, `helicopter` (опц.).
Музыка: процедурная, зацикленная, без внешних сэмплов; 4–5 атмосферных сцен: title (тёмный эмбиент + редкие гитарные/индустриальные ноты), explore (дроны, ветер, низкие пэды), combat (пульс, бас, перкуссия), emission (сирена, нарастание), ending (меланхолия/катарсис). Плавные переходы. Не раздражающая, громкость умеренная; всё можно выключить. Реализовать через Web Audio (осцилляторы, шум, фильтры, convolver/задержка, секвенсор). `audio.update` адаптирует интенсивность (threat, anomalyNear, emission). SFX должны быть читаемыми и не клиппить.

## 10. Титульная сцена (`js/title.js`, title-агент)

Экспорт `class TitleScene`: `constructor(canvas)`, `start()`, `stop()`, `resize()`, `destroy()`. Рисует полноэкранный анимированный фон на `<canvas id="title-canvas">` (DPR-aware, 60 fps, адаптив). Композиция: тёмная левая часть под текст; справа — кинематографичный изометрический/перспективный пейзаж Зоны: силуэт «Гелиоса-17» с тлеющим ядром и аварийными огнями на горизонте, атмосферный столб/аномальное свечение, вышка с красным маяком, ЛЭП, КПП/ворота, мокрый асфальт с отражениями, туман, дождь, летящий пепел, редкие молнии; на переднем плане — фигура сталкера со спины/в пол-оборота с рюкзаком, винтовкой и детектором (или фонарь), рядом трава/проволока; аномальные частицы. Палитра: холодный сине-зелёный/уголь + янтарные и красные акценты, циан. Должно выглядеть как ключевой арт большой игры, а не как набор примитивов: глубина, свет, туман, детализация силуэтов. Текст и кнопки рисует UI-агент поверх (не в title.js). Учитывать, что на мобильных оверлей занимает верх/низ — фон должен работать и в портрете. Проверить скриншотом 1600×900 через Edge headless (порт 8087 уже запущен), итерировать до сильного результата. Можно использовать `_ktp_work/title-test/` для тестового стенда.

## 11. Роадмап и владение

| Участник | Файлы | Задача |
|---|---|---|
| lead (root) | `js/core.js`, `js/world.js`, `js/art.js`, `js/game.js`, `js/main.js`, `js/story.js` интеграция, `index.html` catalog, README, docs/PROMO, QA-фиксы | движок, мир, бой, квесты, интеграция, релиз |
| research | `docs/ANALYSIS.md` | анализ топ-игр/рынка 2026–2027, позиционирование, источники |
| data | `js/data.js` | предметы, враги, аномалии, фракции, NPC, регионы, POI, рецепты, апгрейды |
| story | `js/story.js` | сюжет, 6 основных + 10–12 побочных квестов, диалоги, кодекс, интро, концовки |
| audio | `js/audio.js` | процедурная музыка и SFX по §9 |
| title | `js/title.js` (при необходимости `_ktp_work/title-test/`) | титульная сцена по §10 |
| ui | `index.html`, `css/game.css`, `js/ui.js`, `assets/fonts/`, `favicon`, иконки | весь интерфейс по §8; тестовый стенд `_ktp_work/ui-test/` |
| qa | `tests/`, `_ktp_work/qa/` | Playwright/Edge-проверки, скриншоты, баг-репорты; подключается после сборки |

**Правила:** не редактировать чужие файлы без согласования; общие вопросы — через lead; писать в свои write-scope; тестировать свой модуль; не использовать внешние библиотеки/CDN; не коммитить чужие изменения. При конфликте приоритет у контракта и у lead. Сообщения коллегам — через `send_message` с именем агента.

**Definition of Done:** игра открывается по `projects/sector-17/`; новый игрок за 15 секунд понимает управление; можно пройти обучение, убить врагов, собрать артефакт, пережить Выброс, взять заказ, купить/продать, улучшить оружие, пройти основную линию до концовки, сохраниться/загрузиться; нет ошибок в консоли; 60 fps на десктопе; мобильная раскладка работает; скриншоты 1600×900 и 390×844; каталог обновлён; документация и рекламные материалы готовы.

## 12. Тон и тексты (для data/story)

- Обращение к игроку — на «ты», но без панибратства. Сталкеры говорят коротко, по делу, с чёрным юмором. Пример: «Зона не любит героев. Она любит тех, кто умеет считать шаги.»
- Названия: «Рубеж», «Гранит», «Восход», «Тихий-7», «Гелиос-17», «Эхо», «Инверсия», «Выброс», «паства» — не использовать. Бандиты — «Синдикат», военные — «Орден», учёные — «Институт», вольные сталкеры — «Вольные».
- Не называть игру «Сталкер» в текстах; сравнения — только в аналитике.
- Не использовать реальные торговые марки, реальные названия оружия? «ПМ», «АКМ», «СВД», «Сайга» — общеупотребительные обозначения; можно. Лучше с прозвищами: «ПМ "Гроза"», «АКМ "Ветеран"», «СВД "Сова"», «Сайга-12», «Гроза-17» (оригинальный), «Вихрь».
- Реквизит: КПК, детектор «Отклик», болты, «Гелиос-17», «Эхо», «Инверсия», «Выброс», артефакты «Осколок», «Медуза», «Капля», «Душа», «Компас», «Сердце Зоны».
