/* Улов — приложение: маршрутизация, разделы, карточки, планировщик, дневник. */
(function () {
  'use strict';

  const D = window.ULOV_DATA || {};
  const A = window.UlovArt;
  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  const MONTHS_SHORT = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
  const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const GROUPS = ['predator', 'cyprinid', 'salmonid', 'whitefish', 'benthic', 'other'];
  const SEASONS = {
    winter: {
      label: 'Зима', mode: 'Ледовый сезон', heroKicker: 'Зимний выпуск', issue: 'Зимний выпуск',
      posterRight: 'лёд и тишина',
      safetyTitle: 'Лёд не прощает спешки',
      safetyText: 'Минимум для одного — 7 см, но толщина не гарантирует безопасность. В Екатеринбурге выход на лёд — только в оборудованных местах, а выезд на технике вне переправы запрещён.',
      safetyBtn: 'Безопасность на льду'
    },
    summer: {
      label: 'Лето', mode: 'Открытая вода', heroKicker: 'Летний выпуск', issue: 'Летний выпуск',
      posterRight: 'открытая вода',
      safetyTitle: 'Клещи, вода и солнце',
      safetyText: 'Вся Свердловская область — эндемична по клещевому энцефалиту. Светлая закрытая одежда, репеллент, осмотры каждые 1–2 часа. На лодке — спасательный жилет.',
      safetyBtn: 'Безопасность летом'
    }
  };

  /* ============================ Утилиты ============================ */
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(name, cls) { return A.icon(name, cls || ''); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function isoLocal(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseISO(s) {
    const d = new Date(String(s) + 'T12:00:00');
    return isNaN(d.getTime()) ? new Date() : d;
  }
  function fmtDateHuman(iso) {
    const d = parseISO(iso);
    return d.getDate() + ' ' + MONTHS_GEN[d.getMonth()] + ' ' + d.getFullYear();
  }
  function fmtDateShort(iso) {
    const d = parseISO(iso);
    return d.getDate() + ' ' + MONTHS_GEN[d.getMonth()].slice(0, 3) + '.';
  }
  function fmtWeekday(iso) { return WEEKDAYS[parseISO(iso).getDay()]; }
  function defaultPlanDate() {
    const d = new Date();
    const diff = (6 - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + diff);
    return isoLocal(d);
  }
  function readLS(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function writeLS(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* приватный режим */ }
  }
  function removeLS(key) { try { localStorage.removeItem(key); } catch (e) {} }

  const today = new Date();
  const initialSeason = document.documentElement.dataset.season === 'summer' ? 'summer' : 'winter';
  const state = {
    season: initialSeason,
    month: today.getMonth(),
    view: 'home',
    rendered: false,
    fish: { q: '', group: 'all', sort: 'activity' },
    waters: { q: '', type: 'all', direction: 'all', distance: 'all', transport: 'all' },
    gear: { tab: 'baits', bait: 'all', lure: 'all' },
    kitchen: { fish: 'all' },
    rules: { tab: 'rules' },
    planner: null,
    modal: { type: null, id: null, routed: false }
  };
  if (D.months && D.months[state.month] && D.months[state.month].season !== state.season) {
    state.month = state.season === 'winter' ? 0 : 6;
  }
  let favorites = new Set(readLS('ulov:favorites', []));
  let plans = readLS('ulov:plans', []);
  let journal = readLS('ulov:journal', []);
  let checklist = readLS('ulov:checklist', { winter: [], summer: [] });
  if (!Array.isArray(plans)) plans = [];
  if (!Array.isArray(journal)) journal = [];
  if (!checklist || typeof checklist !== 'object') checklist = { winter: [], summer: [] };
  if (!Array.isArray(checklist.winter)) checklist.winter = [];
  if (!Array.isArray(checklist.summer)) checklist.summer = [];

  const modal = $('#modal');
  const modalPanel = $('#modalPanel');
  let toastTimer = null;
  let deferredInstall = null;

  function toast(message) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-visible'); }, 3000);
  }

  /* ============================ Данные и подписи ============================ */
  function seasonLabel(s) { return SEASONS[s || state.season].label; }
  function monthOf(season) { return D.months ? D.months[state.month] : null; }
  function activityAt(fish, monthIdx) { return Math.max(0, Math.min(3, (fish.months && fish.months[monthIdx]) || 0)); }
  function seasonActivity(fish, season) {
    const idx = season === 'winter' ? [11, 0, 1] : [5, 6, 7];
    const arr = fish.months || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    return Math.round(idx.reduce(function (acc, i) { return acc + (arr[i] || 0); }, 0) / 3);
  }
  function actWord(n) { return n >= 3 ? 'высокая' : n === 2 ? 'средняя' : n === 1 ? 'слабая' : 'пауза'; }
  function actBars(n) {
    let s = '<span class="act-bars" aria-hidden="true">';
    for (let i = 1; i <= 3; i++) s += '<i class="' + (i <= n ? 'on' : '') + '"></i>';
    return s + '</span>';
  }
  function actRow(fish) {
    const w = seasonActivity(fish, 'winter');
    const s = seasonActivity(fish, 'summer');
    const cur = state.season;
    return '<div class="act-row">' +
      '<span class="act ' + (cur === 'winter' ? 'is-current' : '') + '">Зима ' + actBars(w) + '</span>' +
      '<span class="act ' + (cur === 'summer' ? 'is-current' : '') + '">Лето ' + actBars(s) + '</span>' +
      '</div>';
  }
  function statusBadge(fish, short) {
    if (!fish || fish.status === 'common') return '';
    const map = {
      redbook: ['badge--red', 'Красная книга'],
      restricted: ['badge--warn', 'Ограничения'],
      rare: ['badge--warn', 'Редкий вид'],
      introduced: ['badge--cool', 'Интродуцент']
    };
    const info = map[fish.status] || ['', fish.status];
    return '<span class="badge ' + info[0] + '">' + (short === false ? info[1] : info[1]) + '</span>';
  }
  function fishName(id) {
    const f = D.speciesIndex && D.speciesIndex[id];
    if (f) return f.name;
    if (id === 'carp') return 'Карп';
    return id || 'Неизвестный вид';
  }
  function waterName(id) {
    const w = D.waterIndex && D.waterIndex[id];
    return w ? w.name : 'Место не указано';
  }
  function findGear(id) {
    let item = (D.baits || []).find(function (b) { return b.id === id; });
    if (item) return item;
    item = (D.lures || []).find(function (l) { return l.id === id; });
    return item || null;
  }
  function findTackle(id) { return (D.tackles || []).find(function (t) { return t.id === id; }) || null; }
  function isFavorite(id) { return favorites.has(id); }

  function seaActBadge(fish, monthIdx) {
    const n = activityAt(fish, monthIdx);
    return 'Активность: ' + actWord(n) + ' (' + n + '/3)';
  }

  function matchGearForFish(fishId, season, kind) {
    const pool = kind === 'lure' ? D.lures : D.baits;
    return pool.filter(function (g) {
      return g.targets && g.targets.indexOf(fishId) !== -1 && g.seasons && g.seasons.indexOf(season) !== -1;
    });
  }
  function fishGearTags(fish, season) {
    const baitNames = matchGearForFish(fish.id, season, 'bait').slice(0, 5).map(function (g) { return g.name; });
    const lureNames = matchGearForFish(fish.id, season, 'lure').slice(0, 5).map(function (g) { return g.name; });
    return '<div class="tags">' + baitNames.concat(lureNames).map(function (n) { return '<span class="tag">' + esc(n) + '</span>'; }).join('') + '</div>';
  }

  /* ============================ Схемы снастей ============================ */
  function rigSvg(kind) {
    const ink = 'var(--ink-soft)';
    const accent = 'var(--accent)';
    const muted = 'var(--muted)';
    const line = 'var(--line-strong)';
    const text = function (x, y, t, anchor) {
      return '<text x="' + x + '" y="' + y + '" text-anchor="' + (anchor || 'start') + '" fill="' + muted + '" font-family="Bahnschrift, Segoe UI, sans-serif" font-size="8.5" letter-spacing=".07em">' + t + '</text>';
    };
    const waves = '<g fill="none" stroke="' + line + '" stroke-width="1.2" stroke-linecap="round" opacity=".8"><path d="M12 168c14-7 28-7 42 0s28 7 42 0 28-7 42 0 28 7 42 0 28-7 42 0 28 7 42 0 28-7 42 0"/><path d="M28 181c14-6 28-6 42 0s28 6 42 0 28-6 42 0 28 6 42 0 28-6 42 0 28 6 42 0 28-6 42 0" opacity=".45"/></g>';
    let inner = '';
    if (kind === 'float') {
      inner = '<path d="M298 22 232 59" stroke="' + ink + '" stroke-width="3.5" stroke-linecap="round"/><path d="M232 59C214 86 216 105 190 111" fill="none" stroke="' + ink + '" stroke-width="1.4"/><path d="M190 111V87" stroke="' + accent + '" stroke-width="2.4"/><path d="M190 87v-19" stroke="' + ink + '" stroke-width="1.5"/><circle cx="190" cy="76" r="5" fill="' + accent + '"/><ellipse cx="190" cy="97" rx="5.5" ry="13" fill="' + accent + '"/><path d="M190 110v28" stroke="' + ink + '" stroke-width="1.2"/><circle cx="190" cy="142" r="3" fill="' + ink + '"/><path d="M190 145v12c0 8 8 10 13 6" fill="none" stroke="' + ink + '" stroke-width="1.5"/><path d="M203 157v7" stroke="' + ink + '" stroke-width="1.3"/>' +
        '<circle cx="190" cy="93" r="1.8" fill="var(--card)"/><path d="M165 111h50" stroke="' + accent + '" stroke-width="1.3"/><path d="M183 60h14" stroke="' + accent + '" stroke-width="1.3"/>' +
        text(151, 64, 'ПОПЛАВОК') + text(160, 132, 'ГРУЗ') + text(217, 148, 'КРЮЧОК');
    } else if (kind === 'bolognese') {
      inner = '<path d="M306 25 208 78" stroke="' + ink + '" stroke-width="3.5" stroke-linecap="round"/><circle cx="268" cy="46" r="9" fill="none" stroke="' + accent + '" stroke-width="2"/><path d="M208 78C178 98 174 120 150 130" fill="none" stroke="' + ink + '" stroke-width="1.3"/><path d="M150 130V91" stroke="' + ink + '" stroke-width="1.5"/><ellipse cx="150" cy="104" rx="5" ry="14" fill="' + accent + '"/><circle cx="150" cy="89" r="4.5" fill="' + accent + '"/><path d="M150 130v31" stroke="' + ink + '" stroke-width="1.2"/><circle cx="150" cy="150" r="2.8" fill="' + ink + '"/><path d="M150 152c0 11 10 13 15 7" fill="none" stroke="' + ink + '" stroke-width="1.4"/><path d="M158 65c18 0 36 6 55-2" fill="none" stroke="' + accent + '" stroke-width="1.3" stroke-dasharray="3 5"/><path d="M159 58 143 71" stroke="' + accent + '" stroke-width="1.4"/><path d="M143 71h14"/>' +
        text(163, 56, 'СНОС ПО ТЕЧЕНИЮ') + text(163, 166, 'ПРОВОДКА С ПРИДЕРЖКОЙ');
    } else if (kind === 'feeder') {
      inner = '<path d="M302 28 198 98" stroke="' + ink + '" stroke-width="3.6" stroke-linecap="round"/><path d="M198 98C170 118 154 136 142 152" fill="none" stroke="' + ink + '" stroke-width="1.4"/><path d="M142 152V116" stroke="' + ink + '" stroke-width="1.5"/><path d="M142 125l10-5v22l-10-5Z" fill="' + accent + '" opacity=".85"/><path d="M142 148v26" stroke="' + ink + '" stroke-width="1.1"/><circle cx="142" cy="160" r="2.8" fill="' + ink + '"/><path d="M142 162c0 12 11 15 17 8" fill="none" stroke="' + ink + '" stroke-width="1.5"/><path d="M154 170l4 8" stroke="' + ink + '" stroke-width="1.3"/>' +
        '<path d="M52 132c15 6 29 6 43 0" fill="none" stroke="' + accent + '" stroke-width="2"/><path d="M176 60l14 8-14 8" fill="none" stroke="' + accent + '" stroke-width="1.4"/>' +
        text(164, 128, 'КОРМУШКА') + text(165, 156, 'ПОВОДОК') + text(30, 123, 'ВЕРШИНКА-СИГНАЛИЗАТОР');
    } else if (kind === 'jig') {
      inner = '<path d="M304 30 208 82" stroke="' + ink + '" stroke-width="3.5" stroke-linecap="round"/><path d="M208 82C184 97 174 116 158 138" fill="none" stroke="' + ink + '" stroke-width="1.2"/><path d="M158 138c0 15 13 23 30 17 11-4 17-13 13-22-4-8-13-5-11 4 2 8-2 13-9 9" fill="' + accent + '"/><circle cx="168" cy="148" r="4.5" fill="' + ink + '"/><path d="M82 146c22-13 42-13 62-2" fill="none" stroke="' + accent + '" stroke-width="1.5" stroke-dasharray="3 4"/><path d="M86 154c18-6 35-7 54-3" fill="none" stroke="' + accent + '" stroke-width="1.5" opacity=".6"/><path d="M72 132c16-12 36-15 57-9" fill="none" stroke="' + muted + '" stroke-width="1.1"/>' +
        text(216, 100, 'СТУПЕНЬКА') + text(34, 141, '2–3 ОБОРОТА · ПАУЗА') + text(57, 180, 'ПРОВЕРКА ДНА');
    } else if (kind === 'spin') {
      inner = '<path d="M301 29 213 81" stroke="' + ink + '" stroke-width="3.4" stroke-linecap="round"/><path d="M213 81C192 96 180 115 164 133" fill="none" stroke="' + ink + '" stroke-width="1.2"/><ellipse cx="166" cy="128" rx="16" ry="6" transform="rotate(-33 166 128)" fill="' + accent + '"/><path d="M176 122l12-6" stroke="' + accent + '" stroke-width="2.2"/><path d="M157 139v11c0 7 8 8 11 3" fill="none" stroke="' + ink + '" stroke-width="1.5"/><path d="M156 131c14 2 25 10 28 23-11-2-22-10-28-23Z" fill="' + ink + '" opacity=".22"/><path d="M74 92c13-10 29-11 42-4 4-5 10-7 16-7-3 6-3 13 0 19-6 0-12-2-16-7-13 7-29 6-42-1Z" fill="' + accent + '" opacity=".75"/>' +
        '<path d="M69 82c-4 8-3 17 3 24M82 78l-9 9M108 84l8-8" fill="none" stroke="' + ink + '" stroke-width="1.3"/>' +
        text(210, 103, 'ПОИСК ХИЩНИКА') + text(33, 68, 'ВЕРТУШКА / ВОБЛЕР / КОЛЕБАЛКА');
    } else if (kind === 'ice_mormysh') {
      inner = '<path d="M52 79 164 79" stroke="var(--line-strong)" stroke-width="7" opacity=".7"/><path d="M58 84h7M80 83h11M126 84h9M150 83h6" stroke="var(--card)" stroke-width="2"/><ellipse cx="198" cy="79" rx="48" ry="10" fill="var(--card)" stroke="' + line + '"/><ellipse cx="198" cy="79" rx="38" ry="6" fill="' + ink + '" opacity=".25"/><path d="M126 24 184 67" stroke="' + accent + '" stroke-width="4" stroke-linecap="round"/><circle cx="128" cy="27" r="8" fill="' + ink + '"/><path d="M184 67C194 88 198 99 198 112" fill="none" stroke="' + ink + '" stroke-width="1.2"/><circle cx="198" cy="116" r="6" fill="' + accent + '"/><path d="M198 122v16c0 9 8 13 15 8" fill="none" stroke="' + ink + '" stroke-width="1.5"/><path d="M211 141l4 8" stroke="' + ink + '" stroke-width="1.3"/><path d="M187 108c14-6 26-4 38 1" fill="none" stroke="' + accent + '" stroke-width="1.4" stroke-dasharray="2 3"/>' +
        text(24, 67, 'ЛЁД') + text(208, 93, 'ЛУНКА') + text(152, 154, 'МОРМЫШКА + МОТЫЛЬ') + text(216, 40, 'КИВОК');
    } else if (kind === 'ice_balance') {
      inner = '<path d="M52 79 164 79" stroke="var(--line-strong)" stroke-width="7" opacity=".7"/><ellipse cx="198" cy="79" rx="48" ry="10" fill="var(--card)" stroke="' + line + '"/><ellipse cx="198" cy="79" rx="38" ry="6" fill="' + ink + '" opacity=".25"/><path d="M126 24 184 67" stroke="' + accent + '" stroke-width="4" stroke-linecap="round"/><circle cx="128" cy="27" r="8" fill="' + ink + '"/><path d="M184 67C195 90 198 102 198 112" fill="none" stroke="' + ink + '" stroke-width="1.2"/><path d="M198 112c-12 13-13 27 0 38 13-5 15-20 0-38Z" fill="' + accent + '"/><path d="M198 112v42" stroke="' + ink + '" stroke-width="1.2"/><path d="M190 150c5 6 11 6 16 0" fill="none" stroke="' + ink + '" stroke-width="3"/><path d="M190 160l8 10 8-10" fill="none" stroke="' + ink + '" stroke-width="1.6"/><path d="M224 122c7 11 7 21 0 32M174 126c-6 8-6 17 0 25" fill="none" stroke="' + accent + '" stroke-width="1.3" stroke-dasharray="3 4"/>' +
        text(24, 67, 'ЛЁД') + text(156, 178, 'ПОДБРОС · ПАУЗА · ГОРИЗОНТАЛЬНО') + text(217, 38, 'КИВОК');
    } else if (kind === 'zherlitsa') {
      inner = '<path d="M108 153 150 52 196 156" fill="none" stroke="' + ink + '" stroke-width="3" stroke-linecap="round"/><path d="M150 52V28" stroke="' + ink + '" stroke-width="2"/><path d="M150 28l31 6-31 8Z" fill="' + accent + '"/><circle cx="150" cy="56" r="7" fill="none" stroke="' + accent + '" stroke-width="2"/><path d="M150 62C182 88 200 104 213 133" fill="none" stroke="' + ink + '" stroke-width="1.3"/><ellipse cx="216" cy="168" rx="32" ry="8" fill="var(--card)" stroke="' + line + '"/><ellipse cx="216" cy="168" rx="24" ry="5" fill="' + ink + '" opacity=".2"/><path d="M213 133v27" stroke="' + ink + '" stroke-width="1.1"/><path d="M213 148c-8 2-12 7-12 13 7 0 12-4 12-13Z" fill="' + accent + '"/><path d="M213 146c8-4 16-3 22 2-7 4-15 4-22 0Z" fill="' + accent + '" opacity=".7"/><path d="M213 138l5 7-5 6-5-6Z" fill="' + ink + '"/>' +
        text(166, 22, 'ФЛАЖОК-СИГНАЛИЗАТОР') + text(26, 184, 'ЖИВЕЦ 4–8 СМ · ПРОВЕРЯТЬ КАЖДЫЕ 1–2 ЧАСА') + text(57, 156, 'СТОЙКА');
    } else if (kind === 'donka') {
      inner = '<path d="M18 154c24-13 43-11 62 0s39 11 61 0 38-11 59 0 38 11 59 0 36-11 52-2" fill="none" stroke="' + line + '" stroke-width="1.2"/><path d="M254 47 144 105" stroke="' + ink + '" stroke-width="3.5" stroke-linecap="round"/><path d="M144 105 100 121" stroke="' + ink + '" stroke-width="1.8"/><circle cx="98" cy="127" r="9" fill="' + accent + '" opacity=".9"/><path d="M94 134c16 4 26 12 30 25" fill="none" stroke="' + accent + '" stroke-width="1.4" stroke-dasharray="3 4"/><path d="M54 153h15" stroke="' + ink + '" stroke-width="3"/><path d="M104 115c31 14 54 29 62 47" fill="none" stroke="' + ink + '" stroke-width="1.2"/><circle cx="166" cy="166" r="4" fill="' + ink + '"/><ellipse cx="184" cy="172" rx="12" ry="5" fill="' + accent + '" opacity=".7"/><path d="M184 172c8 0 15 2 20 6" fill="none" stroke="' + ink + '" stroke-width="1.3"/>' +
        text(27, 144, 'БЕРЕГ') + text(198, 58, 'КОЛОКОЛЬЧИК / ФЛАЖОК') + text(120, 195, 'ГРУЗИЛО · ПОВОДОК · ПЕЧЕНЬ / ЧЕРВЬ');
    } else {
      inner = '<path d="M304 27 182 78" stroke="' + ink + '" stroke-width="3.4" stroke-linecap="round"/><circle cx="261" cy="44" r="10" fill="none" stroke="' + accent + '" stroke-width="2"/><path d="M182 78C150 100 129 123 108 144" fill="none" stroke="' + accent + '" stroke-width="1.7"/><path d="M108 144c-8 12-6 21 4 29M114 146c8 10 9 19 4 28M128 138c13 6 16 17 10 27" fill="none" stroke="' + accent + '" stroke-width="1.5" opacity=".75"/><path d="M138 165c14-7 27-6 37 4-11 7-26 5-37-4Z" fill="' + ink + '" opacity=".55"/><path d="M168 168h12" stroke="' + accent + '" stroke-width="2"/>' +
        text(27, 186, 'ЗАБРОС ВЫШЕ РЫБЫ · СВОБОДНЫЙ ДРЕЙФ МУХИ') + text(156, 128, 'НИМФА У ДНА') + text(242, 27, 'ШНУР');
    }
    return '<svg viewBox="0 0 320 210" role="img" aria-label="Схема оснастки">' + waves + inner + '</svg>';
  }

  /* ============================ Главная ============================ */
  function heroFish(season) { return season === 'winter' ? 'perch' : 'pike'; }
  function heroLede() {
    const n = D.species.length, w = D.waters.length;
    return state.season === 'winter'
      ? 'Лёд меняет всё: стоянки рыбы, игру приманки и темп ловли. <b>' + n + ' видов, ' + w + ' водоёма</b>, наживки, снасти, обработка улова и проверенные правила — в одном карманном справочнике для Среднего Урала.'
      : 'От первой проводки до ухи на берегу: <b>' + n + ' видов рыб, ' + w + ' водоёма</b>, наживки, снасти, сезонный календарь, обработка улова и правила — в одном карманном справочнике для Среднего Урала.';
  }
  function renderHome() {
    const season = state.season;
    const sm = SEASONS[season];
    const meta = D.months[state.month];
    const heroId = heroFish(season);
    const heroFishObj = D.speciesIndex[heroId];
    const heroAct = activityAt(heroFishObj, state.month);
    const topFish = (meta.fishIds || []).map(function (id) { return D.speciesIndex[id]; }).filter(Boolean).slice(0, 3);
    const recipe = D.recipes.find(function (r) { return r.id === (season === 'winter' ? 'ukha' : 'bream-foil'); }) || D.recipes[0];
    const n = D.species.length, w = D.waters.length;
    const seaLede = season === 'winter'
      ? 'Минимум для одного — 7 см, но толщина не гарантирует безопасность. В Екатеринбурге выход на лёд — только в оборудованных местах, выезд на технике вне переправы запрещён.'
      : 'Вся Свердловская область эндемична по клещевому энцефалиту. Светлая закрытая одежда, репеллент и осмотры каждые 1–2 часа. На лодке — спасательный жилет.';
    return '' +
      '<section class="hero">' +
        '<div class="hero-copy">' +
          '<div class="hero-kicker">Полевой атлас <span class="dot">·</span> Свердловская область <span class="dot">·</span> ' + (season === 'winter' ? 'зимний выпуск' : 'летний выпуск') + '</div>' +
          '<h1 class="hero-title">Улов начинается <em>со знания.</em></h1>' +
          '<p class="hero-lede">' + heroLede() + '</p>' +
          '<div class="hero-actions">' +
            '<button type="button" class="btn btn-primary btn-lg" data-open-planner>Собрать рыбалку ' + icon('arrow-right') + '</button>' +
            '<a class="btn btn-line btn-lg" href="#fish">Открыть атлас рыб ' + icon('arrow-up-right') + '</a>' +
          '</div>' +
          '<div class="hero-meta">' +
            '<div class="hero-meta-item"><b>' + n + '</b><span>видов в атласе</span></div>' +
            '<div class="hero-meta-item"><b>' + w + '</b><span>водоёмов</span></div>' +
            '<div class="hero-meta-item"><b>' + (D.baits.length + D.lures.length) + '</b><span>наживок и приманок</span></div>' +
            '<div class="hero-meta-item"><b>' + D.months.length + '</b><span>месяцев в календаре</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="hero-visual">' +
          '<div class="hero-poster">' +
            A.heroArt(season) +
            '<span class="poster-label">Полевой атлас · Урал</span>' +
            '<span class="poster-issue">' + sm.issue + '</span>' +
            '<span class="poster-vertical">Средний Урал · 2026</span>' +
            '<div class="poster-caption"><span>56°50′ с. ш. · 60°39′ в. д.</span><span>' + sm.posterRight + '</span></div>' +
          '</div>' +
          '<button type="button" class="hero-float" data-fish="' + heroId + '" aria-label="Открыть карточку: ' + esc(heroFishObj.name) + '">' +
            '<span class="hero-float-art">' + A.fish(heroFishObj.art) + '</span>' +
            '<span class="hero-float-copy"><span class="hero-float-kicker">Герой сезона</span><span class="hero-float-name">' + esc(heroFishObj.name) + '</span><span class="hero-float-meta">' + actWord(heroAct) + ' · ' + esc(meta.name.toLowerCase()) + '</span></span>' +
            '<span class="hero-float-arrow">' + icon('arrow-up-right') + '</span>' +
          '</button>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="section-head"><div><span class="eyebrow">С чего начать</span><h2>Четыре вопроса — <em>один ответ</em></h2><p>Не нужно читать всё подряд. Начните с того, что важно прямо сейчас: кого ловить, куда ехать, что поставить или что приготовить.</p></div><a class="section-link" href="#fish">Весь атлас ' + icon('arrow-right') + '</a></div>' +
        '<div class="route-grid">' +
          '<a class="route-card route-card--invert" href="#fish"><div class="route-top"><span class="route-num">01 / ЦЕЛЬ</span><span class="route-icon">' + icon('fish') + '</span></div><h3>Кого ловить?</h3><p class="route-desc">24 карточки: повадки, места, наживки, тактика зимой и летом, вкус и обработка.</p><span class="route-arrow">' + icon('arrow-right') + '</span></a>' +
          '<a class="route-card" href="#waters"><div class="route-top"><span class="route-num">02 / МЕСТО</span><span class="route-icon">' + icon('pin') + '</span></div><h3>Куда поехать?</h3><p class="route-desc">24 водоёма области: направление, доступ, рыба, ледовая обстановка и ограничения.</p><span class="route-arrow">' + icon('arrow-right') + '</span></a>' +
          '<a class="route-card route-card--accent" href="#gear"><div class="route-top"><span class="route-num">03 / СНАСТЬ</span><span class="route-icon">' + icon('hook') + '</span></div><h3>Что поставить?</h3><p class="route-desc">Наживки, приманки, прикормка и десять снастей — от поплавка до жерлицы.</p><span class="route-arrow">' + icon('arrow-right') + '</span></a>' +
          '<a class="route-card" href="#kitchen"><div class="route-top"><span class="route-num">04 / УЛОВ</span><span class="route-icon">' + icon('pot') + '</span></div><h3>Что приготовить?</h3><p class="route-desc">Обработка, безопасное хранение, вкус рыбы и семь проверенных рецептов.</p><span class="route-arrow">' + icon('arrow-right') + '</span></a>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="section-head"><div><span class="eyebrow">Сезон в фокусе</span><h2>' + monthOf(season).name + ': <em>что делать сейчас</em></h2><p>Короткая сводка по текущему месяцу. Она меняется вместе с сезоном — переключите зиму и лето в шапке.</p></div><a class="section-link" href="#season">Календарь на год ' + icon('arrow-right') + '</a></div>' +
        '<div class="season-focus">' +
          '<article class="month-feature" data-ghost="' + pad2(state.month + 1) + '">' +
            '<div class="month-feature-top"><span class="eyebrow eyebrow--light">Сейчас на воде</span><span class="month-feature-badge">' + meta.name + ' · ' + (season === 'winter' ? 'лёд' : 'открытая вода') + '</span></div>' +
            '<h3>' + meta.headline + '</h3>' +
            '<p class="month-feature-summary">' + esc(meta.summary) + '</p>' +
            '<ul class="month-points">' + meta.tips.slice(0, 2).map(function (tip, i) { return '<li><span class="num">0' + (i + 1) + '</span><span>' + esc(tip) + '</span></li>'; }).join('') + '</ul>' +
            '<div class="month-feature-foot"><a class="btn btn-light btn-sm" href="#season">Весь календарь ' + icon('arrow-right') + '</a><button type="button" class="btn btn-outline-light btn-sm" data-open-planner>Собрать рыбалку</button></div>' +
          '</article>' +
          '<div class="season-side">' +
            '<div class="side-panel">' +
              '<div class="side-panel-head"><span class="side-panel-title">' + icon('target') + ' Кто активен в ' + meta.name.toLowerCase() + '</span><a class="side-panel-link" href="#fish">Все виды ' + icon('arrow-right') + '</a></div>' +
              '<div class="mini-fish-list">' + topFish.map(function (f) {
                return '<button type="button" class="mini-fish" data-fish="' + f.id + '"><span class="mini-fish-art">' + A.fish(f.art) + '</span><span class="mini-fish-copy"><span class="mini-fish-name">' + esc(f.name) + '</span><span class="mini-fish-latin">' + esc(f.latin) + '</span></span><span class="mini-fish-act">' + actBars(activityAt(f, state.month)) + '</span></button>';
              }).join('') + '</div>' +
            '</div>' +
            '<div class="side-panel side-panel--tip">' +
              '<div class="side-panel-head"><span class="side-panel-title">' + icon('alert') + ' Осторожно в этом месяце</span><a class="side-panel-link" href="#rules">Правила ' + icon('arrow-right') + '</a></div>' +
              '<div class="side-tip-body"><span class="side-tip-icon">' + icon('shield') + '</span><div><div class="side-tip-title">' + esc((meta.caution.split(/(?<=[.!?])\s+/)[0] || meta.caution).replace(/[.!?]$/, '')) + '</div><p class="side-tip-text">' + esc(meta.caution.split(/(?<=[.!?])\s+/).slice(1).join(' ') || meta.caution) + '</p></div></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="section-head"><div><span class="eyebrow">Кухня · рецепт сезона</span><h2>Улов — это ещё и <em>вкус</em></h2><p>Что приготовить из свежей рыбы, как её безопасно обработать и чем вкус одного вида отличается от другого.</p></div><a class="section-link" href="#kitchen">Кухня и рецепты ' + icon('arrow-right') + '</a></div>' +
        '<div class="feature-band">' +
          '<div class="feature-art">' + A.dishGlyph(recipe.dish) + '</div>' +
          '<div class="feature-copy"><span class="eyebrow">' + esc(recipe.role) + ' · ' + esc(recipe.fishLabel) + '</span><h3>' + esc(recipe.title) + '</h3><p>' + esc(recipe.subtitle) + '</p><div class="feature-meta"><span class="pill">' + icon('clock') + ' ' + esc(recipe.time) + '</span><span class="pill">' + icon('pot') + ' ' + esc(recipe.servings) + '</span><span class="pill">' + icon('flame') + ' ' + esc(recipe.difficulty) + '</span></div><a class="btn btn-primary" href="#kitchen">Все рецепты и обработка ' + icon('arrow-right') + '</a></div>' +
        '</div>' +
        '<div class="safety-band" style="margin-top:18px">' +
          '<span class="safety-band-icon">' + icon(season === 'winter' ? 'snow' : 'alert') + '</span>' +
          '<div class="safety-band-copy"><div class="safety-band-title">' + esc(sm.safetyTitle) + '</div><div class="safety-band-text">' + esc(seaLede) + '</div></div>' +
          '<button type="button" class="btn btn-line btn-sm" data-open-rules-tab="safety">' + esc(sm.safetyBtn) + ' ' + icon('arrow-right') + '</button>' +
        '</div>' +
      '</section>' +

      '<div class="cta-band">' +
        '<div class="cta-band-copy"><span class="eyebrow eyebrow--light">Планировщик</span><h2>Не знаете, с чего начать? <em>Соберём рыбалку вместе.</em></h2><p>Три коротких вопроса — и у вас готовый план: цель, место, время, снасть, наживка, тактика и список того, что взять. Можно сохранить в дневник и распечатать.</p></div>' +
        '<div class="cta-band-actions"><button type="button" class="btn btn-light btn-lg" data-open-planner>Собрать рыбалку ' + icon('arrow-right') + '</button><a class="btn btn-outline-light btn-lg" href="#journal">Мой дневник ' + icon('notebook') + '</a></div>' +
      '</div>';
  }

  /* ============================ Атлас рыб ============================ */
  function renderFishView() {
    const counts = {};
    GROUPS.forEach(function (g) { counts[g] = D.species.filter(function (f) { return f.group === g; }).length; });
    return '' +
      '<section class="view-head"><div class="view-head-copy"><span class="eyebrow">Раздел 01 · ихтиология</span><h1 class="view-title">Атлас рыб <em>Среднего Урала</em></h1><p class="view-lede">Кого искать, где стоять, на что ловить и что получится на ужин. Карточки собраны по видам, которые реально встречаются в Свердловской области. Отдельно отмечены <b>охраняемые и ограниченные к вылову</b> виды — их не стоит путать с обычной добычей.</p></div><div class="view-aside"><span class="view-aside-num">' + D.species.length + '</span><span class="view-aside-label">видов в атласе<br>зима и лето</span></div></section>' +
      '<div class="toolbar" role="search">' +
        '<label class="search-field">' + icon('search') + '<input id="fishSearch" type="search" placeholder="Поиск: щука, налим, «красная книга»…" value="' + esc(state.fish.q) + '" autocomplete="off" aria-label="Поиск по рыбам"></label>' +
        '<div class="chips" role="group" aria-label="Группы рыб">' +
          '<button type="button" class="chip ' + (state.fish.group === 'all' ? 'is-active' : '') + '" data-fish-group="all">Все <span class="count">' + D.species.length + '</span></button>' +
          GROUPS.map(function (g) { return '<button type="button" class="chip ' + (state.fish.group === g ? 'is-active' : '') + '" data-fish-group="' + g + '">' + esc(D.groupLabels[g]) + ' <span class="count">' + counts[g] + '</span></button>'; }).join('') +
        '</div>' +
        '<span class="select-wrap"><select id="fishSort" aria-label="Сортировка рыб">' +
          '<option value="activity"' + (state.fish.sort === 'activity' ? ' selected' : '') + '>По активности в сезоне</option>' +
          '<option value="alphabet"' + (state.fish.sort === 'alphabet' ? ' selected' : '') + '>По алфавиту</option>' +
          '<option value="winter"' + (state.fish.sort === 'winter' ? ' selected' : '') + '>Сначала зимние</option>' +
          '<option value="summer"' + (state.fish.sort === 'summer' ? ' selected' : '') + '>Сначала летние</option>' +
        '</select></span>' +
      '</div>' +
      '<div class="result-line"><span id="fishCount"></span><span class="result-hint">' + icon('spark') + ' Нажмите на карточку — откроется полный разбор вида</span></div>' +
      '<div class="fish-grid" id="fishGrid"></div>';
  }

  function filteredFish() {
    const q = (state.fish.q || '').trim().toLowerCase();
    const list = D.species.filter(function (f) {
      if (state.fish.group !== 'all' && f.group !== state.fish.group) return false;
      if (!q) return true;
      const hay = [f.name, f.fullName, f.latin, f.family, f.tagline, f.intro, D.groupLabels[f.group], f.status === 'redbook' ? 'красная книга' : '', f.protected ? 'охрана' : ''].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    const sort = state.fish.sort;
    return list.slice().sort(function (a, b) {
      if (sort === 'alphabet') return a.name.localeCompare(b.name, 'ru');
      if (sort === 'winter') return seasonActivity(b, 'winter') - seasonActivity(a, 'winter') || D.species.indexOf(a) - D.species.indexOf(b);
      if (sort === 'summer') return seasonActivity(b, 'summer') - seasonActivity(a, 'summer') || D.species.indexOf(a) - D.species.indexOf(b);
      return (activityAt(b, state.month) - activityAt(a, state.month)) || (seasonActivity(b, state.season) - seasonActivity(a, state.season)) || D.species.indexOf(a) - D.species.indexOf(b);
    });
  }

  function fishCard(f) {
    const idx = D.species.indexOf(f) + 1;
    const fav = isFavorite(f.id);
    return '<article class="fish-card" data-fish="' + f.id + '" data-group="' + f.group + '"' + (f.variant ? ' data-variant="' + f.variant + '"' : '') + '>' +
      '<div class="fish-plate">' +
        '<span class="fish-index">' + pad2(idx) + ' / ' + esc(D.groupLabels[f.group]) + '</span>' +
        '<span class="fish-plate-badges">' + statusBadge(f) + '</span>' +
        A.fish(f.art) +
      '</div>' +
      '<div class="fish-body">' +
        '<div class="fish-title-row"><div class="fish-name-wrap"><h3 class="fish-title"><a href="#fish/' + f.id + '">' + esc(f.name) + '</a></h3><span class="fish-latin">' + esc(f.latin) + '</span></div>' +
          '<button type="button" class="fav-btn ' + (fav ? 'is-active' : '') + '" data-action="toggle-favorite" data-fav-id="' + f.id + '" aria-label="' + (fav ? 'Убрать из избранного' : 'В избранное') + '" aria-pressed="' + (fav ? 'true' : 'false') + '">' + icon('bookmark') + '</button>' +
        '</div>' +
        '<p class="fish-tagline">' + esc(f.tagline) + '</p>' +
        actRow(f) +
        '<div class="fish-foot"><span class="fish-group-label">' + (f.protected ? 'Охрана / ограничения' : f.status === 'rare' ? 'Редкий вид' : f.status === 'introduced' ? 'Интродуцент' : 'Обычный вид') + '</span><span class="fish-more">Подробнее ' + icon('arrow-right') + '</span></div>' +
      '</div>' +
    '</article>';
  }

  function renderFishGrid() {
    const grid = $('#fishGrid');
    if (!grid) return;
    const list = filteredFish();
    const count = $('#fishCount');
    if (count) count.innerHTML = 'Найдено <b>' + list.length + '</b> ' + plural(list.length, ['вид', 'вида', 'видов']) + ' · сезон: ' + seasonLabel();
    grid.innerHTML = list.length ? list.map(fishCard).join('') : '<div class="empty-state" style="grid-column:1/-1"><div class="empty-state-icon">' + icon('search') + '</div><h3>Ничего не нашлось</h3><p>Попробуйте другое название или сбросьте фильтр группы. Например, «щука», «карповые» или «красная книга».</p><button type="button" class="btn btn-line" data-action="reset-fish-filters">Сбросить поиск</button></div>';
  }

  /* ============================ Водоёмы ============================ */
  function filteredWaters() {
    const q = (state.waters.q || '').trim().toLowerCase();
    const list = D.waters.filter(function (w) {
      if (state.waters.type !== 'all' && w.type !== state.waters.type) return false;
      if (state.waters.direction !== 'all' && w.direction !== state.waters.direction) return false;
      if (state.waters.transport !== 'all' && (w.transport || []).indexOf(state.waters.transport) === -1) return false;
      if (state.waters.distance !== 'all') {
        const d = w.distanceKm;
        if (state.waters.distance === 'near' && d > 35) return false;
        if (state.waters.distance === 'mid' && (d <= 35 || d > 90)) return false;
        if (state.waters.distance === 'far' && (d <= 90 || d > 180)) return false;
        if (state.waters.distance === 'xfar' && d <= 180) return false;
      }
      if (!q) return true;
      const fishHay = (w.fish || []).map(fishName).join(' ');
      return [w.name, w.fullName, w.direction, w.typeLabel, w.region, w.winter, w.summer, w.features, w.access, w.restrictions, fishHay].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    return list.slice().sort(function (a, b) { return (a.distanceKm || 0) - (b.distanceKm || 0) || a.name.localeCompare(b.name, 'ru'); });
  }
  function waterTypeIcon(t) { return t === 'river' ? 'route' : t === 'lake' ? 'drop' : t === 'pond' ? 'leaf' : 'layers'; }

  function renderWatersView() {
    const dirs = Array.from(new Set(D.waters.map(function (w) { return w.direction; })));
    return '' +
      '<section class="view-head"><div class="view-head-copy"><span class="eyebrow">Раздел 02 · география</span><h1 class="view-title">Куда поехать <em>за рыбой</em></h1><p class="view-lede">Двадцать четыре водоёма Свердловской области и ближайших окрестностей: городские пруды, водохранилища, лесные озёра и реки. Расстояния и время — <b>ориентировочные</b>, от центра Екатеринбурга; проверяйте дорогу и ледовую обстановку перед выездом.</p></div><div class="view-aside"><span class="view-aside-num">' + D.waters.length + '</span><span class="view-aside-label">водоёмов<br>от города и дальше</span></div></section>' +
      '<div class="toolbar" role="search">' +
        '<label class="search-field">' + icon('search') + '<input id="waterSearch" type="search" placeholder="Поиск: Белоярское, щука, Чусовая…" value="' + esc(state.waters.q) + '" autocomplete="off" aria-label="Поиск по водоёмам"></label>' +
        '<span class="select-wrap"><select id="waterType" aria-label="Тип водоёма"><option value="all">Все типы</option><option value="reservoir"' + (state.waters.type === 'reservoir' ? ' selected' : '') + '>Водохранилища</option><option value="lake"' + (state.waters.type === 'lake' ? ' selected' : '') + '>Озёра</option><option value="river"' + (state.waters.type === 'river' ? ' selected' : '') + '>Реки</option></select></span>' +
        '<span class="select-wrap"><select id="waterDirection" aria-label="Направление"><option value="all">Все направления</option>' + dirs.map(function (d) { return '<option value="' + esc(d) + '"' + (state.waters.direction === d ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') + '</select></span>' +
        '<span class="select-wrap"><select id="waterDistance" aria-label="Расстояние"><option value="all">Любое расстояние</option><option value="near"' + (state.waters.distance === 'near' ? ' selected' : '') + '>До 35 км</option><option value="mid"' + (state.waters.distance === 'mid' ? ' selected' : '') + '>35–90 км</option><option value="far"' + (state.waters.distance === 'far' ? ' selected' : '') + '>90–180 км</option><option value="xfar"' + (state.waters.distance === 'xfar' ? ' selected' : '') + '>Дальше 180 км</option></select></span>' +
        '<span class="select-wrap"><select id="waterTransport" aria-label="Транспорт"><option value="all">Любой транспорт</option><option value="car"' + (state.waters.transport === 'car' ? ' selected' : '') + '>На машине</option><option value="transit"' + (state.waters.transport === 'transit' ? ' selected' : '') + '>Автобус</option><option value="rail"' + (state.waters.transport === 'rail' ? ' selected' : '') + '>Электричка</option><option value="foot"' + (state.waters.transport === 'foot' ? ' selected' : '') + '>Пешком</option></select></span>' +
      '</div>' +
      '<div class="map-panel">' +
        '<div class="map-head"><div><div class="map-title">Карта-схема: куда ехать из Екатеринбурга</div><div class="map-sub">Направление и примерная удалённость. Точки — районы водоёмов, не парковки и не точки входа.</div></div><div class="map-legend"><span><i class="map-legend-dot"></i>водоём</span><span><i class="map-legend-dot" style="background:var(--ink-soft)"></i>Екатеринбург</span></div></div>' +
        '<div class="map-wrap" id="watersMap"></div>' +
        '<div class="map-foot"><span>' + icon('info') + ' Схема, не для навигации. Расстояния и время ориентировочные; перед выездом проверяйте дорогу, лёд и знаки.</span><span>Ближе всего: ' + ['verkh-iset', 'nizhne-iset', 'shartash', 'iset'].map(function (id) { return '<button type="button" class="link-btn" data-water="' + id + '" style="font-size:11px;font-weight:500">' + esc(waterName(id)) + '</button>'; }).join(' · ') + '</span></div>' +
      '</div>' +
      '<div class="result-line"><span id="waterCount"></span><span class="result-hint">' + icon('shield') + ' Красные флаги — в карточках: лёд, ООПТ, рыбхозы и запреты</span></div>' +
      '<div class="water-list" id="waterGrid"></div>';
  }

  function renderWatersMap(list) {
    const el = $('#watersMap');
    if (!el) return;
    const center = { x: 450, y: 262 };
    const R = 200;
    const maxKm = 230;
    const pts = list.filter(function (w) { return w.distanceKm <= maxKm && typeof w.lat === 'number' && typeof w.lng === 'number'; });
    const lat0 = 56.8389, lng0 = 60.6057;
    const kmLng = 61.0, kmLat = 111.0;
    let svg = '<svg class="geo-map" viewBox="0 0 900 530" role="img" aria-label="Карта-схема водоёмов вокруг Екатеринбурга">';
    // Сетка-кольца
    [25, 50, 100, 150, 200].forEach(function (km) {
      const r = km / maxKm * R;
      svg += '<circle class="map-ring" cx="' + center.x + '" cy="' + center.y + '" r="' + r.toFixed(1) + '"/>';
      svg += '<text class="map-ring-label" x="' + (center.x + r * 0.71 + 5) + '" y="' + (center.y - r * 0.71 - 4) + '">' + km + ' км</text>';
    });
    // Оси
    svg += '<g class="map-axis"><text x="450" y="34" text-anchor="middle">С · СЕВЕР</text><text x="450" y="512" text-anchor="middle">ЮГ</text><text x="872" y="266" text-anchor="middle">В</text><text x="26" y="266" text-anchor="middle">З</text></g>';
    svg += '<line class="map-grid-line" x1="450" y1="52" x2="450" y2="492"/><line class="map-grid-line" x1="72" y1="262" x2="836" y2="262"/>';
    // Город
    svg += '<circle class="map-city-halo" cx="' + center.x + '" cy="' + center.y + '" r="20"/><circle class="map-city-dot" cx="' + center.x + '" cy="' + center.y + '" r="6"/><text class="map-city-label" x="' + (center.x + 12) + '" y="' + (center.y + 17) + '">ЕКАТЕРИНБУРГ</text>';
    // Точки
    const placed = [];
    pts.forEach(function (w) {
      let dx = (w.lng - lng0) * kmLng;
      let dy = (w.lat - lat0) * kmLat;
      const km = Math.sqrt(dx * dx + dy * dy);
      const dist = w.distanceKm || km;
      // если координата даёт вылет за схему, используем расстояние/азимут
      let scale = R / maxKm;
      if (km > maxKm) {
        const a = Math.atan2(dy, dx);
        dx = Math.cos(a) * dist; dy = Math.sin(a) * dist;
      }
      let x = center.x + dx * scale;
      let y = center.y - dy * scale;
      // небольшой сдвиг для читаемости подписей
      let anchor = x >= center.x ? 'start' : 'end';
      let tx = x + (anchor === 'start' ? 11 : -11);
      let ty = y + 3;
      // проверка пересечения подписей
      let tries = 0;
      while (placed.some(function (p) { return Math.abs(p.x - tx) < 64 && Math.abs(p.y - ty) < 12; }) && tries < 6) {
        ty += (tries % 2 === 0 ? 1 : -1) * (tries + 1) * 9;
        tries++;
      }
      placed.push({ x: tx, y: ty });
      let label = w.name;
      if (w.direction === 'Екатеринбург') label = '';
      svg += '<g class="map-point" data-water="' + w.id + '" tabindex="0" role="button" aria-label="' + esc(w.name) + '">' +
        '<title>' + esc(w.name) + ' · ≈ ' + w.distanceKm + ' км</title>' +
        '<circle class="map-pin-halo" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="14"/>' +
        '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (w.featured ? 5.5 : 4.5) + '"/>' +
        (label ? '<text x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" text-anchor="' + anchor + '">' + esc(label) + '</text>' : '') +
      '</g>';
    });
    if (!pts.length) svg += '<text x="450" y="330" text-anchor="middle" fill="var(--muted)" font-size="14">По этим фильтрам водоёмов на схеме нет. Измените фильтры или посмотрите список ниже.</text>';
    svg += '</svg>';
    el.innerHTML = svg;
  }

  function waterCard(w) {
    const fish = (w.fish || []).slice(0, 5);
    const extra = Math.max(0, (w.fish || []).length - fish.length);
    const caution = w.caution ? '<span class="badge badge--warn">' + icon('alert') + ' ' + esc(w.caution) + '</span>' : '';
    return '<article class="water-card" data-water="' + w.id + '">' +
      '<div class="water-top"><div class="water-heading"><div class="water-kicker">' + icon(waterTypeIcon(w.type)) + ' ' + esc(w.typeLabel) + ' · ' + esc(w.direction) + '</div><h3 class="water-name"><a href="#waters/' + w.id + '">' + esc(w.name) + '</a></h3></div><div class="water-dist"><b>≈ ' + w.distanceKm + ' км</b><span>' + esc(w.timeLabel || 'ориентировочно') + '</span></div></div>' +
      '<p class="water-desc">' + esc((state.season === 'winter' ? w.winter : w.summer).split(/(?<=[.!?])\s+/).slice(0, 2).join(' ')) + '</p>' +
      '<div class="water-fish">' + fish.map(function (id) { return '<button type="button" class="fish-chip" data-fish="' + id + '">' + esc(fishName(id)) + '</button>'; }).join('') + (extra ? '<span class="fish-chip">+' + extra + '</span>' : '') + '</div>' +
      (caution ? '<div>' + caution + '</div>' : '') +
      '<div class="water-foot"><div class="water-season-tags"><span class="pill">' + icon('car') + ' ' + esc(w.accessNote || (w.transport && w.transport.indexOf('car') !== -1 ? 'на машине' : 'доступ уточняйте')) + '</span></div><span class="water-more">Открыть ' + icon('arrow-right') + '</span></div>' +
    '</article>';
  }

  function renderWatersResults() {
    const grid = $('#waterGrid');
    if (!grid) return;
    const list = filteredWaters();
    const count = $('#waterCount');
    if (count) count.innerHTML = 'Найдено <b>' + list.length + '</b> ' + plural(list.length, ['водоём', 'водоёма', 'водоёмов']) + ' · ' + seasonLabel().toLowerCase() + ' · сортировка по удалённости';
    renderWatersMap(list);
    grid.innerHTML = list.length ? list.map(waterCard).join('') : '<div class="empty-state" style="grid-column:1/-1"><div class="empty-state-icon">' + icon('map') + '</div><h3>Водоёмы не найдены</h3><p>Попробуйте изменить направление, расстояние или строку поиска. Например, «Белоярское», «река» или «щука».</p><button type="button" class="btn btn-line" data-action="reset-water-filters">Сбросить фильтры</button></div>';
  }

  /* ============================ Снасти и наживки ============================ */
  function renderGearView() {
    const tab = state.gear.tab;
    let body = '';
    if (tab === 'baits') {
      const kinds = [['all', 'Все'], ['animal', 'Животные'], ['plant', 'Растительные'], ['groundbait', 'Прикормка']];
      const counts = { all: D.baits.length, animal: D.baits.filter(function (b) { return b.kind === 'animal'; }).length, plant: D.baits.filter(function (b) { return b.kind === 'plant'; }).length, groundbait: D.baits.filter(function (b) { return b.kind === 'groundbait'; }).length };
      const list = D.baits.filter(function (b) { return state.gear.bait === 'all' || b.kind === state.gear.bait; }).slice().sort(function (a, b) {
        const ac = a.seasons.indexOf(state.season) !== -1 ? 0 : 1;
        const bc = b.seasons.indexOf(state.season) !== -1 ? 0 : 1;
        return ac - bc || a.name.localeCompare(b.name, 'ru');
      });
      body = '<div class="gear-note">' + icon('info') + '<div><b>Сезон: ' + seasonLabel().toLowerCase() + '.</b> Сейчас в приоритете — ' + (state.season === 'winter' ? 'мотыль, мормыш, репейник, печень и сало; на мормышку и балансир.' : 'червь, опарыш, тесто, перцовка, кукуруза и горох; на поплавок, фидер и спиннинг.') + ' Сначала определитесь с рыбой и местом, затем выбирайте наживку. <button type="button" class="link-btn" data-open-planner>Открыть подбор рыбалки ' + icon('arrow-right', 'ico--sm') + '</button></div></div>' +
        '<div class="chips" style="margin-bottom:14px" role="group" aria-label="Тип наживки">' + kinds.map(function (k) { return '<button type="button" class="chip ' + (state.gear.bait === k[0] ? 'is-active' : '') + '" data-bait-filter="' + k[0] + '">' + k[1] + ' <span class="count">' + counts[k[0]] + '</span></button>'; }).join('') + '</div>' +
        '<div class="gear-grid">' + list.map(function (b) { return baitCard(b, 'bait'); }).join('') + '</div>';
    } else if (tab === 'lures') {
      const groups = [['all', 'Все'], ['spinner', 'Вертушки'], ['spoon', 'Колебалки'], ['wobbler', 'Воблеры'], ['jig', 'Джиг и силикон'], ['winter', 'Зимние'], ['fly', 'Мухи и нимфы']];
      const counts = { all: D.lures.length };
      groups.forEach(function (g) { if (g[0] !== 'all') counts[g[0]] = D.lures.filter(function (l) { return l.lureGroup === g[0]; }).length; });
      const list = D.lures.filter(function (l) { return state.gear.lure === 'all' || l.lureGroup === state.gear.lure; }).slice().sort(function (a, b) {
        const ac = a.seasons.indexOf(state.season) !== -1 ? 0 : 1;
        const bc = b.seasons.indexOf(state.season) !== -1 ? 0 : 1;
        return ac - bc || a.name.localeCompare(b.name, 'ru');
      });
      body = '<div class="gear-note">' + icon('spark') + '<div><b>Сезон: ' + seasonLabel().toLowerCase() + '.</b> ' + (state.season === 'winter' ? 'Главная приманка на Урале — мормышка; по окуню, судаку и щуке работают балансиры, раттлины и зимние блёсны.' : 'Начните с вертушки для поиска; воблер — точечно у травы и коряг; джиг — по бровкам и глубине. На щуку — стальной поводок.') + ' Размер и цвет — под воду и настроение рыбы. <button type="button" class="link-btn" data-open-planner>Подобрать комплект ' + icon('arrow-right', 'ico--sm') + '</button></div></div>' +
        '<div class="chips" style="margin-bottom:14px" role="group" aria-label="Тип приманки">' + groups.map(function (g) { return '<button type="button" class="chip ' + (state.gear.lure === g[0] ? 'is-active' : '') + '" data-lure-filter="' + g[0] + '">' + g[1] + ' <span class="count">' + (counts[g[0]] || 0) + '</span></button>'; }).join('') + '</div>' +
        '<div class="gear-grid">' + list.map(function (l) { return baitCard(l, 'lure'); }).join('') + '</div>';
    } else {
      const list = D.tackles.slice().sort(function (a, b) {
        const ac = a.seasons.indexOf(state.season) !== -1 ? 0 : 1;
        const bc = b.seasons.indexOf(state.season) !== -1 ? 0 : 1;
        return ac - bc;
      });
      body = '<div class="gear-note">' + icon('hook') + '<div><b>Сезон: ' + seasonLabel().toLowerCase() + '.</b> Начинающему хватит одной снасти под задачу: зимой — удочка с мормышкой, летом — поплавок, фидер или спиннинг. Остальное добавляйте по мере интереса. <button type="button" class="link-btn" data-open-planner>Собрать комплект ' + icon('arrow-right', 'ico--sm') + '</button></div></div>' +
        '<div class="tackle-list">' + list.map(tackleCard).join('') + '</div>';
    }
    return '' +
      '<section class="view-head"><div class="view-head-copy"><span class="eyebrow">Раздел 03 · снаряжение</span><h1 class="view-title">Снасти, наживки <em>и приманки</em></h1><p class="view-lede">Не «чем больше, тем лучше», а что именно нужно под сезон, рыбу и водоём. Здесь — проверенные уральские наживки, искусственные приманки, прикормка и десять рабочих оснасток с тактикой и схемами.</p></div><div class="view-aside"><span class="view-aside-num">' + (D.baits.length + D.lures.length + D.tackles.length) + '</span><span class="view-aside-label">позиций в каталоге<br>для зимы и лета</span></div></section>' +
      '<div class="subnav" role="tablist" aria-label="Разделы снастей">' +
        '<button type="button" role="tab" aria-selected="' + (tab === 'baits') + '" class="' + (tab === 'baits' ? 'is-active' : '') + '" data-gear-tab="baits">' + icon('bloodworm') + ' Наживки и прикормка <span class="count">' + D.baits.length + '</span></button>' +
        '<button type="button" role="tab" aria-selected="' + (tab === 'lures') + '" class="' + (tab === 'lures' ? 'is-active' : '') + '" data-gear-tab="lures">' + icon('spinner') + ' Приманки <span class="count">' + D.lures.length + '</span></button>' +
        '<button type="button" role="tab" aria-selected="' + (tab === 'tackles') + '" class="' + (tab === 'tackles' ? 'is-active' : '') + '" data-gear-tab="tackles">' + icon('hook') + ' Снасти и оснастки <span class="count">' + D.tackles.length + '</span></button>' +
      '</div>' + body;
  }

  function baitCard(item, kind) {
    const isLure = kind === 'lure';
    const on = item.seasons.indexOf(state.season) !== -1;
    const seasonMini = '<span class="season-mini ' + (state.season === 'winter' ? 'is-on' : '') + '">' + icon('snow') + ' Зима</span><span class="season-mini ' + (state.season === 'summer' ? 'is-on' : '') + '">' + icon('sun') + ' Лето</span>';
    const label = item.label || (item.kind === 'animal' ? 'Животная наживка' : item.kind === 'plant' ? 'Растительная наживка' : item.kind === 'groundbait' ? 'Прикормка' : 'Приманка');
    return '<button type="button" class="bait-card ' + (on ? '' : 'is-offseason') + '" data-bait="' + item.id + '" aria-label="' + esc(item.name) + ' — подробнее">' +
      '<span class="bait-top"><span class="glyph-wrap">' + A.baitGlyph(item.glyph) + '</span><span class="bait-heading"><span class="bait-name">' + esc(item.name) + '</span><span class="bait-kind">' + esc(label) + '</span></span></span>' +
      '<span class="bait-desc">' + esc(item.summary) + '</span>' +
      '<span class="bait-use">' + esc(item.quick || (item.details && item.details[0] ? item.details[0].text : '')) + '</span>' +
      '<span class="bait-foot"><span style="display:flex;gap:8px;flex-wrap:wrap">' + seasonMini + '</span><span class="bait-link">' + (isLure ? 'О приманке' : 'Подробнее') + ' ' + icon('arrow-right') + '</span></span>' +
    '</button>';
  }

  function tackleCard(t) {
    const on = t.seasons.indexOf(state.season) !== -1;
    const seasonTxt = t.seasons.map(function (s) { return s === 'winter' ? 'зима' : 'лето'; }).join(' · ');
    const targets = (t.targetIds || []).slice(0, 5).map(function (id) { return '<span class="tag">' + esc(fishName(id)) + '</span>'; }).join('');
    return '<article class="tackle-card" data-tackle="' + t.id + '">' +
      '<div class="tackle-diagram">' + rigSvg(t.kind) + '<span class="tackle-diagram-tag">' + icon('ruler') + ' схема · ' + esc(seasonTxt) + '</span></div>' +
      '<div class="tackle-content">' +
        '<div class="tackle-top"><h3 class="tackle-name">' + esc(t.name) + '</h3><div class="tackle-tags"><span class="badge ' + (on ? 'badge--ok' : '') + '">' + (on ? 'актуально сейчас' : 'не в этом сезоне') + '</span></div></div>' +
        '<p class="tackle-summary">' + esc(t.summary) + '</p>' +
        '<div class="tackle-facts">' +
          '<div><div class="tackle-fact-label">Состав и оснастка</div><div class="tackle-fact-text"><ul>' + (t.components || []).map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div></div>' +
          '<div><div class="tackle-fact-label">Тактика</div><div class="tackle-fact-text">' + esc(t.tactic) + '</div></div>' +
        '</div>' +
        '<div class="tackle-fact"><div class="tackle-fact-label">Для кого</div><div class="tags">' + targets + '</div></div>' +
        '<div class="tackle-proscons"><div><h4>Плюсы</h4><ul>' + (t.pros || []).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></div><div class="cons"><h4>Минусы</h4><ul>' + (t.cons || []).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></div></div>' +
      '</div>' +
    '</article>';
  }

  /* ============================ Календарь ============================ */
  function renderSeasonView() {
    const month = D.months[state.month];
    const season = state.season;
    const topFish = (month.fishIds || []).map(function (id) { return D.speciesIndex[id]; }).filter(Boolean);
    const topWaters = (month.waterIds || []).map(function (id) { return D.waterIndex[id]; }).filter(Boolean);
    let matrix = '';
    D.species.forEach(function (f) {
      matrix += '<tr data-fish="' + f.id + '" tabindex="0" role="button"><td><span class="matrix-species">' + (f.protected ? '<span class="matrix-protect" title="Охрана / ограничения"></span>' : '') + esc(f.name) + '</span><span class="matrix-latin">' + esc(f.latin) + '</span></td>';
      for (let m = 0; m < 12; m++) {
        const n = activityAt(f, m);
        matrix += '<td class="' + (m === state.month ? 'is-selected' : '') + '"><span class="heat heat-' + n + '">' + (n === 0 ? '·' : n) + '</span></td>';
      }
      matrix += '</tr>';
    });
    return '' +
      '<section class="view-head"><div class="view-head-copy"><span class="eyebrow">Раздел 04 · календарь</span><h1 class="view-title">Ритм года: <em>когда что ловить</em></h1><p class="view-lede">Двенадцать месяцев на воде — от первого льда до осеннего жора. Шкала активности — экспертная подсказка, а не гарантия: на конкретном водоёме сроки сдвигаются, а погода и ледовая обстановка важнее календаря.</p></div><div class="view-aside"><span class="view-aside-num">12</span><span class="view-aside-label">месяцев<br>в одном ритме</span></div></section>' +
      '<div class="month-nav" id="monthNav" role="tablist" aria-label="Месяцы">' + D.months.map(function (m, i) {
        return '<button type="button" role="tab" aria-selected="' + (i === state.month) + '" class="month-btn ' + (i === state.month ? 'is-active ' : '') + (i === today.getMonth() ? 'is-current' : '') + '" data-month="' + i + '"><b>' + m.short + '</b><span>' + (m.season === 'winter' ? 'лёд' : 'вода') + '</span></button>';
      }).join('') + '</div>' +
      '<article class="month-hero" data-ghost="' + pad2(state.month + 1) + '">' +
        '<div class="month-hero-copy"><span class="eyebrow eyebrow--light">' + month.name + ' · ' + (month.season === 'winter' ? 'ледовый сезон' : 'открытая вода') + '</span><h2>' + month.headline + '</h2><p class="month-hero-summary">' + esc(month.summary) + '</p><div class="month-hero-tips"><span class="tag">' + icon('spark') + ' ' + esc(month.tips[0]) + '</span><span class="tag">' + icon('target') + ' ' + esc(month.tips[1]) + '</span></div></div>' +
        '<div class="month-facts">' +
          '<div class="month-fact"><span class="month-fact-icon">' + icon(month.season === 'winter' ? 'snow' : 'wind') + '</span><div><div class="month-fact-label">На воде</div><div class="month-fact-text">' + esc(month.state) + '</div></div></div>' +
          '<div class="month-fact"><span class="month-fact-icon">' + icon('spark') + '</span><div><div class="month-fact-label">Совет месяца</div><div class="month-fact-text">' + esc(month.tips[2]) + '</div></div></div>' +
          '<div class="month-fact month-fact--warn"><span class="month-fact-icon">' + icon('alert') + '</span><div><div class="month-fact-label">Осторожно</div><div class="month-fact-text">' + esc(month.caution) + '</div></div></div>' +
        '</div>' +
      '</article>' +
      '<div class="season-picks">' +
        '<section class="pick-panel"><div class="pick-panel-head"><span class="pick-panel-title">' + icon('fish') + ' Кого ловить в ' + month.name.toLowerCase() + '</span><a class="pick-panel-link" href="#fish">Атлас ' + icon('arrow-right') + '</a></div><div class="pick-fish-list">' + topFish.slice(0, 4).map(function (f) {
          return '<button type="button" class="pick-fish" data-fish="' + f.id + '"><span class="pick-fish-art">' + A.fish(f.art) + '</span><span class="pick-fish-copy"><span class="pick-fish-name">' + esc(f.name) + '</span><span class="pick-fish-note">' + esc(seasonActivity(f, state.season) >= 2 ? 'Хорошее время для целенаправленной ловли' : 'Ловится попутно или эпизодически') + ' · ' + actWord(activityAt(f, state.month)) + ' активность</span></span><span class="pick-water-arrow">' + icon('arrow-right') + '</span></button>';
        }).join('') + '</div></section>' +
        '<section class="pick-panel"><div class="pick-panel-head"><span class="pick-panel-title">' + icon('pin') + ' Куда поехать</span><a class="pick-panel-link" href="#waters">Водоёмы ' + icon('arrow-right') + '</a></div><div class="pick-water-list">' + topWaters.slice(0, 4).map(function (w) {
          return '<button type="button" class="pick-water" data-water="' + w.id + '"><span class="pick-water-icon">' + icon(waterTypeIcon(w.type)) + '</span><span class="pick-water-copy"><span class="pick-water-name">' + esc(w.name) + '</span><span class="pick-water-note">≈ ' + w.distanceKm + ' км · ' + esc(w.direction) + ' · ' + esc(w.typeLabel) + '</span></span><span class="pick-water-arrow">' + icon('arrow-right') + '</span></button>';
        }).join('') + '</div></section>' +
      '</div>' +
      '<section class="matrix-card">' +
        '<div class="matrix-head"><div><div class="matrix-title">Активность по месяцам</div><div class="matrix-sub">Нажмите на строку вида, чтобы открыть карточку. Выбранный месяц подсвечен.</div></div><div class="matrix-legend"><span>0</span><span class="legend-swatch h0">·</span><span class="legend-swatch h1">1</span><span class="legend-swatch h2">2</span><span class="legend-swatch h3">3</span><span>пик</span></div></div>' +
        '<div class="matrix-scroll"><table class="matrix-table"><thead><tr><th>Вид</th>' + D.months.map(function (m, i) {
          return '<th class="' + (i === state.month ? 'is-selected' : '') + '">' + m.short + (i === today.getMonth() ? '<span class="now">сейчас</span>' : '') + '</th>';
        }).join('') + '</tr></thead><tbody>' + matrix + '</tbody></table></div>' +
        '<div class="matrix-foot">' + icon('info') + '<span>Шкала 0–3 — экспертная оценка типичной активности в Свердловской области: 0 — пауза, 1 — слабо, 2 — средне, 3 — пик. Это не прогноз клёва: погода, давление, уровень воды и особенности водоёма могут менять картину. Охраняемые виды отмечены красной точкой — их не ловят.</span></div>' +
      '</section>' +
      '<div class="season-split">' +
        '<article class="season-card ' + (season === 'winter' ? 'is-current' : '') + '"><div class="season-card-top"><span class="season-card-icon">' + icon('snow') + '</span><span class="badge">декабрь — март</span></div><h3>Зимняя рыбалка</h3><p>Лёд, мормышка, балансир, жерлицы и ночной налим. Главное — безопасность на льду и поиск стоянок рыбы.</p><ul><li>Первый и последний лёд — лучшие окна сезона.</li><li>В глухозимье ищите глубину и не перекармливайте.</li><li>Выезд на технике — только по официальной переправе.</li></ul><button type="button" class="link-btn" data-season-btn="winter">' + (season === 'winter' ? 'Зимний режим открыт' : 'Открыть зимний режим') + ' ' + icon('arrow-right', 'ico--sm') + '</button></article>' +
        '<article class="season-card ' + (season === 'summer' ? 'is-current' : '') + '"><div class="season-card-top"><span class="season-card-icon">' + icon('sun') + '</span><span class="badge">апрель — ноябрь</span></div><h3>Летняя рыбалка</h3><p>Открытая вода, поплавок, фидер и спиннинг. Весной — нерестовые запреты, летом — жара и ночная рыба, осенью — жор хищника.</p><ul><li>В нерестовый запрет — одна удочка/спиннинг с берега, ≤2 крючков.</li><li>В жару лучше раннее утро, вечер и ночь.</li><li>Осенью — щука, судак, окунь, лещ и налим.</li></ul><button type="button" class="link-btn" data-season-btn="summer">' + (season === 'summer' ? 'Летний режим открыт' : 'Открыть летний режим') + ' ' + icon('arrow-right', 'ico--sm') + '</button></article>' +
      '</div>';
  }

  /* ============================ Кухня ============================ */
  const RECIPE_FISH_ORDER = ['perch', 'pike', 'zander', 'bream', 'crucian', 'burbot', 'ide', 'whitefish', 'ruffe'];
  function tasteRows() {
    const rows = D.taste.slice();
    const extra = D.tasteExtra || {};
    Object.keys(extra).forEach(function (id) {
      if (rows.some(function (r) { return r.id === id; })) return;
      if (['taimen', 'sterlet'].indexOf(id) !== -1) return;
      const t = extra[id];
      rows.push({ id: id, name: fishName(id), taste: t.taste, fat: t.fat, bones: t.bones, methods: t.methods, note: t.note });
    });
    return rows;
  }
  function tasteBars(n) {
    let s = '<span class="taste-dot-bars" aria-hidden="true">';
    for (let i = 1; i <= 3; i++) s += '<i class="' + (i <= n ? 'on' : '') + '"></i>';
    return s + '</span>';
  }
  function recipeCard(r) {
    return '<article class="recipe-card" data-recipe-fish="' + r.fish.join(' ') + '">' +
      '<div class="recipe-art" data-num="' + esc(r.num) + '">' + A.dishGlyph(r.dish) + '</div>' +
      '<div class="recipe-body">' +
        '<div class="recipe-heading"><div><div class="recipe-kicker"><span class="tag">' + esc(r.role) + '</span><span class="tag">' + esc(r.fishLabel) + '</span></div><h3 class="recipe-title">' + esc(r.title) + '</h3><p class="recipe-sub">' + esc(r.subtitle) + '</p></div></div>' +
        '<div class="recipe-meta"><span>' + icon('clock') + ' ' + esc(r.time) + '</span><span>' + icon('pot') + ' ' + esc(r.servings) + '</span><span>' + icon('flame') + ' ' + esc(r.difficulty) + '</span></div>' +
        '<div class="recipe-cols"><div class="recipe-ing"><h4>Что понадобится</h4><ul>' + r.ingredients.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul></div><div class="recipe-steps"><h4>Как готовить</h4><ol>' + r.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div></div>' +
        (r.tip ? '<div class="recipe-tip">' + icon('spark') + '<span><b>Совет.</b> ' + esc(r.tip) + '</span></div>' : '') +
        (r.warn ? '<div class="recipe-tip recipe-tip--warn">' + icon('alert') + '<span><b>Безопасность.</b> ' + esc(r.warn) + '</span></div>' : '') +
      '</div>' +
    '</article>';
  }
  function renderKitchenView() {
    const recipes = D.recipes;
    const rows = tasteRows();
    return '' +
      '<section class="view-head"><div class="view-head-copy"><span class="eyebrow">Раздел 05 · кухня</span><h1 class="view-title">От улова <em>до стола</em></h1><p class="view-lede">Как сохранить свежесть, правильно разделать, безопасно приготовить и раскрыть вкус уральской рыбы. Здесь нет рецептов «на глаз» из сырой речной рыбы — только понятные шаги, температура и время.</p></div><div class="view-aside"><span class="view-aside-num">' + D.recipes.length + '</span><span class="view-aside-label">рецептов<br>и 6 шагов обработки</span></div></section>' +
      '<div class="warning-ribbon">' + icon('alert') + '<div><b>' + esc(D.kitchenIntro.rule) + '</b> ' + esc(D.kitchenIntro.ruleText) + '</div></div>' +
      '<section class="kitchen-section">' +
        '<div class="kitchen-head"><div><span class="eyebrow">Обработка · шаг за шагом</span><h2>Сначала холод, <em>потом нож</em></h2><p>Рыба портится быстрее мяса, а личинки паразитов не видны глазами. Эти шесть шагов занимают меньше времени, чем кажется, и решают почти всё.</p></div></div>' +
        '<div class="step-grid">' + D.processing.map(function (s) {
          return '<article class="process-step' + (s.warn ? ' process-step--warn' : '') + '"><div class="process-step-top"><span class="process-num">' + esc(s.num) + '</span><span class="process-icon">' + icon(s.icon) + '</span></div><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p><ul>' + s.bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul></article>';
        }).join('') + '</div>' +
      '</section>' +
      '<section class="kitchen-section">' +
        '<div class="kitchen-head"><div><span class="eyebrow">Хранение</span><h2>Сколько и где <em>можно хранить</em></h2><p>Ориентиры для домашней кухни и поездки. Чем теплее на улице, тем короче сроки; при первых признаках порчи — выбрасывайте, не «спасайте» жаркой.</p></div></div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Где</th><th>Температура</th><th>Срок</th><th>Примечание</th></tr></thead><tbody>' + D.storage.map(function (s) {
          return '<tr><td>' + esc(s.place) + '</td><td class="num">' + esc(s.temp) + '</td><td>' + esc(s.term) + '</td><td class="muted">' + esc(s.note) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
      '</section>' +
      '<section class="kitchen-section">' +
        '<div class="kitchen-head"><div><span class="eyebrow">Безопасность</span><h2>Паразиты, заморозка <em>и ботулизм</em></h2><p>Коротко о том, что важно помнить, если хочется закоптить, засолить или завялить улов. Спойлер: термообработка надёжнее бытовой морозилки.</p></div></div>' +
        '<div class="safety-grid">' + D.kitchenSafety.map(function (s) {
          return '<article class="safety-card' + (s.icon === 'alert' ? ' safety-card--alert' : '') + '"><div class="safety-card-top">' + icon(s.icon) + '<h4>' + esc(s.title) + '</h4></div><p>' + esc(s.text) + '</p></article>';
        }).join('') + '</div>' +
        '<div class="warning-ribbon" style="margin-top:14px;margin-bottom:0">' + icon('info') + '<div>' + esc(D.kitchenIntro.note) + '</div></div>' +
      '</section>' +
      '<section class="kitchen-section">' +
        '<div class="kitchen-head"><div><span class="eyebrow">Вкус</span><h2>У каждой рыбы — <em>свой характер</em></h2><p>Вкус зависит от водоёма, сезона, свежести и обработки. Шкалы жирности и костистости — ориентир, а не строгий рейтинг. Нажмите на строку, чтобы открыть карточку вида.</p></div></div>' +
        '<div class="taste-layout">' +
          '<div class="taste-card"><div class="taste-scroll"><table class="taste-table"><thead><tr><th>Рыба</th><th>Вкус</th><th>Жирность</th><th>Кости</th><th>Лучше всего</th></tr></thead><tbody>' + rows.map(function (t) {
            return '<tr data-fish="' + t.id + '" tabindex="0" role="button"><td><span class="taste-name">' + esc(fishName(t.id)) + ' ' + icon('arrow-up-right') + '</span></td><td>' + esc(t.taste) + '</td><td>' + tasteBars(t.fat) + '</td><td>' + tasteBars(t.bones) + '</td><td class="taste-method">' + esc(t.methods) + '</td></tr>';
          }).join('') + '</tbody></table></div></div>' +
          '<aside class="taste-note"><h3>Как читать вкус</h3><p>Тощая рыба — окунь, судак, щука, ёрш — хороша в ухе, жарке и котлетах; ей нужны жир и соус. Жирная — налим, лещ, язь, сиг — раскрывается в запекании и копчении, а в уху добавляет навар.</p><div class="taste-scale-legend"><span>' + tasteBars(1) + ' слабо / мало</span><span>' + tasteBars(2) + ' средне</span><span>' + tasteBars(3) + ' выражено / много</span></div><p style="font-size:11.5px;color:var(--faint)">Охраняемые виды мы не рассматриваем как добычу. Вкус оценивается только для разрешённой к вылову рыбы.</p></aside>' +
        '</div>' +
      '</section>' +
      '<section class="kitchen-section" id="recipes">' +
        '<div class="kitchen-head"><div><span class="eyebrow">Рецепты</span><h2>Готовим улов <em>по-уральски</em></h2><p>Семь рецептов — от ухи на костре до рыбника. В каждом указаны безопасные время и температура; не сокращайте их ради «красивой корочки».</p></div></div>' +
        '<div class="recipe-toolbar"><span>Из чего готовим</span><span class="select-wrap"><select id="recipeFish" aria-label="Выбрать рыбу для рецептов"><option value="all">Любая рыба</option>' + RECIPE_FISH_ORDER.filter(function (id) { return D.speciesIndex[id]; }).map(function (id) { return '<option value="' + id + '"' + (state.kitchen.fish === id ? ' selected' : '') + '>' + esc(fishName(id)) + '</option>'; }).join('') + '</select></span><span id="recipeCount" style="margin-left:4px"></span></div>' +
        '<div class="recipe-grid" id="recipeGrid"></div>' +
      '</section>';
  }
  function renderRecipeGrid() {
    const grid = $('#recipeGrid');
    if (!grid) return;
    const list = D.recipes.filter(function (r) { return state.kitchen.fish === 'all' || r.fish.indexOf(state.kitchen.fish) !== -1; });
    grid.innerHTML = list.length ? list.map(recipeCard).join('') : '<div class="empty-state" style="grid-column:1/-1"><div class="empty-state-icon">' + icon('pot') + '</div><h3>Для этой рыбы рецепта пока нет</h3><p>Попробуйте выбрать другую рыбу или «Любая рыба». Вкусовые особенности и способы приготовления есть в таблице выше.</p></div>';
    const cnt = $('#recipeCount');
    if (cnt) cnt.innerHTML = '· <b>' + list.length + '</b> ' + plural(list.length, ['рецепт', 'рецепта', 'рецептов']);
  }

  /* ============================ Правила, безопасность, чек-лист ============================ */
  function rulesTabs() {
    const tab = state.rules.tab;
    return '<div class="subnav" role="tablist" aria-label="Правила и безопасность">' +
      '<button type="button" role="tab" aria-selected="' + (tab === 'rules') + '" class="' + (tab === 'rules' ? 'is-active' : '') + '" data-rules-tab="rules">' + icon('shield') + ' Правила и нормы</button>' +
      '<button type="button" role="tab" aria-selected="' + (tab === 'safety') + '" class="' + (tab === 'safety' ? 'is-active' : '') + '" data-rules-tab="safety">' + icon('alert') + ' Безопасность</button>' +
      '<button type="button" role="tab" aria-selected="' + (tab === 'checklist') + '" class="' + (tab === 'checklist' ? 'is-active' : '') + '" data-rules-tab="checklist">' + icon('notebook') + ' Чек-лист</button>' +
    '</div>';
  }
  function renderRulesView() {
    const tab = state.rules.tab;
    let body = '';
    if (tab === 'rules') body = rulesTabRules();
    else if (tab === 'safety') body = rulesTabSafety();
    else body = rulesTabChecklist();
    return '' +
      '<section class="view-head"><div class="view-head-copy"><span class="eyebrow">Раздел 06 · правила и безопасность</span><h1 class="view-title">Сначала правила — <em>потом улов</em></h1><p class="view-lede">Короткая памятка по любительскому рыболовству в Свердловской области, охране природы и безопасности на льду и воде. Это не юридическая консультация: перед выездом сверяйтесь с первоисточниками и знаками на водоёме.</p></div><div class="view-aside"><span class="view-aside-num">' + icon('shield', 'ico--lg') + '</span><span class="view-aside-label">обновлено<br>' + esc(D.rules.updated) + '</span></div></section>' +
      '<div class="alert-banner alert-banner--accent">' + icon('info') + '<div><b>Актуально на ' + esc(D.rules.updated) + '.</b> ' + esc(D.rules.lead) + ' <button type="button" class="link-btn" data-open-sources>Источники и о проекте ' + icon('arrow-up-right', 'ico--sm') + '</button></div></div>' +
      rulesTabs() + body +
      '<div class="emergency-strip" style="margin-top:22px"><span class="emergency-strip-icon">' + icon('alert') + '</span><div><strong>Экстренный номер — 112</strong><p>Спасатели, скорая, полиция. Сообщите место, что случилось и сколько человек в беде.</p></div><span class="emergency-num"><b>112</b><span>единый номер</span></span></div>';
  }

  function rulesTabRules() {
    const R = D.rules;
    return '' +
      '<div class="rule-summary">' + R.summary.map(function (s) {
        return '<article class="rule-card rule-card--' + (s.tone === 'ok' ? 'ok' : s.tone === 'danger' ? 'danger' : 'info') + '"><span class="rule-card-icon">' + icon(s.icon) + '</span><h3>' + esc(s.title) + '</h3><ul>' + s.items.map(function (it) { return '<li>' + esc(it) + '</li>'; }).join('') + '</ul></article>';
      }).join('') + '</div>' +
      '<section class="rule-block"><div class="rule-block-head"><div><h3>' + icon('calendar') + ' Когда ловить нельзя</h3><p class="rule-block-sub">Нерестовые запреты действуют на конкретных водоёмах. В запретный срок разрешены одна донная или поплавочная удочка и спиннинг с берега, суммарно не более 2 крючков.</p></div><button type="button" class="link-btn" data-open-sources>Сверять по Правилам ' + icon('arrow-up-right', 'ico--sm') + '</button></div><div class="timeline">' + R.timeline.map(function (t) {
        return '<div class="timeline-item"><div class="timeline-date">' + icon('clock') + ' ' + esc(t.date) + '</div><div><div class="timeline-title">' + esc(t.title) + '</div><div class="timeline-text">' + esc(t.text) + '</div></div></div>';
      }).join('') + '</div></section>' +
      '<section class="rule-block"><div class="rule-block-head"><div><h3>' + icon('ruler') + ' Размер и норма</h3><p class="rule-block-sub">Минимальный размер измеряется в свежем виде — от вершины рыла при закрытом рте до основания средних лучей хвостового плавника. Меньше — немедленно выпускать.</p></div></div>' +
        '<div class="table-grid"><div class="table-wrap"><table class="data-table"><thead><tr><th>Вид</th><th>Минимальный размер</th></tr></thead><tbody>' + R.sizes.map(function (s) { return '<tr><td>' + esc(s.name) + '</td><td class="num">' + esc(s.min) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Группа видов</th><th>Суточная норма</th></tr></thead><tbody>' + R.norms.map(function (n) { return '<tr><td>' + esc(n.group) + '</td><td><span class="num">' + esc(n.value) + '</span><br><span class="muted">' + esc(n.note) + '</span></td></tr>'; }).join('') + '</tbody></table></div></div>' +
        '<div class="rule-block-sub" style="margin-top:9px">Для видов вне таблицы 35 минимальный размер и суточная норма не установлены. При пребывании на водоёме более суток можно хранить и перевозить не более двух суточных норм. Общий предел — 10 кг в сутки (или один экземпляр тяжелее 10 кг).</div>' +
      '</section>' +
      '<section class="rule-block"><div class="rule-block-head"><div><h3>' + icon('shield') + ' Запрещённые и охраняемые виды</h3><p class="rule-block-sub">Запрещены круглый год. При случайной поимке — немедленно выпустить с наименьшими повреждениями, независимо от состояния. Сибирский хариус — не запрещённый вид, но с нормой, размером и осенним запретом; европейский хариус — запрещён всегда.</p></div></div><div class="protected-grid">' + R.protectedFish.map(function (p) {
        const inner = '<span><span class="protected-item-name">' + esc(p.name) + '</span><span class="protected-item-note" style="display:block">' + esc(p.note) + '</span></span>' + (p.fishId ? '<span class="badge badge--red">карточка</span>' : '');
        return p.fishId ? '<button type="button" class="protected-item" data-fish="' + p.fishId + '">' + inner + '</button>' : '<div class="protected-item protected-item--static">' + inner + '</div>';
      }).join('') + '</div></section>' +
      '<section class="rule-block"><div class="detail-two-col"><div class="rule-card"><h3>' + icon('check') + ' Что можно</h3><div class="rule-list" style="margin-top:8px">' + R.allowed.map(function (it) { return '<div style="position:relative;padding-left:15px;color:var(--ink-soft);font-size:12.5px;line-height:1.6;margin-bottom:5px">' + esc(it) + '</div>'; }).join('') + '</div></div><div class="rule-card"><h3>' + icon('alert') + ' Что запрещено</h3><div class="rule-list" style="margin-top:8px">' + R.forbidden.map(function (it) { return '<div style="position:relative;padding-left:15px;color:var(--ink-soft);font-size:12.5px;line-height:1.6;margin-bottom:5px">' + esc(it) + '</div>'; }).join('') + '</div></div></div></section>' +
      '<section class="rule-block"><div class="rule-block-head"><div><h3>' + icon('alert') + ' Ответственность</h3><p class="rule-block-sub">Размеры штрафов и пороги ущерба меняются; это краткая памятка, а не юридическая консультация. Точные санкции — в действующих редакциях КоАП РФ, УК РФ и постановлениях.</p></div></div><div class="safety-grid">' + R.fines.map(function (f) { return '<article class="safety-card"><div class="safety-card-top">' + icon('alert') + '<h4>' + esc(f.title) + '</h4></div><p>' + esc(f.text) + '</p></article>'; }).join('') + '</div></section>' +
      '<section class="rule-block"><div class="rule-block-head"><div><h3>' + icon('search') + ' Перед выездом проверьте</h3></div><button type="button" class="link-btn" data-open-sources>Открыть источники ' + icon('arrow-up-right', 'ico--sm') + '</button></div><ul class="rule-list">' + R.checkBefore.map(function (it) { return '<li>' + esc(it) + '</li>'; }).join('') + '</ul><div class="journal-hint" style="margin-top:13px">' + icon('info') + '<span>Вся Свердловская область по действующим Правилам относится к Западно-Сибирскому бассейну (приказ № 646). Правила Волжско-Каспийского бассейна (№ 695) на область не распространяются, хотя Чусовая, Уфа и Сылва гидрографически впадают в Каму. На пограничных участках уточняйте в Нижнеобском ТУ.</span></div></section>';
  }

  function safetySeasonBlock(season) {
    if (season === 'winter') {
      const S = D.safety.ice;
      return '<section class="safety-season">' +
        '<div class="safety-season-head"><span class="safety-season-icon">' + icon('snow') + '</span><div><h3>' + S.title + '</h3><p>' + esc(S.kicker) + '</p></div></div>' +
        '<p class="detail-lede" style="margin-bottom:12px">' + esc(S.lede) + '</p>' +
        '<div class="warning-ribbon">' + icon('alert') + '<div><b>Запомните.</b> ' + esc(S.warning) + '</div></div>' +
        '<div class="ice-rules">' + S.thickness.map(function (t) { return '<div class="ice-rule"><b>' + esc(t.value) + '</b><span>' + esc(t.load) + '</span><small>' + esc(t.norm) + '. ' + esc(t.note) + '</small></div>'; }).join('') + '</div>' +
        '<div class="safety-grid" style="margin-top:13px">' +
          '<article class="safety-card safety-card--wide"><div class="safety-card-top">' + icon('shield') + '<h4>Правила выхода на лёд</h4></div><ul>' + S.rules.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></article>' +
          '<article class="safety-card"><div class="safety-card-top">' + icon('alert') + '<h4>Признаки опасного льда</h4></div><ul>' + S.dangerousSigns.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></article>' +
          '<article class="safety-card safety-card--wide"><div class="safety-card-top">' + icon('drop') + '<h4>Если вы провалились</h4></div><ol>' + S.selfRescue.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ol></article>' +
          '<article class="safety-card"><div class="safety-card-top">' + icon('share') + '<h4>Спасение провалившегося</h4></div><ol>' + S.rescue.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ol></article>' +
          '<article class="safety-card"><div class="safety-card-top">' + icon('thermometer') + '<h4>Переохлаждение и обморожение</h4></div><ul>' + S.warming.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></article>' +
          '<article class="safety-card safety-card--wide"><div class="safety-card-top">' + icon('pin') + '<h4>Местные запреты и опасные водоёмы</h4></div><p>' + esc(S.local) + '</p></article>' +
        '</div>' +
      '</section>';
    }
    const S = D.safety.summer;
    const T = S.ticks;
    const Sn = S.snake;
    const H = S.heat;
    const W = S.water;
    const F = S.forest;
    return '<section class="safety-season">' +
      '<div class="safety-season-head"><span class="safety-season-icon">' + icon('sun') + '</span><div><h3>' + S.title + '</h3><p>' + esc(S.kicker) + '</p></div></div>' +
      '<p class="detail-lede" style="margin-bottom:12px">' + esc(S.lede) + '</p>' +
      '<div class="safety-grid">' +
        '<article class="safety-card safety-card--wide"><div class="safety-card-top">' + icon('alert') + '<h4>' + esc(T.title) + '</h4></div><p>' + esc(T.text) + '</p><div class="detail-season-grid" style="margin-top:10px"><div class="detail-season" style="background:var(--card)"><div class="detail-season-label">' + icon('shield') + ' Вакцинация</div><ul style="margin-top:6px">' + T.vaccine.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div><div class="detail-season" style="background:var(--card)"><div class="detail-season-label">' + icon('leaf') + ' Защита от укусов</div><ul style="margin-top:6px">' + T.protection.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div></div><div class="detail-note" style="margin-top:10px">' + icon('info') + '<span>' + esc(T.note) + '</span></div></article>' +
        '<article class="safety-card"><div class="safety-card-top">' + icon('target') + '<h4>Если укусил клещ</h4></div><ol>' + T.afterBite.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ol></article>' +
        '<article class="safety-card"><div class="safety-card-top">' + icon('alert') + '<h4>' + esc(Sn.title) + '</h4></div><p>' + esc(Sn.text) + '</p><div class="detail-two-col" style="margin-top:9px;grid-template-columns:1fr"><div><div class="detail-fact-label">Надо</div><ul>' + Sn.do.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div><div><div class="detail-fact-label" style="margin-top:9px">Нельзя</div><ul>' + Sn.dont.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div></div></article>' +
        '<article class="safety-card safety-card--wide"><div class="safety-card-top">' + icon('flame') + '<h4>' + esc(H.title) + '</h4></div><p>' + esc(H.text) + '</p><div class="detail-season-grid" style="margin-top:10px"><div class="detail-season" style="background:var(--card)"><div class="detail-season-label">' + icon('alert') + ' Признаки</div><ul style="margin-top:6px">' + H.signs.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div><div class="detail-season" style="background:var(--card)"><div class="detail-season-label">' + icon('check') + ' Первая помощь</div><ol style="margin-top:6px">' + H.help.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ol></div></div></article>' +
        '<article class="safety-card"><div class="safety-card-top">' + icon('drop') + '<h4>' + esc(W.title) + '</h4></div><p>' + esc(W.text) + '</p><ul>' + W.rules.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></article>' +
        '<article class="safety-card"><div class="safety-card-top">' + icon('map') + '<h4>' + esc(F.title) + '</h4></div><p>' + esc(F.text) + '</p><ul>' + F.rules.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></article>' +
      '</div>' +
    '</section>';
  }
  function rulesTabSafety() {
    return '<div class="alert-banner">' + icon('alert') + '<div><b>Безопасность важнее улова.</b> Материал ниже — памятка, а не замена спасателям и медикам. При угрозе жизни сразу звоните <b>112</b>. Правила выхода на лёд устанавливают региональные и муниципальные акты; проверяйте их перед сезоном.</div></div>' +
      '<div class="detail-two-col" style="margin-bottom:18px;grid-template-columns:1fr 1fr"><button type="button" class="rule-card" data-season-btn="winter" style="text-align:left;cursor:pointer"><h3 style="display:flex;align-items:center;gap:8px">' + icon('snow') + ' Зима: лёд</h3><p>Толщина, признаки опасного льда, самоспасение и спасение, переохлаждение, местные запреты.</p></button><button type="button" class="rule-card" data-season-btn="summer" style="text-align:left;cursor:pointer"><h3 style="display:flex;align-items:center;gap:8px">' + icon('sun') + ' Лето: вода и лес</h3><p>Клещи и клещевой энцефалит, змеи, жара, вода, лес и связь.</p></button></div>' +
      safetySeasonBlock('winter') + safetySeasonBlock('summer') +
      '<div class="journal-hint">' + icon('info') + '<span>Оба сезона показаны сразу — на случай, если вы планируете выезд заранее. Кнопки выше переключают сезонное оформление и календарь.</span></div>';
  }

  function rulesTabChecklist() {
    const season = state.season;
    const groups = D.checklists[season] || [];
    const done = checklist[season] || [];
    const total = groups.reduce(function (n, g) { return n + g.items.length; }, 0);
    const complete = groups.reduce(function (n, g) { return n + g.items.filter(function (it) { return done.indexOf(it.id) !== -1; }).length; }, 0);
    const pct = total ? Math.round(complete / total * 100) : 0;
    return '<div class="checklist-layout">' +
      '<section class="checklist-main">' +
        '<div class="checklist-head"><div class="checklist-title">' + icon('notebook') + ' ' + (season === 'winter' ? 'Зимний чек-лист' : 'Летний чек-лист') + '</div><div class="checklist-progress"><span id="checkProgressText">' + complete + ' из ' + total + '</span><span class="progress-track"><span class="progress-fill" id="checkProgressFill" style="width:' + pct + '%"></span></span></div></div>' +
        '<div class="checklist-groups">' + groups.map(function (g) {
          return '<div class="check-group"><div class="check-group-title">' + icon(g.icon || 'check') + ' ' + esc(g.title) + '</div><div class="check-list">' + g.items.map(function (it) {
            return '<label class="check-item"><input type="checkbox" data-check-season="' + season + '" data-check-id="' + it.id + '"' + (done.indexOf(it.id) !== -1 ? ' checked' : '') + '><span>' + esc(it.label) + '</span></label>';
          }).join('') + '</div></div>';
        }).join('') + '</div>' +
        '<div class="checklist-actions"><button type="button" class="btn btn-line btn-sm" data-season-btn="' + (season === 'winter' ? 'summer' : 'winter') + '">' + (season === 'winter' ? 'Летний чек-лист' : 'Зимний чек-лист') + ' ' + icon('arrow-right') + '</button><button type="button" class="btn btn-ghost btn-sm" data-action="reset-checklist">Сбросить отметки</button></div>' +
      '</section>' +
      '<aside class="checklist-side">' +
        '<div class="safety-card"><div class="safety-card-top">' + icon('shield') + '<h4>Пять предметов, без которых нельзя</h4></div><ul>' + (season === 'winter' ? ['Пешня, спасалки и верёвка — даже «на час».', 'Заряженный телефон и пауэрбанк.', 'Аптечка и термос.', 'Сухая одежда в гермопакете.', 'План и связь с близкими.'] : ['Спасательный жилет — на лодке и незнакомой реке.', 'Репеллент и осмотр на клещей.', 'Аптечка и вода.', 'Заряженный телефон и пауэрбанк.', 'Мусорный пакет: унести всё, что принесли.']).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="safety-card"><div class="safety-card-top">' + icon('info') + '<h4>Как пользоваться</h4></div><p>Отмечайте пункты перед выходом — прогресс сохраняется в этом браузере. Чек-лист не заменяет инструктаж и оценку обстановки на месте: если сомневаетесь в безопасности — не выходите.</p></div>' +
        '<div class="journal-hint">' + icon('bookmark') + '<span>Чек-лист хранится только на вашем устройстве. При желании сохраните его в дневнике вместе с планом рыбалки.</span></div>' +
      '</aside>' +
    '</div>';
  }
  function updateChecklistUI() {
    const season = state.season;
    const groups = D.checklists[season] || [];
    const done = checklist[season] || [];
    const total = groups.reduce(function (n, g) { return n + g.items.length; }, 0);
    const complete = groups.reduce(function (n, g) { return n + g.items.filter(function (it) { return done.indexOf(it.id) !== -1; }).length; }, 0);
    const txt = $('#checkProgressText'), fill = $('#checkProgressFill');
    if (txt) txt.textContent = complete + ' из ' + total;
    if (fill) fill.style.width = (total ? Math.round(complete / total * 100) : 0) + '%';
  }

  /* ============================ Дневник ============================ */
  function catchStats() {
    const totalFish = journal.reduce(function (s, e) { return s + (Number(e.count) || 1); }, 0);
    const released = journal.reduce(function (s, e) { return s + (e.released ? (Number(e.count) || 1) : 0); }, 0);
    const species = new Set(journal.map(function (e) { return e.speciesId; }).filter(Boolean)).size;
    return { entries: journal.length, totalFish: totalFish, released: released, species: species };
  }
  function renderJournalView() {
    const st = catchStats();
    const favs = Array.from(favorites).map(function (id) { return D.speciesIndex[id]; }).filter(Boolean);
    const hasData = journal.length || plans.length || favs.length;
    let main = '';
    if (!hasData) {
      main = '<div class="journal-empty"><div class="journal-empty-art">' + A.fish('pike') + '</div><div><span class="eyebrow">Дневник рыбака</span><h2>Ваш улов — <em>в одном месте</em></h2><p>Записывайте, где, когда и на что поймали. Дневник поможет увидеть свои лучшие точки, наживки и рабочие дни. Всё хранится только в вашем браузере.</p><ul class="journal-empty-list"><li>' + icon('check') + ' Сохраняйте уловы: вид, место, вес, длина, наживка.</li><li>' + icon('check') + ' Планы рыбалок из планировщика — с датой, целью и снастью.</li><li>' + icon('check') + ' Избранные виды рыб — чтобы быстро открыть нужную карточку.</li><li>' + icon('check') + ' Экспорт и импорт JSON — можно перенести на другое устройство.</li></ul><div class="journal-empty-actions"><button type="button" class="btn btn-primary" data-action="add-catch">' + icon('plus') + ' Добавить первый улов</button><button type="button" class="btn btn-line" data-open-planner>Собрать рыбалку ' + icon('arrow-right') + '</button></div></div></div>';
    } else {
      main = '' +
        '<div class="journal-topline"><span class="journal-topline-note">' + icon('shield') + ' Данные хранятся только в этом браузере и никуда не отправляются</span><div class="journal-actions"><button type="button" class="btn btn-primary btn-sm" data-action="add-catch">' + icon('plus') + ' Добавить улов</button><button type="button" class="btn btn-line btn-sm" data-action="export-data">' + icon('download') + ' Экспорт</button><button type="button" class="btn btn-line btn-sm" data-action="import-data">' + icon('upload') + ' Импорт</button></div></div>' +
        '<div class="stats-grid"><div class="stat-card"><div class="stat-card-label">Записей</div><div class="stat-card-value">' + st.entries + '</div><div class="stat-card-note">рыбалок и выездов в дневнике</div></div><div class="stat-card stat-card--accent"><div class="stat-card-label">Рыб в улове</div><div class="stat-card-value">' + st.totalFish + '</div><div class="stat-card-note">с учётом количества в записях</div></div><div class="stat-card"><div class="stat-card-label">Видов</div><div class="stat-card-value">' + st.species + '</div><div class="stat-card-note">разных видов в вашем улове</div></div><div class="stat-card"><div class="stat-card-label">Отпущено</div><div class="stat-card-value">' + st.released + '</div><div class="stat-card-note">живой рыбы вернулось в воду</div></div></div>' +
        '<div class="journal-grid"><div class="journal-main"><section class="journal-panel"><div class="journal-panel-head"><h3>' + icon('notebook') + ' Мои уловы</h3><span>' + journal.length + ' ' + plural(journal.length, ['запись', 'записи', 'записей']) + '</span></div>' + (journal.length ? '<div class="catch-list">' + journal.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).map(catchEntry).join('') + '</div>' : '<div class="journal-hint" style="padding:16px 18px;border:0;border-top:1px solid var(--line);border-radius:0">' + icon('info') + '<span>Записей об улове пока нет. Нажмите «Добавить улов» — или сохраните план рыбалки в планировщике.</span></div>') + '</section></div>' +
        '<aside class="journal-side">' +
          '<section class="journal-panel"><div class="journal-panel-head"><h3>' + icon('map') + ' Планы</h3><span>' + plans.length + '</span></div>' + (plans.length ? '<div class="plan-list">' + plans.slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); }).map(planItem).join('') + '</div>' : '<div class="journal-hint" style="margin:0 18px 16px">' + icon('spark') + '<span>Сохранённых планов пока нет. <button type="button" class="link-btn" data-open-planner>Соберите первый</button> — он появится здесь.</span></div>') + '</section>' +
          '<section class="journal-panel"><div class="journal-panel-head"><h3>' + icon('bookmark') + ' Избранные виды</h3><span>' + favs.length + '</span></div>' + (favs.length ? '<div class="fav-list">' + favs.map(function (f) { return '<button type="button" class="fav-item" data-fish="' + f.id + '"><span class="fav-item-name">' + esc(f.name) + '</span>' + icon('arrow-up-right') + '</button>'; }).join('') + '</div>' : '<div class="journal-hint" style="margin:0 18px 16px">' + icon('bookmark') + '<span>Отмечайте виды закладкой в атласе — они появятся здесь.</span></div>') + '</section>' +
          '<div class="journal-hint">' + icon('info') + '<span>Импорт заменяет текущие данные. Если хотите начать с чистого листа, <button type="button" class="link-btn" data-action="clear-data">сбросьте данные дневника</button>.</span></div>' +
        '</aside></div>' +
        '<input type="file" id="importFile" accept="application/json,.json" hidden>';
    }
    return '' +
      '<section class="view-head"><div class="view-head-copy"><span class="eyebrow">Раздел 07 · личные записи</span><h1 class="view-title">Мой дневник <em>рыбака</em></h1><p class="view-lede">Уловы, планы и избранные виды — в одном месте. Всё хранится локально в вашем браузере; для переноса используйте экспорт и импорт JSON. Записи не отправляются на сервер.</p></div><div class="view-aside"><span class="view-aside-num">' + journal.length + '</span><span class="view-aside-label">записей об улове<br>в вашем дневнике</span></div></section>' +
      (hasData ? '' : '<input type="file" id="importFile" accept="application/json,.json" hidden>') +
      (hasData ? '<div style="margin-bottom:18px"><div class="journal-empty" style="padding:20px 24px;grid-template-columns:1fr;gap:6px"><div><span class="eyebrow">Дневник рыбака</span><h2 style="font-size:30px;margin-top:8px">Ваш улов — <em>в одном месте</em></h2><p style="margin-top:6px">Записывайте, где, когда и на что поймали; сохраняйте планы и отмечайте избранные виды. Всё остаётся только в вашем браузере.</p></div></div></div>' : '') +
      main;
  }
  function catchEntry(e) {
    const sp = D.speciesIndex[e.speciesId];
    const d = parseISO(e.date);
    const count = Number(e.count) || 1;
    let metrics = '';
    if (e.length) metrics += '<span>' + icon('ruler') + ' ' + esc(e.length) + ' см</span>';
    if (e.weight) metrics += '<span>' + icon('weight') + ' ' + esc(e.weight) + ' г</span>';
    if (e.bait) metrics += '<span>' + icon('hook') + ' ' + esc(e.bait) + '</span>';
    if (count > 1) metrics = '<span>' + icon('fish') + ' ' + count + ' шт.</span>' + metrics;
    return '<article class="catch-entry">' +
      '<div class="catch-date"><b>' + d.getDate() + '</b><span>' + MONTHS_SHORT[d.getMonth()] + '</span><small>' + d.getFullYear() + '</small></div>' +
      '<div class="catch-body"><div class="catch-title-line">' + (sp ? '<button type="button" class="catch-species" data-fish="' + sp.id + '">' + esc(sp.name) + '</button>' : '<span class="catch-species">' + esc(e.speciesName || 'Рыба') + '</span>') + (e.released ? '<span class="badge badge--ok">отпущена</span>' : '') + '<span class="catch-place">' + icon('pin') + ' ' + esc(e.waterId ? waterName(e.waterId) : (e.place || 'Место не указано')) + '</span></div>' + (metrics ? '<div class="catch-metrics">' + metrics + '</div>' : '') + (e.notes ? '<p class="catch-note">' + esc(e.notes) + '</p>' : '') + '</div>' +
      '<div class="catch-actions"><button type="button" class="icon-btn" data-action="edit-catch" data-id="' + esc(e.id) + '" aria-label="Редактировать запись">' + icon('edit') + '</button><button type="button" class="icon-btn icon-btn--danger" data-action="delete-catch" data-id="' + esc(e.id) + '" aria-label="Удалить запись">' + icon('trash') + '</button></div>' +
    '</article>';
  }
  function planItem(p) {
    const target = p.fishId && p.fishId !== 'any' ? fishName(p.fishId) : 'Универсальный набор';
    const water = p.waterId && p.waterId !== 'any' ? waterName(p.waterId) : 'Место на выбор';
    return '<div class="plan-item"><div class="plan-item-top"><div><div class="plan-title">' + esc(target) + ' · ' + esc(water) + '</div><div class="plan-meta"><span>' + icon('calendar') + ' ' + esc(fmtDateShort(p.date)) + '</span><span>' + esc((p.season === 'winter' ? 'зима' : 'лето')) + '</span><span>' + esc(timeShort(p.time)) + '</span></div></div><button type="button" class="icon-btn icon-btn--danger" data-action="delete-plan" data-id="' + esc(p.id) + '" aria-label="Удалить план">' + icon('trash') + '</button></div><div class="plan-actions"><button type="button" class="btn btn-line btn-sm" data-action="open-plan" data-id="' + esc(p.id) + '">Открыть план ' + icon('arrow-right') + '</button></div></div>';
  }
  function timeShort(t) { return ({ morning: 'утро', day: 'день', evening: 'вечер', night: 'ночь' })[t] || 'утро'; }
  function plural(n, forms) { const a = Math.abs(n) % 100, b = a % 10; if (a > 10 && a < 20) return forms[2]; if (b > 1 && b < 5) return forms[1]; if (b === 1) return forms[0]; return forms[2]; }

  /* ============================ Модальные окна: база ============================ */
  function openModal(html, cls) {
    modal.className = 'modal ' + (cls || '');
    modalPanel.innerHTML = html;
    modalPanel.scrollTop = 0;
    if (!modal.open) {
      modal.showModal();
      document.body.classList.add('modal-open');
    }
    setTimeout(function () { const h = modalPanel.querySelector('h2, h3'); if (h) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }, 40);
  }
  function closeModal(syncHistory) {
    const wasRouted = state.modal.type === 'species' || state.modal.type === 'water';
    if (syncHistory !== false && wasRouted && /^#(fish|waters)\//.test(location.hash)) {
      history.replaceState(null, '', '#' + state.view);
    }
    if (modal.open) modal.close();
    document.body.classList.remove('modal-open');
    state.modal = { type: null, id: null, routed: false };
  }
  function modalTopbar(label, iconName) {
    return '<div class="modal-topbar"><span class="modal-topbar-label">' + icon(iconName || 'book') + ' ' + esc(label) + '</span><button type="button" class="modal-close" data-close-modal aria-label="Закрыть">' + icon('close') + '</button></div>';
  }

  /* ============================ Карточка рыбы ============================ */
  function favButton(fish) {
    const fav = isFavorite(fish.id);
    return '<button type="button" class="btn btn-line ' + (fav ? 'is-active' : '') + '" data-action="toggle-favorite" data-fav-id="' + fish.id + '" data-fav-text="1" aria-pressed="' + (fav ? 'true' : 'false') + '">' + icon('bookmark') + ' <span class="fav-label">' + (fav ? 'В избранном' : 'В избранное') + '</span></button>';
  }
  function openSpecies(id) {
    const f = D.speciesIndex[id];
    if (!f) return;
    const isWinter = state.season === 'winter';
    const months = f.months || [];
    const taste = (D.taste || []).find(function (t) { return t.id === id; }) || (D.tasteExtra || {})[id] || null;
    const calendar = D.months.map(function (m, i) {
      const n = activityAt(f, i);
      const h = 12 + n * 12;
      return '<div class="detail-month ' + (i === state.month ? 'is-current ' : '') + (i === today.getMonth() ? '' : '') + '"><div class="detail-month-bar"><i class="' + (n > 0 ? 'on' : '') + '" style="height:' + h + 'px"></i></div><span>' + m.short + '</span></div>';
    }).join('');
    const seasonCard = function (s) {
      const cur = state.season === s;
      const avg = seasonActivity(f, s);
      const where = (f.where && f.where[s]) || '—';
      const tactic = (f.tactics && f.tactics[s]) || '—';
      return '<div class="detail-season ' + (cur ? 'is-current' : '') + '"><div class="detail-season-head"><span class="detail-season-label">' + icon(s === 'winter' ? 'snow' : 'sun') + ' ' + (s === 'winter' ? 'Зимой' : 'Летом') + '</span><span class="detail-season-badge">' + actWord(avg) + ' активность · ' + avg + '/3</span></div>' +
        '<div class="detail-season-block"><h4>Где искать</h4><p>' + esc(where) + '</p></div>' +
        '<div class="detail-season-block"><h4>Тактика</h4><p>' + esc(tactic) + '</p></div></div>';
    };
    const statusLine = [f.family, f.status !== 'common' ? D.statusLabels[f.status] : ''].filter(Boolean).join(' · ');
    const tagsHtml = fishGearTags(f, state.season);
    const actionCaution = (f.protected || f.caution) ? '<div class="detail-note' + (f.protected ? ' detail-note--danger' : '') + '">' + icon(f.protected ? 'alert' : 'info') + '<span>' + esc(f.caution || '') + '</span></div>' : '';
    const html = modalTopbar('Атлас рыбы · ' + f.family, 'fish') +
      '<div class="species-hero" data-group="' + f.group + '"' + (f.variant ? ' data-variant="' + f.variant + '"' : '') + '>' +
        '<div class="species-hero-copy"><div class="species-hero-kicker">' + statusBadge(f) + (f.status === 'common' ? '<span class="badge">' + esc(D.groupLabels[f.group]) + '</span>' : '') + '<span class="badge">' + esc(statusLine) + '</span></div><h2>' + esc(f.name) + '</h2><span class="latin">' + esc(f.latin) + '</span><p class="species-hero-tagline">' + esc(f.tagline) + '</p><div class="species-hero-actions"><button type="button" class="btn btn--hero" data-open-planner data-fish="' + f.id + '">' + icon('route') + ' В план рыбалки</button>' + favButton(f) + '</div></div>' +
        '<div class="species-hero-art">' + A.fish(f.art) + '</div>' +
      '</div>' +
      '<div class="modal-body">' +
        (actionCaution || '') +
        '<section><div class="detail-section-title"><span class="num">01</span> Кто это</div><p class="detail-lede">' + esc(f.intro) + '</p>' + (f.distribution && f.intro.indexOf(f.distribution.slice(0, 40)) === -1 ? '<p class="detail-lede">' + esc(f.distribution) + '</p>' : '') + '</section>' +
        '<section><div class="detail-section-title"><span class="num">02</span> Где искать и как ловить</div><div class="detail-season-grid">' + seasonCard('winter') + seasonCard('summer') + '</div>' +
          '<div class="detail-facts-stack" style="margin-top:11px">' +
            '<div class="detail-fact"><div class="detail-fact-label">' + icon('hook') + ' Снасти и монтажи</div><p>' + esc(f.tackle || '—') + '</p></div>' +
            '<div class="detail-fact"><div class="detail-fact-label">' + icon('clock') + ' Лучшие часы и условия</div><p>' + esc(f.bestTime || '—') + '</p></div>' +
          '</div>' +
        '</section>' +
        '<section><div class="detail-section-title"><span class="num">03</span> Когда активен</div><div class="detail-calendar"><div class="detail-calendar-head"><span class="detail-calendar-title">Активность по месяцам · 0–3</span><div class="detail-calendar-keys"><span><i class="act-bars"><i class="on"></i><i></i><i></i></i> слабо</span><span><i class="act-bars"><i class="on"></i><i class="on"></i><i class="on"></i></i> пик</span></div></div><div class="detail-months">' + calendar + '</div></div></section>' +
        '<section><div class="detail-section-title"><span class="num">04</span> На что ловить</div><div class="detail-two-col"><div class="detail-fact"><div class="detail-fact-label">' + icon('bloodworm') + ' Наживки</div><p>' + esc(f.baits || '—') + '</p></div><div class="detail-fact"><div class="detail-fact-label">' + icon('spinner') + ' Приманки</div><p>' + esc(f.lures || '—') + '</p></div></div><div class="detail-fact" style="margin-top:9px"><div class="detail-fact-label">' + icon('spark') + ' Подходит из каталога · ' + (isWinter ? 'зима' : 'лето') + '</div>' + (tagsHtml === '<div class="tags"></div>' ? '<p>Универсальные наживки и приманки — в разделе «Снасти».</p>' : tagsHtml) + '</div></section>' +
        '<section><div class="detail-section-title"><span class="num">05</span> На кухне</div>' +
          (taste && taste.taste && !/Охраняемый вид/.test(taste.taste) ? '<div class="taste-panel"><div class="taste-bars"><div class="taste-bar-row"><span class="taste-bar-label">Вкус</span><span style="font-size:12px;color:var(--ink-soft)">' + esc(taste.taste) + '</span></div><div class="taste-bar-row"><span class="taste-bar-label">Жирность</span>' + tasteBars(taste.fat) + '</div><div class="taste-bar-row"><span class="taste-bar-label">Костей</span>' + tasteBars(taste.bones) + '</div><div class="taste-bar-row"><span class="taste-bar-label">Лучше всего</span><span style="font-size:12px;color:var(--ink-soft)">' + esc(taste.methods) + '</span></div>' + (taste.note ? '<p style="font-size:11.5px;color:var(--muted);line-height:1.55;margin-top:4px">' + esc(taste.note) + '</p>' : '') + '</div><div class="taste-desc"><h4>' + esc(f.name) + ' на столе</h4><p>' + esc(f.cuisineText || '') + '</p><div class="tags"><span class="tag">' + icon('fire') + ' только после термообработки</span></div></div></div>' : '<div class="detail-fact"><div class="detail-fact-label">' + icon('pot') + ' Кулинария</div><p>' + esc(f.cuisineText || 'Вид под охраной — вкус не рассматриваем.') + '</p></div>') +
          '<div class="detail-fact" style="margin-top:10px"><div class="detail-fact-label">' + icon('shield') + ' Обработка и паразитарные риски</div><p>' + esc(f.handling || '—') + '</p></div>' +
        '</section>' +
        '<section><div class="detail-section-title"><span class="num">06</span> Ограничения и правила</div><div class="detail-fact"><div class="detail-fact-label">' + icon('ruler') + ' Что говорит закон</div><p>' + esc(f.limit || '—') + '</p></div>' + (f.statusNote ? '<p class="detail-lede" style="margin-top:9px;color:var(--muted);font-size:11.5px">Статус вида: ' + esc(f.statusNote) + '</p>' : '') + '</section>' +
        '<div class="detail-actions"><button type="button" class="btn btn-primary" data-open-planner data-fish="' + f.id + '">' + icon('route') + ' Собрать рыбалку на ' + esc(f.name.toLowerCase()) + '</button><button type="button" class="btn btn-line" data-close-modal>Закрыть</button></div>' +
      '</div>';
    state.modal = { type: 'species', id: id, routed: false };
    openModal(html, 'modal--detail');
    updateFavoriteButtons();
  }

  /* ============================ Карточка водоёма ============================ */
  function openWater(id) {
    const w = D.waterIndex[id];
    if (!w) return;
    const mapUrl = 'https://yandex.ru/maps/?text=' + encodeURIComponent(w.name + ', ' + (w.region === 'Челябинская область' ? 'Челябинская область' : 'Свердловская область'));
    const fishButtons = (w.fish || []).map(function (id) {
      const f = D.speciesIndex[id];
      return '<button type="button" class="fish-open-chip" data-fish="' + id + '">' + esc(fishName(id)) + (f && f.protected ? ' <span class="badge badge--red">охрана</span>' : '') + '</button>';
    }).join('');
    const seasonCards = '<div class="detail-season-grid">' +
      '<div class="detail-season ' + (state.season === 'winter' ? 'is-current' : '') + '"><div class="detail-season-head"><span class="detail-season-label">' + icon('snow') + ' Зимой</span><span class="detail-season-badge">лёд</span></div><div class="detail-season-block"><p>' + esc(w.winter) + '</p></div></div>' +
      '<div class="detail-season ' + (state.season === 'summer' ? 'is-current' : '') + '"><div class="detail-season-head"><span class="detail-season-label">' + icon('sun') + ' Летом</span><span class="detail-season-badge">открытая вода</span></div><div class="detail-season-block"><p>' + esc(w.summer) + '</p></div></div>' +
    '</div>';
    const html = modalTopbar('Водоёмы · ' + w.typeLabel, 'pin') +
      '<div class="water-hero"><div class="water-hero-kicker">' + icon(waterTypeIcon(w.type)) + ' ' + esc(w.typeLabel) + ' · ' + esc(w.region) + ' · ' + esc(w.direction) + '</div><h2>' + esc(w.name) + '</h2><div class="water-hero-meta"><span>' + icon('pin') + ' ≈ <b>' + w.distanceKm + ' км</b> от Екатеринбурга</span><span>' + icon('clock') + ' ' + esc(w.timeLabel || 'ориентировочно') + '</span><span>' + icon('car') + ' ' + esc(w.accessNote || 'доступ уточняйте') + '</span></div><div class="water-hero-tags"><span class="tag">' + esc(w.fullName) + '</span></div>' +
        '<div class="water-hero-actions"><button type="button" class="btn btn-light" data-open-planner data-water="' + w.id + '">' + icon('route') + ' В план рыбалки</button><a class="btn btn-outline-light" href="' + mapUrl + '" target="_blank" rel="noopener">Открыть в Яндекс.Картах ' + icon('arrow-up-right') + '</a></div>' +
      '</div>' +
      '<div class="modal-body">' +
        (w.caution ? '<div class="detail-note detail-note--danger">' + icon('alert') + '<span><b>Важно.</b> ' + esc(w.caution) + '</span></div>' : '') +
        '<section><div class="detail-section-title"><span class="num">01</span> На воде</div>' + seasonCards + '</section>' +
        '<section><div class="detail-section-title"><span class="num">02</span> Что за водоём и как добраться</div><div class="detail-two-col"><div class="detail-fact"><div class="detail-fact-label">' + icon('map') + ' Характер водоёма</div><p>' + esc(w.features) + '</p></div><div class="detail-fact"><div class="detail-fact-label">' + icon('car') + ' Дорога и доступ</div><p>' + esc(w.access) + '</p></div></div></section>' +
        '<section><div class="detail-section-title"><span class="num">03</span> Рыба на водоёме</div><div class="fish-open-chips">' + fishButtons + '</div><p class="detail-lede" style="margin-top:9px;color:var(--muted);font-size:11.5px">Состав рыбы может меняться год от года; нажмите на вид, чтобы открыть его карточку. Отмеченные «охрана» виды не являются объектом лова.</p></section>' +
        '<section><div class="detail-section-title"><span class="num">04</span> Ограничения и безопасность</div>' + (w.caution ? '<div class="detail-note detail-note--danger" style="margin-bottom:9px">' + icon('alert') + '<span>' + esc(w.caution) + '</span></div>' : '') + '<div class="detail-fact"><div class="detail-fact-label">' + icon('shield') + ' Что важно знать</div><p>' + esc(w.restrictions) + '</p></div><div class="detail-note" style="margin-top:10px">' + icon('spark') + '<span><b>Совет.</b> ' + esc(w.tip) + '</span></div></section>' +
        '<div class="detail-actions"><button type="button" class="btn btn-primary" data-open-planner data-water="' + w.id + '">' + icon('route') + ' Собрать рыбалку здесь</button><button type="button" class="btn btn-line" data-close-modal>Закрыть</button></div>' +
      '</div>';
    state.modal = { type: 'water', id: id, routed: false };
    openModal(html, 'modal--detail');
  }

  /* ============================ Карточка наживки / приманки ============================ */
  function openGearInfo(id) {
    const item = findGear(id);
    if (!item) return;
    const isLure = item.kind === 'lure';
    const targetButtons = (item.targets || []).map(function (tid) { return '<button type="button" class="fish-open-chip" data-fish="' + tid + '">' + esc(fishName(tid)) + '</button>'; }).join('');
    const seasonPills = (item.seasons || []).map(function (s) { return '<span class="badge ' + (s === state.season ? 'badge--ok' : '') + '">' + icon(s === 'winter' ? 'snow' : 'sun') + ' ' + (s === 'winter' ? 'зима' : 'лето') + '</span>'; }).join('');
    const html = modalTopbar((isLure ? 'Приманки' : 'Наживки и прикормка') + ' · ' + (item.label || ''), isLure ? 'spinner' : 'bloodworm') +
      '<div class="info-hero"><span class="info-glyph">' + A.baitGlyph(item.glyph) + '</span><div class="info-heading"><div class="info-kicker">' + seasonPills + '<span class="badge">' + esc(item.label || '') + '</span></div><h2>' + esc(item.name) + '</h2><p>' + esc(item.summary) + '</p></div></div>' +
      '<div class="info-body">' +
        (targetButtons ? '<div class="info-block"><h3>' + icon('fish') + ' Для кого</h3><div class="fish-open-chips">' + targetButtons + '</div></div>' : '') +
        (item.details || []).map(function (d) { return '<div class="info-block"><h3>' + icon(d.label.indexOf('насаж') !== -1 || d.label.indexOf('использ') !== -1 ? 'hook' : d.label.indexOf('хран') !== -1 || d.label.indexOf('взять') !== -1 ? 'pin' : 'info') + ' ' + esc(d.label) + '</h3><p>' + esc(d.text) + '</p></div>'; }).join('') +
        (item.tip ? '<div class="detail-note">' + icon('spark') + '<span><b>Совет.</b> ' + esc(item.tip) + '</span></div>' : '') +
        '<div class="detail-actions"><button type="button" class="btn btn-primary" data-open-planner>' + icon('route') + ' Собрать рыбалку</button><button type="button" class="btn btn-line" data-close-modal>Закрыть</button></div>' +
      '</div>';
    state.modal = { type: 'gear', id: id, routed: false };
    openModal(html, 'modal--info');
  }

  /* ============================ Источники и о проекте ============================ */
  function openSources() {
    const html = modalTopbar('О проекте и источниках', 'book') +
      '<div class="sources-intro"><p>' + esc(D.about.text) + '</p><p style="margin-top:9px">' + esc(D.about.privacy) + '</p></div>' +
      '<div class="sources-list">' + D.sources.map(function (group) {
        return '<section class="source-group"><h3>' + icon(group.icon || 'book') + ' ' + esc(group.group) + '</h3><ul>' + group.items.map(function (it) {
          return '<li><a href="' + esc(it.url) + '" target="_blank" rel="noopener">' + esc(it.title) + '</a>' + (it.note ? ' <span style="color:var(--muted)">— ' + esc(it.note) + '</span>' : '') + '</li>';
        }).join('') + '</ul></section>';
      }).join('') + '</div>' +
      '<div class="source-note"><b>Дисклеймер.</b> Материалы проверялись 26 декабря 2026 года. Нормы и правила меняются; часть источников — неофициальные обзоры и рыболовная практика, а не нормативные документы. Перед выездом сверяйтесь с актуальной редакцией Правил рыболовства, постановлениями региона и муниципалитета, ледовой обстановкой и знаками на водоёме. Приложение не является юридической консультацией и не гарантирует улов.</div>' +
      '<div class="sources-list" style="padding-top:0"><div class="source-meta">' + esc(D.about.build) + ' Версия ' + esc(D.about.version) + ' · обновлено ' + esc(D.about.updated) + '.</div></div>';
    state.modal = { type: 'sources', id: null, routed: false };
    openModal(html, 'modal--sources');
  }

  /* ============================ Планировщик ============================ */
  const TIMES = [
    ['morning', 'Утро', '05:00–10:00'],
    ['day', 'День', '10:00–16:00'],
    ['evening', 'Вечер', '16:00–21:00'],
    ['night', 'Ночь', '21:00–02:00']
  ];
  function timeFull(t) {
    const x = TIMES.find(function (i) { return i[0] === t; }) || TIMES[0];
    return x[1] + ' · ' + x[2];
  }
  function topFishForPlanner() {
    return D.species.filter(function (f) { return f.planner; }).slice().sort(function (a, b) {
      return seasonActivity(b, state.season) - seasonActivity(a, state.season) || activityAt(b, state.month) - activityAt(a, state.month) || a.name.localeCompare(b.name, 'ru');
    }).slice(0, 6);
  }
  function openPlanner(opts) {
    opts = opts || {};
    if (modal.open) closeModal(true);
    let fishId = opts.fishId || 'any';
    if (fishId !== 'any') {
      const f = D.speciesIndex[fishId];
      if (!f || !f.planner) fishId = 'any';
    }
    let waterId = opts.waterId && D.waterIndex[opts.waterId] ? opts.waterId : 'any';
    let step = Number(opts.step) || (fishId !== 'any' ? (waterId !== 'any' ? 3 : 2) : 1);
    if (step < 1 || step > 4) step = 1;
    state.planner = {
      step: step,
      fishId: fishId,
      waterId: waterId,
      date: opts.date || defaultPlanDate(),
      time: opts.time || 'morning',
      saved: !!opts.saved,
      planId: opts.planId || null
    };
    state.modal = { type: 'planner', id: null, routed: false };
    showPlanner();
    if (!modal.open) {
      modal.showModal();
      document.body.classList.add('modal-open');
    }
  }
  function showPlanner(focus) {
    modal.className = 'modal modal--planner';
    modalPanel.innerHTML = plannerHTML();
    modalPanel.scrollTop = 0;
    state.modal = { type: 'planner', id: null, routed: false };
    if (!modal.open) {
      modal.showModal();
      document.body.classList.add('modal-open');
    }
    setTimeout(function () { const h = $('#plannerTitle'); if (h) h.focus({ preventScroll: true }); }, 10);
  }
  function plannerHTML() {
    const p = state.planner;
    if (!p) return '';
    let body = '', foot = '';
    if (p.step === 1) { body = plannerStep1(); foot = plannerFoot(1); }
    else if (p.step === 2) { body = plannerStep2(); foot = plannerFoot(2); }
    else if (p.step === 3) { body = plannerStep3(); foot = plannerFoot(3); }
    else { const plan = buildPlan(); body = planResultHTML(plan); foot = plannerFoot(4); }
    const steps = [['1', 'Цель'], ['2', 'Место'], ['3', 'Время'], ['4', 'План']];
    let progress = '';
    steps.forEach(function (s, i) {
      const n = i + 1;
      const cls = n === p.step ? 'is-active' : n < p.step ? 'is-done' : '';
      progress += '<button type="button" class="planner-step ' + cls + '" data-action="planner-goto" data-step="' + n + '"' + (n < p.step ? '' : ' aria-disabled="true"') + '><span class="pl-num">' + s[0] + '</span>' + s[1] + '</button>';
      if (i < steps.length - 1) progress += '<span class="planner-step-sep"></span>';
    });
    return '<div class="planner-top"><button type="button" class="modal-close" data-close-modal aria-label="Закрыть планировщик">' + icon('close') + '</button><span class="eyebrow eyebrow--light">Планировщик · ' + seasonLabel().toLowerCase() + ' · ' + D.months[state.month].name + '</span><h2 id="plannerTitle" tabindex="-1">Собрать рыбалку <em>за минуту</em></h2><p>Три коротких вопроса — и готовый план: кого ловить, где, когда, с какой снастью и на что. План можно сохранить в дневник и распечатать.</p><div class="planner-progress">' + progress + '</div></div>' +
      '<div class="planner-body">' + body + '</div>' + foot;
  }
  function plannerFoot(step) {
    const p = state.planner;
    let note = '', buttons = '';
    if (step === 1) {
      note = 'Подсказка: цель можно не выбирать — подберём универсальный набор под сезон и водоём.';
      buttons = '<button type="button" class="btn btn-ghost btn-sm" data-close-modal>Отмена</button><button type="button" class="btn btn-primary" data-action="planner-next">Далее ' + icon('arrow-right') + '</button>';
    } else if (step === 2) {
      note = 'Водоём можно не выбирать — тогда план будет универсальным для сезона.';
      buttons = '<button type="button" class="btn btn-line btn-sm" data-action="planner-back">' + icon('arrow-left') + ' Назад</button><button type="button" class="btn btn-primary" data-action="planner-next">Далее ' + icon('arrow-right') + '</button>';
    } else if (step === 3) {
      note = 'Дата и время нужны для плана и дневника. Погоду и лёд проверьте отдельно перед выездом.';
      buttons = '<button type="button" class="btn btn-line btn-sm" data-action="planner-back">' + icon('arrow-left') + ' Назад</button><button type="button" class="btn btn-primary" data-action="planner-next">Составить план ' + icon('spark') + '</button>';
    } else {
      note = 'План сохраняется только в вашем браузере. Правила, лёд и погоду проверяйте перед выездом.';
      buttons = '<button type="button" class="btn btn-line btn-sm" data-action="planner-back">' + icon('arrow-left') + ' Назад</button><button type="button" class="btn btn-line btn-sm" data-action="planner-print">' + icon('print') + ' Печать</button><button type="button" class="btn btn-primary" data-action="planner-save"' + (p && p.saved ? ' disabled' : '') + '>' + icon(p && p.saved ? 'check' : 'download') + ' ' + (p && p.saved ? 'План сохранён' : 'Сохранить план') + '</button>';
    }
    return '<div class="planner-foot"><span class="planner-foot-note">' + note + '</span><div class="planner-foot-actions">' + buttons + '</div></div>';
  }
  function plannerStep1() {
    const p = state.planner;
    const quick = topFishForPlanner();
    return '<div class="planner-question"><h3>Кого будем ловить?</h3><p>Выберите цель — или доверьтесь подбору: мы возьмём самых доступных рыб сезона и составим универсальный комплект.</p></div>' +
      '<div class="planner-quick">' + quick.map(function (f) {
        return '<button type="button" class="planner-quick-btn ' + (p.fishId === f.id ? 'is-selected' : '') + '" data-action="planner-fish" data-id="' + f.id + '">' + A.fish(f.art) + '<span class="planner-quick-name">' + esc(f.name) + '<small>' + actWord(seasonActivity(f, state.season)) + ' активность · ' + esc(monthOf(state.season).name.toLowerCase()) + '</small></span></button>';
      }).join('') + '</div>' +
      '<div class="planner-divider">или выберите из всех видов</div>' +
      '<div class="planner-field-row"><div class="field" style="flex:1 1 100%"><label for="plannerFishSelect">Цель рыбалки</label><select id="plannerFishSelect"><option value="any"' + (p.fishId === 'any' ? ' selected' : '') + '>Не знаю — подберите универсальный набор</option>' + D.species.filter(function (f) { return f.planner; }).slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ru'); }).map(function (f) { return '<option value="' + f.id + '"' + (p.fishId === f.id ? ' selected' : '') + '>' + esc(f.name) + ' — ' + esc(D.groupLabels[f.group]).toLowerCase() + '</option>'; }).join('') + '</select></div></div>' +
      '<div id="plannerFishPreview" class="planner-preview">' + icon('info') + '<span>' + (p.fishId === 'any' ? 'Подберём пару самых доступных видов под выбранный сезон и водоём. Если выберете цель, план будет точнее.' : esc(D.speciesIndex[p.fishId].tagline)) + '</span></div>';
  }
  function waterOptionsHtml(selected, fishId) {
    const sorted = D.waters.slice().sort(function (a, b) { return a.distanceKm - b.distanceKm; });
    return '<option value="any"' + (selected === 'any' ? ' selected' : '') + '>Ещё не выбрал — подберите по сезону</option>' + sorted.map(function (w) {
      let suffix = ' · ≈ ' + w.distanceKm + ' км';
      let mismatch = '';
      if (fishId && fishId !== 'any' && w.fish.indexOf(fishId) === -1) { suffix += ' · вид не отмечен'; mismatch = ' mismatch'; }
      return '<option value="' + w.id + '"' + (selected === w.id ? ' selected' : '') + '>' + esc(w.name) + suffix + '</option>';
    }).join('');
  }
  function waterPreviewHtml(w, fishId, waterId) {
    if (!w || waterId === 'any') return '<div class="planner-preview">' + icon('info') + '<span>Можно не выбирать водоём: план будет универсальным. Если выберете — учтём его особенности и ограничения.</span></div>';
    const mismatch = fishId && fishId !== 'any' && w.fish.indexOf(fishId) === -1;
    return '<div class="planner-preview">' + icon(mismatch ? 'alert' : 'pin') + '<span><b>' + esc(w.name) + '</b> — ≈ ' + w.distanceKm + ' км, ' + esc(w.timeLabel || 'ориентировочно') + '. ' + esc(w.caution || w.tip) + (mismatch ? ' <b>Вид не отмечен в этом водоёме</b> — шанс ниже, лучше выбрать другую цель или место.' : '') + '</span></div>';
  }
  function plannerStep2() {
    const p = state.planner;
    const w = p.waterId !== 'any' ? D.waterIndex[p.waterId] : null;
    return '<div class="planner-question"><h3>Куда поедем?</h3><p>Выберите водоём или пропустите шаг. Для каждого известны направление, доступ, сезонная специфика и ограничения.</p></div>' +
      '<div class="planner-field-row"><div class="field" style="flex:1 1 100%"><label for="plannerWaterSelect">Водоём</label><select id="plannerWaterSelect">' + waterOptionsHtml(p.waterId, p.fishId) + '</select></div></div>' +
      '<div id="plannerWaterPreview">' + waterPreviewHtml(w, p.fishId, p.waterId) + '</div>' +
      '<div class="planner-preview">' + icon('map') + '<span>Расстояния и время — ориентировочные, от Екатеринбурга. Перед выездом проверяйте дорогу, ледовую обстановку, статус водоёма и знаки.</span></div>';
  }
  function plannerStep3() {
    const p = state.planner;
    const f = p.fishId !== 'any' ? D.speciesIndex[p.fishId] : null;
    return '<div class="planner-question"><h3>Когда выходим на воду?</h3><p>Выберите дату и время. Мы подскажем лучшие часы для выбранной цели, но решение всё равно за вами.</p></div>' +
      '<div class="planner-field-row"><div class="field"><label for="plannerDate">Дата</label><input id="plannerDate" type="date" value="' + esc(p.date) + '"></div><div class="field"><label for="plannerTime">Время выхода</label><select id="plannerTime">' + TIMES.map(function (t) { return '<option value="' + t[0] + '"' + (p.time === t[0] ? ' selected' : '') + '>' + t[1] + ' · ' + t[2] + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="planner-preview">' + icon('clock') + '<span>' + (f ? '<b>Лучшее время для цели:</b> ' + esc(f.bestTime) : 'Универсальный набор: самые стабильные окна — утро и вечер. Для судака и налима добавьте сумерки и ночь.') + '</span></div>' +
      '<div class="planner-preview">' + icon('calendar') + '<span>Выбрано: <b>' + esc(fmtWeekday(p.date)) + ', ' + esc(fmtDateHuman(p.date)) + '</b> · ' + esc(timeFull(p.time)) + ' · ' + seasonLabel().toLowerCase() + '.</span></div>';
  }
  function universalTargets(water) {
    const base = state.season === 'winter' ? ['perch', 'roach'] : ['perch', 'pike'];
    let ids = base.slice();
    if (water) {
      const inWater = ids.filter(function (id) { return water.fish.indexOf(id) !== -1; });
      if (inWater.length >= 1) ids = inWater;
      else {
        ids = D.species.filter(function (f) { return f.planner && water.fish.indexOf(f.id) !== -1; }).sort(function (a, b) { return seasonActivity(b, state.season) - seasonActivity(a, state.season); }).slice(0, 2).map(function (f) { return f.id; });
      }
    }
    return ids.map(function (id) { return D.speciesIndex[id]; }).filter(Boolean);
  }
  function buildPlan() {
    const p = state.planner;
    const season = state.season;
    const water = p.waterId && p.waterId !== 'any' ? D.waterIndex[p.waterId] : null;
    const isUniversal = !p.fishId || p.fishId === 'any';
    let targets;
    if (isUniversal) targets = universalTargets(water);
    else targets = [D.speciesIndex[p.fishId]].filter(Boolean);
    if (!targets.length) targets = [D.speciesIndex.perch];
    const primary = targets[0];
    const secondary = targets[1] || null;
    // Снасти: из каталога, подходящие под сезон и цель
    let tacklePool = D.tackles.filter(function (t) { return t.seasons.indexOf(season) !== -1 && targets.some(function (f) { return t.targetIds.indexOf(f.id) !== -1; }); });
    tacklePool = tacklePool.slice().sort(function (a, b) {
      const ac = targets.reduce(function (n, f) { return n + (a.targetIds.indexOf(f.id) !== -1 ? 1 : 0); }, 0);
      const bc = targets.reduce(function (n, f) { return n + (b.targetIds.indexOf(f.id) !== -1 ? 1 : 0); }, 0);
      return bc - ac;
    });
    if (!tacklePool.length) tacklePool = D.tackles.filter(function (t) { return t.seasons.indexOf(season) !== -1; });
    const tackles = tacklePool.slice(0, 2);
    // Наживки / приманки
    let baitPool = D.baits.filter(function (b) { return b.seasons.indexOf(season) !== -1 && targets.some(function (f) { return b.targets.indexOf(f.id) !== -1; }); });
    baitPool = baitPool.slice().sort(function (a, b) {
      const ac = targets.reduce(function (n, f) { return n + (a.targets.indexOf(f.id) !== -1 ? 1 : 0); }, 0);
      const bc = targets.reduce(function (n, f) { return n + (b.targets.indexOf(f.id) !== -1 ? 1 : 0); }, 0);
      return bc - ac;
    });
    let baits = baitPool.slice(0, 4);
    if (!baits.length) baits = D.baits.filter(function (b) { return b.seasons.indexOf(season) !== -1; }).slice(0, 3);
    let lurePool = D.lures.filter(function (l) { return l.seasons.indexOf(season) !== -1 && targets.some(function (f) { return l.targets.indexOf(f.id) !== -1; }); });
    let lures = lurePool.slice(0, 3);
    if (!lures.length) lures = D.lures.filter(function (l) { return l.seasons.indexOf(season) !== -1; }).slice(0, 2);
    // Чек-лист: ключевые пункты сезона
    let checks = [];
    const cl = D.checklists[season] || [];
    const safety = cl.find(function (g) { return g.id === (season === 'winter' ? 'w_safety' : 's_safety'); });
    const gear = cl.find(function (g) { return g.id === (season === 'winter' ? 'w_gear' : 's_gear'); });
    const bait = cl.find(function (g) { return g.id === (season === 'winter' ? 'w_bait' : 's_bait'); });
    if (safety) checks = checks.concat(safety.items.slice(0, 5).map(function (i) { return i.label; }));
    if (gear) checks = checks.concat(gear.items.slice(0, 4).map(function (i) { return i.label; }));
    if (bait) checks = checks.concat(bait.items.slice(0, 2).map(function (i) { return i.label; }));
    // Предупреждения
    const warnings = [];
    if (water) {
      if (water.caution) warnings.push(water.caution);
      if (isUniversal) { /* ограничения уже в caution */ } else if (water.fish.indexOf(primary.id) === -1) warnings.push('Вид «' + primary.name + '» не отмечен в этом водоёме — шанс ниже; выберите другую цель или место.');
    }
    if (primary.caution) warnings.push(primary.caution);
    if (isUniversal && secondary && secondary.caution) warnings.push(secondary.caution);
    if (season === 'winter') warnings.push('Выезд на лёд на технике вне официальной переправы запрещён. Проверьте муниципальные запреты, знаки и фактическую толщину льда; в Екатеринбурге выход на лёд — только в оборудованных местах.');
    else warnings.push('Проверьте нерестовый запрет и ограничения своего водоёма. В лесу и у воды — защита от клещей, на лодке — спасательный жилет; в грозу на воду не выходите.');
    if (isUniversal && secondary) warnings.push('Универсальный набор рассчитан на ' + targets.map(function (t) { return t.name.toLowerCase(); }).join(' и ') + '. Проверьте ограничения по каждому виду.');
    // Тактика
    let tactic = primary.tactics[season] || '';
    if (isUniversal && secondary) tactic = 'Основная цель — ' + primary.name.toLowerCase() + '. ' + tactic + ' Если рядом активна ' + secondary.name.toLowerCase() + ', попробуйте: ' + (secondary.tactics[season] || '').split('. ')[0] + '.';
    const date = p.date || defaultPlanDate();
    return {
      season: season, isUniversal: isUniversal, targets: targets, primary: primary, secondary: secondary, water: water,
      date: date, time: p.time, timeLabel: timeFull(p.time), dateLabel: fmtDateHuman(date), weekday: fmtWeekday(date),
      tackles: tackles, baits: baits, lures: lures, checks: checks, warnings: warnings, tactic: tactic,
      where: primary.where[season] || '', bestTime: primary.bestTime || '', before: primary.limit || ''
    };
  }
  function planResultHTML(plan) {
    const p = state.planner;
    const primary = plan.primary;
    const names = plan.targets.map(function (t) { return t.name; });
    const title = plan.isUniversal ? 'Универсальный набор: <em>' + esc(names.join(' и ')) + '</em>' : esc(primary.name) + (plan.water ? ' · <em>' + esc(plan.water.name) + '</em>' : '');
    const tackleText = plan.tackles.map(function (t) { return t.name; }).join(' · ');
    const baits = plan.baits.map(function (b) { return '<span class="tag">' + esc(b.name) + '</span>'; }).join('');
    const lures = plan.lures.map(function (l) { return '<span class="tag">' + esc(l.name) + '</span>'; }).join('');
    const uniqueWarn = plan.warnings.filter(function (w, i, arr) { return w && arr.indexOf(w) === i; });
    return '<div class="plan-result-hero"><div class="plan-result-hero-copy"><div class="plan-result-kicker"><span class="tag">' + icon('calendar') + ' ' + esc(plan.weekday) + ', ' + esc(plan.dateLabel) + '</span><span class="tag">' + icon('clock') + ' ' + esc(plan.timeLabel) + '</span><span class="tag">' + icon(plan.season === 'winter' ? 'snow' : 'sun') + ' ' + seasonLabel(plan.season).toLowerCase() + '</span>' + (plan.isUniversal ? '<span class="tag">' + icon('spark') + ' подбор</span>' : '') + '</div><h3>' + title + '</h3><p class="plan-result-sub">' + (plan.water ? esc(plan.water.typeLabel) + ' · ≈ ' + plan.water.distanceKm + ' км от Екатеринбурга · ' + esc(plan.water.timeLabel || '') : 'Водоём не выбран — используйте план как универсальную основу и выберите место по разделу «Водоёмы».') + '</p></div><div class="plan-result-art">' + A.fish(primary.art) + '</div></div>' +
      '<div class="plan-grid">' +
        '<div class="plan-block plan-block--wide"><h4>' + icon('target') + ' Цель и место</h4><p><b>' + esc(names.join(' · ')) + '</b>' + (plan.isUniversal ? ' — универсальный набор на ' + seasonLabel(plan.season).toLowerCase() + '.' : ' — целенаправленная ловля.') + (plan.water ? ' Водоём: ' + esc(plan.water.name) + '. ' + esc(plan.water.caution || plan.water.tip) : ' Водоём не выбран; проверьте его ограничения перед выездом.') + '</p></div>' +
        '<div class="plan-block"><h4>' + icon('hook') + ' Снасть</h4><p>' + esc(tackleText || 'Подберите снасть в разделе «Снасти».') + '</p>' + (plan.tackles[0] ? '<ul>' + plan.tackles[0].components.slice(0, 3).map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' : '') + '</div>' +
        '<div class="plan-block"><h4>' + icon('bloodworm') + ' На что ловить</h4><div class="tags">' + baits + (lures ? lures : '') + '</div><p style="margin-top:6px">' + (plan.season === 'winter' ? 'Зимой начинайте с мотыля или мормыша; если рыба пассивна — уменьшайте насадку и добавляйте паузы.' : 'Летом чередуйте наживку и приманку; подбирайте размер под активность рыбы.') + '</p></div>' +
        '<div class="plan-block plan-block--wide"><h4>' + icon('pin') + ' Где искать</h4><p>' + esc(plan.where) + '</p></div>' +
        '<div class="plan-block plan-block--wide"><h4>' + icon('route') + ' Тактика</h4><p>' + esc(plan.tactic) + '</p></div>' +
        '<div class="plan-block plan-block--wide"><h4>' + icon('clock') + ' Лучшее время</h4><p>' + esc(plan.bestTime) + ' Вы выбрали: <b>' + esc(plan.timeLabel) + '</b>.</p></div>' +
        '<div class="plan-block plan-block--wide"><h4>' + icon('notebook') + ' Что взять с собой</h4><div class="plan-checklist">' + plan.checks.map(function (c) { return '<span class="plan-check">' + esc(c) + '</span>'; }).join('') + '</div><p style="margin-top:7px;font-size:11px;color:var(--muted)">Полный чек-лист — в разделе «Правила → Чек-лист».</p></div>' +
      '</div>' +
      (uniqueWarn.length ? '<div class="plan-warning">' + icon('alert') + '<span><b>Важно.</b> ' + esc(uniqueWarn.join(' ')) + '</span></div>' : '') +
      '<div class="plan-saved-note" id="planSavedNote" ' + (p.saved ? '' : 'hidden') + '>' + icon('check') + ' План сохранён в дневник. <button type="button" class="link-btn" data-action="planner-to-journal" style="font-size:12px">Открыть дневник ' + icon('arrow-right', 'ico--sm') + '</button></div>';
  }
  function plannerNext() {
    const p = state.planner;
    if (!p) return;
    if (p.step === 1) { if (!p.fishId) p.fishId = 'any'; p.step = 2; showPlanner(); }
    else if (p.step === 2) { p.step = 3; showPlanner(); }
    else if (p.step === 3) {
      if (!p.date) p.date = defaultPlanDate();
      p.saved = false;
      p.step = 4;
      showPlanner();
    }
  }
  function plannerBack() {
    const p = state.planner;
    if (!p) return;
    if (p.step > 1) { p.saved = false; p.step -= 1; showPlanner(); }
  }
  function savePlan() {
    const p = state.planner;
    if (!p || p.saved) return;
    const id = 'plan-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    const plan = { id: id, createdAt: new Date().toISOString(), season: p.season || state.season, fishId: p.fishId, waterId: p.waterId, date: p.date, time: p.time };
    plans.unshift(plan);
    if (plans.length > 30) plans = plans.slice(0, 30);
    writeLS('ulov:plans', plans);
    p.saved = true;
    p.planId = id;
    showPlanner();
    toast('План сохранён в дневник');
  }
  function printPlan() {
    const plan = buildPlan();
    const names = plan.targets.map(function (t) { return t.name; });
    const html = '<div class="print-kicker">УЛОВ · ПЛАН РЫБАЛКИ · СВЕРДЛОВСКАЯ ОБЛАСТЬ</div>' +
      '<h1>' + (plan.isUniversal ? 'Универсальный набор' : names.join(' / ')) + (plan.water ? ' — ' + plan.water.name : '') + '</h1>' +
      '<div class="print-sub">' + esc(plan.weekday) + ', ' + esc(plan.dateLabel) + ' · ' + esc(plan.timeLabel) + ' · ' + esc(seasonLabel(plan.season)) + '</div>' +
      '<div class="print-grid"><div><h2>Цель</h2><p>' + esc(names.join(', ')) + '</p><h2>Место</h2><p>' + esc(plan.water ? plan.water.name + ' · ≈ ' + plan.water.distanceKm + ' км · ' + plan.water.timeLabel : 'Водоём не выбран') + '</p><h2>Снасть</h2><p>' + esc(plan.tackles.map(function (t) { return t.name; }).join('; ') || '—') + '</p><h2>На что ловить</h2><p>' + esc(plan.baits.map(function (b) { return b.name; }).concat(plan.lures.map(function (l) { return l.name; })).join(', ') || '—') + '</p></div><div><h2>Где искать</h2><p>' + esc(plan.where) + '</p><h2>Тактика</h2><p>' + esc(plan.tactic) + '</p><h2>Лучшее время</h2><p>' + esc(plan.bestTime) + '</p></div></div>' +
      '<h2>Что взять с собой</h2><p>' + plan.checks.map(function (c) { return '<span class="print-check">' + esc(c) + '</span>'; }).join(' ') + '</p>' +
      '<h2>Важно</h2><div class="print-warn">' + esc(plan.warnings.filter(function (w, i, arr) { return w && arr.indexOf(w) === i; }).join(' ')) + '</div>' +
      '<footer>Улов — полевой атлас рыбака Свердловской области. План носит рекомендательный характер. Перед выездом проверьте актуальные правила, ледовую обстановку, погоду и знаки на водоёме. Экстренный номер — 112.</footer>';
    const area = $('#printArea');
    if (area) area.innerHTML = html;
    window.print();
  }
  function openPlanById(id) {
    const plan = plans.find(function (p) { return p.id === id; });
    if (!plan) return;
    if (plan.season !== state.season) applySeason(plan.season);
    openPlanner({ fishId: plan.fishId, waterId: plan.waterId, date: plan.date, time: plan.time, step: 4, saved: true, planId: plan.id });
  }

  /* ============================ Дневник: форма улова ============================ */
  function openCatchForm(entry) {
    const editing = !!entry;
    const e = entry || { date: isoLocal(new Date()), count: 1, released: false };
    const speciesOpts = D.species.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ru'); }).map(function (f) {
      return '<option value="' + f.id + '"' + (e.speciesId === f.id ? ' selected' : '') + '>' + esc(f.name) + (f.protected ? ' (охрана/ограничения)' : '') + '</option>';
    }).join('');
    const waterOpts = D.waters.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ru'); }).map(function (w) {
      return '<option value="' + w.id + '"' + (e.waterId === w.id ? ' selected' : '') + '>' + esc(w.name) + ' · ' + esc(w.direction) + '</option>';
    }).join('');
    const diet = D.baits.map(function (b) { return b.name; }).concat(D.lures.map(function (l) { return l.name; })).concat(D.tackles.map(function (t) { return t.name; }));
    const html = modalTopbar('Дневник · ' + (editing ? 'редактировать улов' : 'новый улов'), 'notebook') +
      '<div class="modal-body" style="padding-top:18px"><div class="planner-question"><h3>' + (editing ? 'Исправить запись' : 'Записать улов') + '</h3><p>Заполните то, что помните. Вид и дата обязательны, остальное — по желанию. Всё останется в вашем браузере.</p></div>' +
      '<form id="catchForm" novalidate><input type="hidden" name="id" value="' + esc(e.id || '') + '">' +
        '<div class="form-grid">' +
          '<div class="field"><label for="catchSpecies">Вид рыбы *</label><select id="catchSpecies" name="speciesId" required><option value="">Выберите вид</option>' + speciesOpts + '</select></div>' +
          '<div class="field"><label for="catchWater">Водоём</label><select id="catchWater" name="waterId"><option value="">Не указывать / другое место</option>' + waterOpts + '</select></div>' +
          '<div class="field"><label for="catchDate">Дата *</label><input id="catchDate" name="date" type="date" value="' + esc(e.date || isoLocal(new Date())) + '" required></div>' +
          '<div class="field"><label for="catchCount">Количество, шт.</label><input id="catchCount" name="count" type="number" min="1" max="99" step="1" inputmode="numeric" value="' + esc(e.count || 1) + '"></div>' +
          '<div class="field"><label for="catchLength">Длина, см</label><input id="catchLength" name="length" type="number" min="1" max="300" step="0.1" inputmode="decimal" placeholder="например, 32" value="' + esc(e.length || '') + '"></div>' +
          '<div class="field"><label for="catchWeight">Вес, г</label><input id="catchWeight" name="weight" type="number" min="1" max="100000" step="1" inputmode="numeric" placeholder="например, 450" value="' + esc(e.weight || '') + '"></div>' +
          '<div class="field field--full"><label for="catchBait">Наживка или приманка</label><input id="catchBait" name="bait" list="baitDatalist" placeholder="например, мотыль, вертушка №2…" value="' + esc(e.bait || '') + '"><datalist id="baitDatalist">' + diet.map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('') + '</datalist></div>' +
          '<div class="field field--full"><label for="catchNotes">Заметка</label><textarea id="catchNotes" name="notes" rows="3" placeholder="Место, погода, проводка, что сработало…">' + esc(e.notes || '') + '</textarea></div>' +
          '<div class="field field--full"><label class="form-check"><input type="checkbox" name="released"' + (e.released ? ' checked' : '') + '><span>Отпустил(а) рыбу живой — вернулась в воду</span></label></div>' +
          '<div class="form-error field--full" id="catchError" hidden></div>' +
        '</div>' +
        '<div class="form-actions"><span class="form-actions-note">Запись видна только вам. Никакие данные не уходят в сеть.</span><button type="button" class="btn btn-line" data-close-modal>Отмена</button><button type="submit" class="btn btn-primary">' + icon('check') + ' ' + (editing ? 'Сохранить изменения' : 'Сохранить улов') + '</button></div>' +
      '</form></div>';
    state.modal = { type: 'catch', id: editing ? entry.id : null, routed: false };
    openModal(html, 'modal--form');
    setTimeout(function () { const el = $('#catchSpecies'); if (el) el.focus({ preventScroll: true }); }, 80);
  }
  function saveCatchFromForm(form) {
    const fd = new FormData(form);
    const id = String(fd.get('id') || '');
    const speciesId = String(fd.get('speciesId') || '');
    const date = String(fd.get('date') || '');
    const err = $('#catchError');
    if (!speciesId || !date) {
      if (err) { err.hidden = false; err.textContent = 'Выберите вид рыбы и укажите дату — это обязательные поля.'; }
      return;
    }
    const sp = D.speciesIndex[speciesId];
    const entry = {
      id: id || ('catch-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
      speciesId: speciesId,
      speciesName: sp ? sp.name : '',
      waterId: String(fd.get('waterId') || ''),
      date: date,
      count: Math.max(1, Math.min(99, parseInt(fd.get('count'), 10) || 1)),
      length: String(fd.get('length') || '').trim(),
      weight: String(fd.get('weight') || '').trim(),
      bait: String(fd.get('bait') || '').trim(),
      notes: String(fd.get('notes') || '').trim(),
      released: !!fd.get('released')
    };
    if (id) {
      const idx = journal.findIndex(function (j) { return j.id === id; });
      if (idx !== -1) journal[idx] = entry; else journal.unshift(entry);
    } else {
      journal.unshift(entry);
    }
    writeLS('ulov:journal', journal);
    closeModal(true);
    if (state.view !== 'journal') { state.view = 'journal'; history.replaceState(null, '', '#journal'); updateNav(); }
    renderView();
    toast(id ? 'Запись обновлена' : 'Улов добавлен в дневник');
  }

  /* ============================ Данные дневника ============================ */
  function exportData() {
    const bundle = { app: 'ulov', version: 1, exportedAt: new Date().toISOString(), journal: journal, plans: plans, favorites: Array.from(favorites), checklist: checklist };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ulov-dnevnik-' + isoLocal(new Date()) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
    toast('Файл дневника сохранён');
  }
  function importDataFromFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        if (!data || data.app !== 'ulov' || !Array.isArray(data.journal)) throw new Error('bad format');
        if (!window.confirm('Импорт заменит текущие записи дневника, планы, избранное и чек-лист. Продолжить?')) return;
        journal = data.journal;
        plans = Array.isArray(data.plans) ? data.plans : [];
        favorites = new Set(Array.isArray(data.favorites) ? data.favorites : []);
        checklist = data.checklist && typeof data.checklist === 'object' ? data.checklist : { winter: [], summer: [] };
        if (!Array.isArray(checklist.winter)) checklist.winter = [];
        if (!Array.isArray(checklist.summer)) checklist.summer = [];
        writeLS('ulov:journal', journal); writeLS('ulov:plans', plans); writeLS('ulov:favorites', Array.from(favorites)); writeLS('ulov:checklist', checklist);
        updateFavoriteButtons();
        renderView();
        toast('Данные импортированы');
      } catch (e) {
        toast('Не удалось прочитать файл. Нужен JSON, экспортированный из «Улова».');
      }
    };
    reader.readAsText(file);
  }

  /* ============================ Навигация и сезоны ============================ */
  const VIEWS = { home: renderHome, fish: renderFishView, waters: renderWatersView, gear: renderGearView, season: renderSeasonView, kitchen: renderKitchenView, rules: renderRulesView, journal: renderJournalView };
  const TITLES = { home: 'Улов — атлас рыбака Свердловской области', fish: 'Атлас рыб — Улов', waters: 'Водоёмы — Улов', gear: 'Снасти и наживки — Улов', season: 'Календарь сезона — Улов', kitchen: 'Кухня и обработка улова — Улов', rules: 'Правила и безопасность — Улов', journal: 'Мой дневник — Улов' };
  function updateSeasonButtons() {
    $$('[data-season-btn]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.seasonBtn === state.season ? 'true' : 'false'); });
    const tc = $('#themeColor');
    if (tc) tc.setAttribute('content', state.season === 'winter' ? '#0b151a' : '#f1ecdf');
    document.documentElement.dataset.season = state.season;
  }
  function applySeason(season) {
    state.season = season;
    writeLS('ulov:season', season);
    if (D.months[state.month].season !== season) state.month = season === 'winter' ? 0 : 6;
    updateSeasonButtons();
  }
  function setSeason(season) {
    if (season !== 'winter' && season !== 'summer') return;
    if (state.season === season) return;
    applySeason(season);
    refreshViewKeepScroll();
  }
  function refreshViewKeepScroll() {
    const y = window.scrollY;
    renderView();
    window.scrollTo(0, y);
  }
  function renderView() {
    const fn = VIEWS[state.view] || VIEWS.home;
    const view = $('#view');
    view.innerHTML = fn();
    state.rendered = true;
    if (state.view === 'fish') renderFishGrid();
    if (state.view === 'waters') renderWatersResults();
    if (state.view === 'kitchen') renderRecipeGrid();
    updateSeasonButtons();
    updateFavoriteButtons();
  }
  function updateNav() {
    $$('.main-nav a[data-nav]').forEach(function (a) { a.classList.toggle('is-active', a.dataset.nav === state.view); });
    document.title = TITLES[state.view] || TITLES.home;
    const active = $('.main-nav a.is-active');
    if (active && active.scrollIntoView) {
      try {
        const nav = $('.main-nav');
        if (nav && nav.scrollWidth > nav.clientWidth + 4) {
          nav.scrollTo({ left: Math.max(0, active.offsetLeft - 16), behavior: 'smooth' });
        }
      } catch (e) {}
    }
  }
  function closeDetailForRoute() {
    if (state.modal.type && state.modal.type !== 'planner' && state.modal.type !== 'catch' && state.modal.type !== 'sources') {
      const wasRouted = state.modal.type === 'species' || state.modal.type === 'water';
      if (modal.open) modal.close();
      document.body.classList.remove('modal-open');
      state.modal = { type: null, id: null, routed: false };
      return wasRouted;
    }
    return false;
  }
  function route() {
    const raw = location.hash.replace(/^#\/?/, '');
    const pieces = raw.split('/');
    let view = pieces[0] || 'home';
    if (!VIEWS[view]) view = 'home';
    let param = '';
    try { param = decodeURIComponent(pieces.slice(1).join('/') || ''); } catch (e) { param = ''; }
    const prevView = state.view;
    const changed = prevView !== view || !state.rendered;
    state.view = view;
    if (state.modal.type) {
      const keep = (view === 'fish' && state.modal.type === 'species') || (view === 'waters' && state.modal.type === 'water');
      if (!(keep && param)) closeModal(false);
    }
    if (changed) {
      window.scrollTo(0, 0);
      renderView();
    }
    updateNav();
    if (param && view === 'fish' && D.speciesIndex[param]) {
      state.modal.routed = true;
      openSpecies(param);
      updateNav();
    } else if (param && view === 'waters' && D.waterIndex[param]) {
      state.modal.routed = true;
      openWater(param);
      updateNav();
    } else if (param && (view === 'fish' || view === 'waters')) {
      history.replaceState(null, '', '#' + view);
    }
  }
  function navigate(hash) {
    if (location.hash === '#' + hash) { route(); } else { location.hash = hash; }
  }

  /* ============================ Обновление избранного ============================ */
  function updateFavoriteButtons() {
    $$('[data-action="toggle-favorite"]').forEach(function (btn) {
      const id = btn.dataset.favId;
      const fav = isFavorite(id);
      btn.classList.toggle('is-active', fav);
      btn.setAttribute('aria-pressed', fav ? 'true' : 'false');
      const label = btn.querySelector('.fav-label');
      if (label) label.textContent = fav ? 'В избранном' : 'В избранное';
      if (!label) btn.setAttribute('aria-label', fav ? 'Убрать из избранного' : 'В избранное');
    });
  }
  function toggleFavorite(id) {
    if (!id) return;
    const f = D.speciesIndex[id];
    if (favorites.has(id)) { favorites.delete(id); toast('Убрано из избранного'); }
    else { favorites.add(id); toast(f ? f.name + ' — в избранном' : 'Добавлено в избранное'); }
    writeLS('ulov:favorites', Array.from(favorites));
    updateFavoriteButtons();
    if (state.view === 'journal') refreshViewKeepScroll();
  }

  /* ============================ Обработчики ============================ */
  document.addEventListener('click', function (ev) {
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t) return;
    const seasonBtn = t.closest('[data-season-btn]');
    if (seasonBtn) { ev.preventDefault(); setSeason(seasonBtn.dataset.seasonBtn); return; }
    const monthBtn = t.closest('[data-month]');
    if (monthBtn) {
      const idx = parseInt(monthBtn.dataset.month, 10);
      if (!isNaN(idx) && D.months[idx]) {
        state.month = idx;
        const s = D.months[idx].season;
        if (s !== state.season) { state.season = s; writeLS('ulov:season', s); }
        updateSeasonButtons();
        refreshViewKeepScroll();
      }
      return;
    }
    const closeBtn = t.closest('[data-close-modal]');
    if (closeBtn) { ev.preventDefault(); closeModal(true); return; }
    const sourcesBtn = t.closest('[data-open-sources]');
    if (sourcesBtn) { ev.preventDefault(); openSources(); return; }
    const rulesTabBtn = t.closest('[data-open-rules-tab]');
    if (rulesTabBtn) {
      ev.preventDefault();
      state.rules.tab = rulesTabBtn.dataset.openRulesTab || 'safety';
      if (location.hash === '#rules') { renderView(); window.scrollTo(0, 0); } else { location.hash = 'rules'; }
      return;
    }
    const safetyLink = t.closest('[data-open-rules-safety]');
    if (safetyLink) {
      ev.preventDefault();
      state.rules.tab = 'safety';
      if (location.hash === '#rules') { renderView(); window.scrollTo(0, 0); } else { location.hash = 'rules'; }
      return;
    }
    const actionEl = t.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (action === 'toggle-favorite') { ev.preventDefault(); ev.stopPropagation(); toggleFavorite(actionEl.dataset.favId); return; }
      if (action === 'open-sources') { ev.preventDefault(); openSources(); return; }
      if (action === 'reset-fish-filters') {
        state.fish = { q: '', group: 'all', sort: 'activity' };
        renderView(); return;
      }
      if (action === 'reset-water-filters') {
        state.waters = { q: '', type: 'all', direction: 'all', distance: 'all', transport: 'all' };
        renderView(); return;
      }
      if (action === 'add-catch') { ev.preventDefault(); openCatchForm(null); return; }
      if (action === 'edit-catch') {
        ev.preventDefault();
        const entry = journal.find(function (j) { return j.id === actionEl.dataset.id; });
        if (entry) openCatchForm(entry);
        return;
      }
      if (action === 'delete-catch') {
        ev.preventDefault();
        if (!window.confirm('Удалить эту запись из дневника?')) return;
        journal = journal.filter(function (j) { return j.id !== actionEl.dataset.id; });
        writeLS('ulov:journal', journal);
        refreshViewKeepScroll();
        toast('Запись удалена');
        return;
      }
      if (action === 'delete-plan') {
        ev.preventDefault();
        if (!window.confirm('Удалить сохранённый план?')) return;
        plans = plans.filter(function (p) { return p.id !== actionEl.dataset.id; });
        writeLS('ulov:plans', plans);
        refreshViewKeepScroll();
        toast('План удалён');
        return;
      }
      if (action === 'open-plan') { ev.preventDefault(); openPlanById(actionEl.dataset.id); return; }
      if (action === 'export-data') { ev.preventDefault(); exportData(); return; }
      if (action === 'import-data') { ev.preventDefault(); const f = $('#importFile'); if (f) f.click(); return; }
      if (action === 'clear-data') {
        ev.preventDefault();
        if (!window.confirm('Сбросить все записи дневника, планы, избранное и чек-листы? Это действие нельзя отменить.')) return;
        journal = []; plans = []; favorites = new Set(); checklist = { winter: [], summer: [] };
        writeLS('ulov:journal', journal); writeLS('ulov:plans', plans); writeLS('ulov:favorites', []); writeLS('ulov:checklist', checklist);
        renderView(); toast('Данные сброшены'); return;
      }
      if (action === 'reset-checklist') {
        ev.preventDefault();
        checklist[state.season] = [];
        writeLS('ulov:checklist', checklist);
        refreshViewKeepScroll();
        toast('Отметки чек-листа сброшены'); return;
      }
      if (action === 'planner-fish') {
        state.planner.fishId = actionEl.dataset.id;
        syncPlannerFish(actionEl.dataset.id);
        return;
      }
      if (action === 'planner-next') { ev.preventDefault(); plannerNext(); return; }
      if (action === 'planner-back') { ev.preventDefault(); plannerBack(); return; }
      if (action === 'planner-goto') {
        const n = parseInt(actionEl.dataset.step, 10);
        if (state.planner && n < state.planner.step) { state.planner.step = n; state.planner.saved = false; showPlanner(); }
        return;
      }
      if (action === 'planner-save') { ev.preventDefault(); savePlan(); return; }
      if (action === 'planner-print') { ev.preventDefault(); printPlan(); return; }
      if (action === 'planner-to-journal') {
        ev.preventDefault(); closeModal(false);
        if (location.hash === '#journal') { renderView(); window.scrollTo(0, 0); } else { location.hash = 'journal'; }
        return;
      }
      if (action === 'open-checklist') {
        ev.preventDefault(); closeModal(false); state.rules.tab = 'checklist';
        if (location.hash === '#rules') { renderView(); window.scrollTo(0, 0); } else { location.hash = 'rules'; }
        return;
      }
    }
    const plannerBtn = t.closest('[data-open-planner]');
    if (plannerBtn) {
      ev.preventDefault();
      const opts = {};
      if (plannerBtn.dataset.fish) opts.fishId = plannerBtn.dataset.fish;
      else if (state.modal.type === 'species') opts.fishId = state.modal.id;
      if (plannerBtn.dataset.water) opts.waterId = plannerBtn.dataset.water;
      else if (state.modal.type === 'water') opts.waterId = state.modal.id;
      if (modal.open) closeModal(true);
      openPlanner(opts);
      return;
    }
    const fishEl = t.closest('[data-fish]');
    if (fishEl) {
      const target = fishEl.closest('a[href^="#fish/"]');
      if (target) return; // нативный переход по ссылке
      ev.preventDefault();
      const id = fishEl.dataset.fish;
      if (D.speciesIndex[id]) {
        if (location.hash === '#fish/' + id) { state.modal.routed = true; openSpecies(id); } else { location.hash = 'fish/' + id; }
      }
      return;
    }
    const waterEl = t.closest('[data-water]');
    if (waterEl) {
      const target = waterEl.closest('a[href^="#waters/"]');
      if (target) return;
      ev.preventDefault();
      const id = waterEl.dataset.water;
      if (D.waterIndex[id]) {
        if (location.hash === '#waters/' + id) { state.modal.routed = true; openWater(id); } else { location.hash = 'waters/' + id; }
      }
      return;
    }
    const baitEl = t.closest('[data-bait]');
    if (baitEl) { ev.preventDefault(); openGearInfo(baitEl.dataset.bait); return; }
    const gearTab = t.closest('[data-gear-tab]');
    if (gearTab) { ev.preventDefault(); state.gear.tab = gearTab.dataset.gearTab; refreshViewKeepScroll(); return; }
    const baitFilter = t.closest('[data-bait-filter]');
    if (baitFilter) { ev.preventDefault(); state.gear.bait = baitFilter.dataset.baitFilter; refreshViewKeepScroll(); return; }
    const lureFilter = t.closest('[data-lure-filter]');
    if (lureFilter) { ev.preventDefault(); state.gear.lure = lureFilter.dataset.lureFilter; refreshViewKeepScroll(); return; }
    const fishGroup = t.closest('[data-fish-group]');
    if (fishGroup) {
      state.fish.group = fishGroup.dataset.fishGroup;
      $$('[data-fish-group]').forEach(function (b) { b.classList.toggle('is-active', b === fishGroup); });
      renderFishGrid();
      return;
    }
    const rulesTab = t.closest('[data-rules-tab]');
    if (rulesTab) {
      ev.preventDefault();
      state.rules.tab = rulesTab.dataset.rulesTab;
      refreshViewKeepScroll();
      return;
    }
    if (t.closest('[data-install-app]')) {
      ev.preventDefault();
      if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; $$('[data-install-app]').forEach(function (b) { b.hidden = true; }); }
      else toast('Откройте меню браузера и выберите «Установить приложение» или «На экран „Домой“».');
    }
  });

  // Клавиатура: карточки-строки таблиц, точки карты
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t) return;
    if (t.matches('tr[data-fish], tr[data-fish] td, .map-point')) {
      const fishEl = t.closest('tr[data-fish]');
      if (fishEl) { ev.preventDefault(); location.hash = 'fish/' + fishEl.dataset.fish; return; }
      const mapEl = t.closest('.map-point');
      if (mapEl) { ev.preventDefault(); location.hash = 'waters/' + mapEl.dataset.water; }
    }
  });

  document.addEventListener('change', function (ev) {
    const t = ev.target;
    if (!t) return;
    if (t.id === 'fishSort') { state.fish.sort = t.value; renderFishGrid(); return; }
    if (t.id === 'waterType') { state.waters.type = t.value; renderWatersResults(); return; }
    if (t.id === 'waterDirection') { state.waters.direction = t.value; renderWatersResults(); return; }
    if (t.id === 'waterDistance') { state.waters.distance = t.value; renderWatersResults(); return; }
    if (t.id === 'waterTransport') { state.waters.transport = t.value; renderWatersResults(); return; }
    if (t.id === 'recipeFish') { state.kitchen.fish = t.value; renderRecipeGrid(); return; }
    if (t.id === 'importFile') { importDataFromFile(t.files && t.files[0]); t.value = ''; return; }
    if (t.matches('input[data-check-id]')) {
      const season = t.dataset.checkSeason || state.season;
      const id = t.dataset.checkId;
      if (!Array.isArray(checklist[season])) checklist[season] = [];
      if (t.checked) { if (checklist[season].indexOf(id) === -1) checklist[season].push(id); }
      else { checklist[season] = checklist[season].filter(function (x) { return x !== id; }); }
      writeLS('ulov:checklist', checklist);
      updateChecklistUI();
      return;
    }
    if (t.id === 'plannerFishSelect') {
      const val = t.value || 'any';
      state.planner.fishId = val;
      syncPlannerFish(val);
      return;
    }
    if (t.id === 'plannerWaterSelect') {
      state.planner.waterId = t.value || 'any';
      const prev = $('#plannerWaterPreview');
      if (prev) prev.innerHTML = waterPreviewHtml(state.planner.waterId !== 'any' ? D.waterIndex[state.planner.waterId] : null, state.planner.fishId, state.planner.waterId);
      return;
    }
    if (t.id === 'plannerDate') { state.planner.date = t.value || defaultPlanDate(); return; }
    if (t.id === 'plannerTime') { state.planner.time = t.value || 'morning'; return; }
  });

  document.addEventListener('input', function (ev) {
    const t = ev.target;
    if (!t) return;
    if (t.id === 'fishSearch') { state.fish.q = t.value; renderFishGrid(); return; }
    if (t.id === 'waterSearch') { state.waters.q = t.value; renderWatersResults(); return; }
  });

  document.addEventListener('submit', function (ev) {
    if (ev.target && ev.target.id === 'catchForm') {
      ev.preventDefault();
      saveCatchFromForm(ev.target);
    }
  });

  function syncPlannerFish(val) {
    const quick = $$('.planner-quick-btn');
    quick.forEach(function (b) { b.classList.toggle('is-selected', b.dataset.id === val); });
    const sel = $('#plannerFishSelect');
    if (sel && sel.value !== val) sel.value = val;
    const prev = $('#plannerFishPreview');
    if (prev) {
      const f = val !== 'any' ? D.speciesIndex[val] : null;
      prev.innerHTML = icon('info') + '<span>' + (f ? esc(f.tagline) : 'Подберём пару самых доступных видов под выбранный сезон и водоём. Если выберете цель, план будет точнее.') + '</span>';
    }
  }

  // Закрытие диалога по клику на фон и Esc
  if (modal) {
    modal.addEventListener('cancel', function (ev) { ev.preventDefault(); closeModal(true); });
    modal.addEventListener('click', function (ev) { if (ev.target === modal) closeModal(true); });
    modal.addEventListener('close', function () { document.body.classList.remove('modal-open'); });
  }
  window.addEventListener('hashchange', route);

  // PWA: установка и офлайн
  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    deferredInstall = ev;
    $$('[data-install-app]').forEach(function (b) { b.hidden = false; });
  });
  window.addEventListener('appinstalled', function () {
    deferredInstall = null;
    $$('[data-install-app]').forEach(function (b) { b.hidden = true; });
    toast('«Улов» установлен — теперь доступен с домашнего экрана');
  });
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* офлайн-режим недоступен — не мешаем работе */ });
    });
  }

  /* ============================ Старт ============================ */
  updateSeasonButtons();
  if (!location.hash) history.replaceState(null, '', '#home');
  route();
})();
