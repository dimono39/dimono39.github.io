/* ═══════════════════════════════════════════════════════════════════════════
   СЕКТОР 17: ЭХО ГЕЛИОСА — интерфейс (GameUI)
   HUD, КПК (карта/журнал/инвентарь/навыки/кодекс/рекорды), торговля, NPC,
   мастерская, крафт, схрон, лут, костёр, проводник, диалоги, пауза,
   настройки, управление, смерть, концовка, интро, титул, touch-управление.

   API — по _ktp_work/sector17/CONTRACT.md §8. Все обращения к game.*
   обёрнуты в try/catch: UI не должен ронять игру и работает, даже если
   часть данных/методов ещё не готова.
   ═══════════════════════════════════════════════════════════════════════════ */

import { ITEMS as DATA_ITEMS } from './data.js';
import { CODEX as FALLBACK_CODEX } from './story.js';
import { KEYBIND_GROUPS, KEYBIND_ACTIONS, formatKeyCode } from './core.js';

/* ─────────────────────────── утилиты ─────────────────────────── */

const $ = (sel, root = document) => (root ? root.querySelector(sel) : null);
const $$ = (sel, root = document) => (root ? Array.from(root.querySelectorAll(sel)) : []);
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
const pad2 = (n) => String(Math.floor(Math.abs(Number(n) || 0))).padStart(2, '0');
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
// Подсказка HUD: «клавиша — текст». Ключ — до первого тире (ЛКМ, Пробел, ↑, Shift, Backspace…).
const PROMPT_KEY_RE = /^\s*([^\s—–-]{1,10})\s*[—–-]\s*(.+)$/;

const fmtTime = (sec) => {
  const s = Math.max(0, Math.ceil(Number(sec) || 0));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
};
const fmtMoney = (n) => {
  const v = Math.round(Number(n) || 0);
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};
const fmtDuration = (sec) => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} ч ${pad2(m)} мин`;
  return `${m} мин ${pad2(s % 60)} с`;
};
const fmtNum = (v) => {
  if (v == null || v === '') return '—';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  return String(v);
};
function hexA(hex, alpha) {
  const h = String(hex || '#95a092').replace('#', '').trim();
  let s = h;
  if (h.length === 3) s = h.split('').map((c) => c + c).join('');
  const n = parseInt(s, 16);
  if (!Number.isFinite(n)) return `rgba(149,160,146,${alpha})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
const asSet = (v) => {
  if (v instanceof Set) return v;
  if (Array.isArray(v)) return new Set(v);
  if (v && typeof v === 'object') return new Set(Object.keys(v).filter((k) => v[k]));
  return new Set();
};
const isNarrow = () => (typeof window !== 'undefined' ? window.innerWidth <= 940 : false);

const ico = (name, cls = '') => {
  let id = String(name || 'info');
  if (!id.startsWith('i-')) id = 'i-' + id;
  return `<svg class="ico ${cls}" aria-hidden="true"><use href="#${id}"></use></svg>`;
};

/* ─────────────────────────── справочники отображения ─────────────────────────── */

const PDA_TABS = [
  { id: 'map', label: 'Карта', icon: 'map', key: 'M' },
  { id: 'journal', label: 'Журнал', icon: 'journal', key: 'J' },
  { id: 'inventory', label: 'Инвентарь', icon: 'backpack', key: 'I' },
  { id: 'skills', label: 'Навыки', icon: 'skills', key: 'K' },
  { id: 'codex', label: 'Кодекс', icon: 'codex', key: 'C' },
  { id: 'records', label: 'Рекорды', icon: 'records', key: '' },
];
const PDA_IDS = new Set(PDA_TABS.map((t) => t.id));
const PANEL_SIZES = {
  map: 'xl', journal: 'xl', inventory: 'xl', skills: 'xl', codex: 'xl', records: 'xl',
  trade: 'xl', mechanic: 'xl', craft: 'xl', stash: 'xl',
  npc: 'lg', controls: 'lg',
  pause: 'md', settings: 'md', guide: 'md',
  camp: 'sm', loot: 'sm',
  death: 'full', ending: 'full',
};
const PDA_KEYS = { Tab: 'map', KeyM: 'map', KeyJ: 'journal', KeyI: 'inventory', KeyK: 'skills', KeyC: 'codex' };

const POI_TYPES = {
  base: { label: 'База', color: '#f2ad55', icon: 'base' },
  camp: { label: 'Костёр', color: '#b9e05a', icon: 'camp' },
  anomaly: { label: 'Аномальное поле', color: '#7fe7ff', icon: 'anomaly' },
  town: { label: 'Город', color: '#c9c2ae', icon: 'town' },
  industrial: { label: 'Завод', color: '#d08a58', icon: 'factory' },
  ruin: { label: 'Руины', color: '#95a092', icon: 'ruin' },
  landmark: { label: 'Ориентир', color: '#d9b36c', icon: 'landmark' },
  radio: { label: 'Радиовышка', color: '#7fe7ff', icon: 'radio' },
  final: { label: 'Комплекс', color: '#e8563f', icon: 'helios' },
};
const POI_ICON_IDS = { base: 'base', camp: 'camp', anomaly: 'anomaly', town: 'town', factory: 'factory', ruin: 'ruin', landmark: 'landmark', radio: 'radio', helios: 'helios', industrial: 'factory', final: 'helios' };

const ANOMALY_META = {
  gravity: { label: 'Гравитационная аномалия', short: 'Гравитация', icon: 'gravity', color: '#a99bff' },
  electro: { label: 'Электрическая аномалия', short: 'Электричество', icon: 'bolt', color: '#7fe7ff' },
  thermal: { label: 'Термальная аномалия', short: 'Жар', icon: 'flame', color: '#f2ad55' },
  acid: { label: 'Кислотная аномалия', short: 'Кислота', icon: 'flask', color: '#b9e05a' },
  psi: { label: 'Пси-аномалия', short: 'Пси-поле', icon: 'eye', color: '#ff9ab8' },
};
const DANGER_LABELS = ['', 'Низкая', 'Средняя', 'Повышенная', 'Высокая', 'Смертельная'];
const RARITY = {
  common: { label: 'Обычный', color: '#95a092' },
  rare: { label: 'Редкий', color: '#7fe7ff' },
  legendary: { label: 'Легендарный', color: '#f2ad55' },
};
const WEAPON_CLASS = {
  pistol: 'Пистолет', smg: 'Пистолет-пулемёт', shotgun: 'Дробовик', rifle: 'Автомат', sniper: 'Снайперская винтовка', melee: 'Ближний бой', knife: 'Ближний бой',
};
const AMMO_LABEL = { ammo_9mm: '9×18 ПМ', ammo_12g: '12×70 Картечь', ammo_762: '7.62×39' };
const FACTION_NAMES = { free: 'Вольные', order: 'Орден', syndicate: 'Синдикат', institute: 'Институт' };
const CATEGORY_LABEL = {
  weapon: 'Оружие', ammo: 'Патроны', armor: 'Броня', detector: 'Детектор', artifact: 'Артефакт',
  consumable: 'Расходник', resource: 'Ресурс', quest: 'Квестовый предмет', trophy: 'Трофей',
};
const INV_FILTERS = [
  { id: 'all', label: 'Всё' },
  { id: 'gear', label: 'Снаряжение', types: ['weapon', 'armor', 'detector'] },
  { id: 'ammo', label: 'Патроны', types: ['ammo'] },
  { id: 'consumable', label: 'Расходники', types: ['consumable'] },
  { id: 'artifact', label: 'Артефакты', types: ['artifact'] },
  { id: 'resource', label: 'Ресурсы', types: ['resource', 'trophy'] },
  { id: 'quest', label: 'Квестовые', types: ['quest'] },
];
const SERVICE_META = {
  trade: { label: 'Торговля', sub: 'Купить или продать снаряжение', icon: 'trade' },
  mechanic: { label: 'Мастерская', sub: 'Улучшить оружие и броню', icon: 'mechanic' },
  heal: { label: 'Лечение', sub: 'Подлатать раны и сбить фон', icon: 'heal' },
  guide: { label: 'Проводник', sub: 'Дорога в открытые места', icon: 'guide' },
  craft: { label: 'Крафт', sub: 'Собрать расходники и патроны', icon: 'craft' },
  talk: { label: 'Поговорить', sub: 'Расспросить о Зоне', icon: 'interact' },
};
const QUEST_TYPE_LABEL = { main: 'Основное', side: 'Побочное' };
const ROLE_ICONS = { 'Седой': 'user', 'Штиль': 'mechanic', 'Пилюля': 'heal', 'Проводник': 'guide', 'Ворон': 'shield', 'Верес': 'eye' };

const ART_SHAPES = {
  shard: '<path d="M24 3.6 34.8 17.4 30.6 44 20 41.4 13.2 17.8Z" fill="currentColor"/><path d="M24 3.6 25 22.6 30.6 44 20 41.4Z" fill="#000" opacity=".22"/><path d="M24 3.6 25 22.6 30.6 44" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="1.1"/>',
  sphere: '<circle cx="24" cy="24" r="15" fill="currentColor"/><circle cx="19" cy="18" r="5" fill="#fff" opacity=".34"/><path d="M11 30a15 15 0 0 0 24-5" fill="none" stroke="#000" stroke-opacity=".24" stroke-width="3"/>',
  drop: '<path d="M24 5c7 10 14 17 14 25a14 14 0 0 1-28 0c0-8 7-15 14-25Z" fill="currentColor"/><path d="M19 28a6 6 0 0 0 5 7" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width="1.6"/>',
  star: '<path d="M24 4 29 19 44 24 29 29 24 44 19 29 4 24 19 19Z" fill="currentColor"/><path d="M24 12 27 21 36 24 27 27 24 36 21 27 12 24 21 21Z" fill="#fff" opacity=".3"/>',
  heart: '<path d="M24 42C9 32 6 23 8 15.6 11 7.4 20.6 7 24 14.4 27.4 7 37 7.4 40 15.6 42 23 39 32 24 42Z" fill="currentColor"/><path d="M15 17c1-3 4-4 6-2" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.6"/>',
  crystal: '<path d="M24 4 40 17.6 34 42 14 42 8 17.6Z" fill="currentColor"/><path d="M24 4 24 42M8 17.6 24 23 40 17.6" fill="none" stroke="#fff" stroke-opacity=".36" stroke-width="1.1"/><path d="M24 23 14 42M24 23 34 42" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.1"/>',
  disc: '<ellipse cx="24" cy="24" rx="17" ry="9" fill="currentColor"/><ellipse cx="24" cy="24" rx="10" ry="4.6" fill="#000" opacity=".28"/><ellipse cx="24" cy="24" rx="5" ry="2.2" fill="#fff" opacity=".4"/><circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-opacity=".45" stroke-width="1" stroke-dasharray="2 4"/>',
  needle: '<path d="M22.4 4h3.2l1 26L24 44l-2.6-14Z" fill="currentColor"/><path d="M24 7v30" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1"/>',
  orb: '<circle cx="24" cy="24" r="13" fill="currentColor"/><circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="1.2" stroke-dasharray="2 4"/><circle cx="19.6" cy="19" r="4" fill="#fff" opacity=".36"/>',
};
const ART_FALLBACK = ['shard', 'sphere', 'drop', 'star', 'heart', 'crystal', 'disc', 'needle', 'orb'];

function artifactSvg(def) {
  const glow = def && def.glow ? def.glow : '#f2ad55';
  let shape = def && def.shape ? def.shape : 'orb';
  if (!ART_SHAPES[shape]) shape = 'orb';
  return `<svg class="art-svg" viewBox="0 0 48 48" aria-hidden="true" style="color:${esc(glow)};--glow:${esc(glow)}">${ART_SHAPES[shape]}</svg>`;
}
function itemDef(def, id) {
  if (def && typeof def === 'object') return def;
  if (id && DATA_ITEMS && DATA_ITEMS[id]) return DATA_ITEMS[id];
  return null;
}
function itemIconHtml(def) {
  if (!def) return ico('resource');
  if (def.type === 'artifact') return artifactSvg(def);
  const icon = def.icon && def.icon !== 'weapon' ? def.icon : ({ weapon: 'rifle', ammo: 'ammo', armor: 'armor', detector: 'detector', consumable: 'medkit', resource: 'resource', quest: 'quest', trophy: 'trophy' }[def.type] || 'resource');
  return ico(icon);
}
function itemName(def, id) {
  if (def && def.name) return def.name;
  if (id && DATA_ITEMS && DATA_ITEMS[id]) return DATA_ITEMS[id].name;
  return id || '—';
}
function rarityMeta(def) {
  return RARITY[def && def.rarity] || null;
}
function poiTypeMeta(type) {
  return POI_TYPES[type] || { label: 'Точка', color: '#95a092', icon: 'pin' };
}
function poiIcon(poi) {
  const raw = String(poi && poi.icon ? poi.icon : '').toLowerCase();
  if (POI_ICON_IDS[raw]) return POI_ICON_IDS[raw];
  return poiTypeMeta(poi && poi.type).icon;
}
function dangerPips(n) {
  const d = clamp(Math.round(Number(n) || 1), 1, 5);
  let out = `<span class="danger-pips" data-danger="${d}" aria-label="Опасность ${d} из 5">`;
  for (let i = 0; i < 5; i++) out += `<i class="${i < d ? 'is-on' : ''}"></i>`;
  return out + '</span>';
}
function sidePips(n) {
  const d = clamp(Math.round(Number(n) || 1), 1, 5);
  let out = '<span class="danger-pips" aria-hidden="true">';
  for (let i = 0; i < 5; i++) out += `<i class="${i < d ? 'is-on' : ''}"></i>`;
  return out + '</span>';
}

const EFFECT_PCT = ['stamina', 'radResist', 'speed', 'damage', 'anomalyResist', 'psiResist', 'detect', 'crit'];
const EFFECT_NAMES = {
  maxHealth: 'Макс. HP', regen: 'Регенерация', stamina: 'Выносливость', radResist: 'Радзащита', speed: 'Скорость',
  damage: 'Урон', anomalyResist: 'Стойкость к аномалиям', psiResist: 'Пси-защита', detect: 'Детектор', crit: 'Крит', carry: 'Перенос',
};
function artifactEffectPairs(def) {
  const fx = def && def.effects ? def.effects : {};
  const out = [];
  for (const k of Object.keys(fx)) {
    const v = fx[k];
    if (!v) continue;
    if (k === 'maxHealth') out.push([EFFECT_NAMES[k] || k, `+${v}`]);
    else if (k === 'regen') out.push([EFFECT_NAMES[k] || k, `+${v}/с`]);
    else if (k === 'carry') out.push([EFFECT_NAMES[k] || k, `+${v} кг`]);
    else if (EFFECT_PCT.includes(k)) out.push([EFFECT_NAMES[k] || k, `+${Math.round(v * 100)}%`]);
    else out.push([EFFECT_NAMES[k] || k, `+${v}`]);
  }
  return out;
}
function consumableEffectPairs(def) {
  const fx = def && def.effects ? def.effects : {};
  const out = [];
  if (fx.heal) out.push(['Лечение', `+${fx.heal} HP`]);
  if (fx.stopBleed) out.push(['Останавливает кровь', '']);
  if (fx.radiation) out.push(['Радиация', `${fx.radiation > 0 ? '+' : ''}${fx.radiation}`]);
  if (fx.stamina) out.push(['Выносливость', `+${fx.stamina}`]);
  return out;
}
function itemStats(def, extra = {}) {
  const rows = [];
  if (!def) return rows;
  const t = def.type;
  if (t === 'weapon') {
    rows.push(['Урон', fmtNum(def.damage)]);
    if (def.melee) {
      rows.push(['Тип', 'Ближний бой']);
      if (def.range) rows.push(['Дальность', `${def.range} тайла`]);
    } else {
      rows.push(['Скорострельность', `${fmtNum(def.fireRate)} выстр./с`]);
      rows.push(['Магазин', `${fmtNum(def.magSize)} патр.`]);
      rows.push(['Перезарядка', `${fmtNum(def.reload)} с`]);
      rows.push(['Разброс', `${fmtNum(def.spread)}°`]);
      rows.push(['Дальность', `${fmtNum(def.range)} тайлов`]);
      rows.push(['Калибр', AMMO_LABEL[def.ammo] || def.ammo || '—']);
      if (def.pellets) rows.push(['Дробь', `${def.pellets} дробин`]);
      if (def.crit) rows.push(['Крит', `+${def.crit}%`]);
      if (def.pierce) rows.push(['Пробитие', `${def.pierce}`]);
    }
  } else if (t === 'ammo') {
    rows.push(['Тип', AMMO_LABEL[def.id] || def.name || '—']);
    rows.push(['Калибр', def.caliber || '—']);
    if (def.stack) rows.push(['В стопке', `${def.stack}`]);
  } else if (t === 'armor') {
    rows.push(['Защита', `${Math.round((def.armor || 0) * 100)}%`]);
    rows.push(['Радзащита', `${Math.round((def.radResist || 0) * 100)}%`]);
    rows.push(['Перенос', `${(def.carry || 0) >= 0 ? '+' : ''}${def.carry || 0} кг`]);
    const sp = def.speedMod != null ? def.speedMod : (def.speed || 0);
    rows.push(['Скорость', `${sp > 0 ? '+' : ''}${Math.round(sp * 100)}%`]);
  } else if (t === 'detector') {
    rows.push(['Радиус', `${fmtNum(def.range)} тайлов`]);
    rows.push(['Точность', `${Math.round((def.precision || 0) * 100)}%`]);
  } else if (t === 'artifact') {
    if (def.radiation != null) rows.push(['Радиация', `+${fmtNum(def.radiation)} ед/с`]);
    if (def.tier) rows.push(['Тир', `${['', 'I', 'II', 'III'][def.tier] || def.tier}`]);
    const rar = rarityMeta(def);
    if (rar) rows.push(['Редкость', rar.label]);
  } else if (t === 'consumable') {
    for (const [k, v] of consumableEffectPairs(def)) rows.push([k, v || 'да']);
  }
  if (extra.equipped) rows.push(['Статус', extra.equipped]);
  rows.push(['Вес', `${fmtNum(def.weight)} кг`]);
  rows.push(['Цена', def.value ? `${fmtMoney(def.value)} ₽` : '—']);
  return rows;
}
function itemTypeText(def) {
  if (!def) return '';
  if (def.type === 'artifact') {
    const rar = rarityMeta(def);
    const tier = def.tier ? ` · ${['', 'I', 'II', 'III'][def.tier] || def.tier} тир` : '';
    return `Артефакт${tier}${rar ? ` · ${rar.label}` : ''}`;
  }
  if (def.type === 'weapon') return `${WEAPON_CLASS[def.weaponClass || (def.melee ? 'melee' : def.icon)] || 'Оружие'}${def.melee ? '' : ' · ' + (AMMO_LABEL[def.ammo] || '')}`;
  return CATEGORY_LABEL[def.type] || def.type || '';
}

/* ─────────────────────────── GameUI ─────────────────────────── */

export class GameUI {
  constructor(game) {
    this.game = game || {};
    this._timers = new Set();
    this._titleCtor = null;
    this._titleScene = null;
    this._titleState = 'idle';
    this._titleImport = null;
    this.titleOpen = false;
    this.introOpen = false;
    this.dialogueOpen = false;
    this.confirmOpen = false;
    this.modalOpen = false;
    this.modalName = null;
    this.modalOpts = {};
    this.hudVisible = false;
    this._panelStack = [];
    this._pdaTab = 'map';
    this._lastPdaTab = 'map';
    this._pdaFromTitle = false;
    this._panel = {};
    this._mapData = null;
    this._mapSel = null;
    this._mapSize = 0;
    this._mapResizeTimer = 0;
    this._journalSel = null;
    this._invSel = null;
    this._invFilter = 'all';
    this._codexCat = null;
    this._codexEntry = null;
    this._skillSel = null;
    this._tradMode = 'buy';
    this._tradeQty = {};
    this._npcId = null;
    this._guideNpcId = null;
    this._lootOpts = {};
    this._campOpts = {};
    this._mechCache = null;
    this._craftCache = null;
    this._dialogue = null;
    this._intro = null;
    this._confirmResolve = null;
    this._confirmPrevFocus = null;
    this._promptKey = null;
    this._promptLabel = null;
    this._promptText = null;
    this._toastId = 0;
    this._hudT = 0;
    this._lastHp = null;
    this._hpGhost = 0;
    this._hpMax = 100;
    this._damageFlash = 0;
    this._fpsAcc = 0;
    this._fpsFrames = 0;
    this._fpsVal = 0;
    this._lastCache = {};
    this._t = 0;
    this._destroyed = false;
    this._touch = {
      move: { active: false, pointerId: null, cx: 0, cy: 0, max: 40 },
      aim: { active: false, pointerId: null, cx: 0, cy: 0, max: 40 },
    };
    this._touchVec = { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 } };
    this._mapAnim = 0;
    this._bootHidden = false;
    this._shiftHeld = false;
    // Режим переназначения клавиши в панели «Управление»: { action } или null.
    this.rebinding = null;
    // После захвата мыши гасим ближайший click: перерисовка панели не должна дать ложное нажатие.
    this._suppressClickUntil = 0;

    this._cacheEls();
    this._initState();
    this._bindEvents();
    this._applySettings();
    this._syncKeybindLabels();
    this._syncTouchMode();
    this._ensureTitleModule();
    this._hideBootSoon();
  }

  /* ─────────────── DOM ─────────────── */

  _cacheEls() {
    const q = (id) => document.getElementById(id);
    this.el = {
      app: q('app'),
      game: q('game'),
      titleCanvas: q('title-canvas'),
      titleScreen: q('title-screen'),
      titleFallback: q('title-fallback'),
      intro: q('intro'),
      dialogue: q('dialogue'),
      modal: q('modal'),
      modalScrim: q('modal-scrim'),
      panelRoot: q('panel-root'),
      confirmLayer: q('confirm-layer'),
      confirmBox: $('.confirm', q('confirm-layer') || document),
      confirmTitle: q('confirm-title'),
      confirmText: q('confirm-text'),
      confirmOk: q('confirm-ok'),
      confirmCancel: q('confirm-cancel'),
      confirmIcon: q('confirm-icon'),
      toastRoot: q('toast-root'),
      touchUi: q('touch-ui'),
      hud: q('hud'),
      boot: q('boot'),
      btnNew: q('btn-new-game'),
      btnContinue: q('btn-continue'),
      btnTitleCodex: q('btn-title-codex'),
      btnTitleControls: q('btn-title-controls'),
      btnTitleSettings: q('btn-title-settings'),
      btnTitleRecords: q('btn-title-records'),
      titleSaveText: q('title-save-text'),
      titleSaveLabel: q('title-save-label'),
      titleSaveIndicator: q('title-save-indicator'),
      fxDamage: q('fx-damage'),
      fxRad: q('fx-rad'),
      fxBleed: q('fx-bleed'),
      fxEmission: q('fx-emission'),
      fxLowhp: q('fx-lowhp'),
      fxSafe: q('fx-safe'),
    };
    this.hud = {
      root: q('hud'),
      callsign: q('hud-callsign'), level: q('hud-level'), faction: q('hud-faction'),
      statusWrap: q('hud-status') ? q('hud-status').parentElement : null,
      status: q('hud-status'), statusDot: q('hud-status-dot'),
      xp: q('hud-xp'), xpNext: q('hud-xp-next'),
      hp: q('hud-hp'), hpMax: q('hud-hp-max'), hpFill: q('hud-hp-fill'), hpGhost: q('hud-hp-ghost'), hpBar: q('bar-hp'),
      stamina: q('hud-stamina'), staminaMax: q('hud-stamina-max'), staminaFill: q('hud-stamina-fill'), staminaBar: q('bar-stamina'),
      rad: q('hud-rad'), radFill: q('hud-rad-fill'), radBar: q('bar-rad'),
      vitalHp: q('vital-hp'), vitalStamina: q('vital-stamina'), vitalRad: q('vital-rad'),
      bleed: q('hud-bleed'),
      money: q('hud-money'),
      time: q('hud-time'), period: q('hud-period'), day: q('hud-day'),
      weather: q('hud-weather'), weatherUse: q('hud-weather-use'),
      emission: q('hud-emission'), emissionLabel: q('hud-emission-label'), emissionText: q('hud-emission-text'), emissionFill: q('hud-emission-fill'),
      quest: q('hud-quest'), questKicker: q('hud-quest-kicker'), questType: q('hud-quest-type'), questTitle: q('hud-quest-title'), questStep: q('hud-quest-step'), questProgress: q('hud-quest-progress'),
      weapon: q('hud-weapon'), weaponUse: q('hud-weapon-use'), weaponName: q('hud-weapon-name'), weaponClass: q('hud-weapon-class'),
      ammo: q('hud-ammo'), ammoMag: q('hud-ammo-mag'), ammoReserve: q('hud-ammo-reserve'), magPips: q('hud-mag-pips'),
      reload: q('hud-reload'), reloadFill: q('hud-reload-fill'), weaponSlots: $$('#hud-weapon-slots i'),
      artSlots: q('hud-art-slots'),
      quickBtns: $$('#hud-quickbar .quick'),
      prompt: q('hud-prompt'), promptKey: $('.prompt__key', q('hud-prompt') || document), promptText: q('hud-prompt-text'),
      detector: q('hud-detector'), detectorName: q('hud-detector-name'),
      sigBars: q('hud-sig-bars') ? $$('i', q('hud-sig-bars')) : [], sigVal: q('hud-sig-val'),
      anomaly: q('hud-anomaly'), anomalyUse: q('hud-anomaly-use'), anomalyText: q('hud-anomaly-text'),
      artifactNear: q('hud-artifact-near'), artifactNearOrb: q('hud-artifact-near-orb'), artifactNearText: q('hud-artifact-near-text'),
      minimap: q('hud-minimap'), coords: q('hud-coords'),
      fps: q('hud-fps'),
    };
    this.sticks = {
      move: q('stick-move'), aim: q('stick-aim'),
      moveKnob: q('stick-move-knob'), aimKnob: q('stick-aim-knob'),
    };
  }

  _initState() {
    this.touchMode = false;
    try {
      const forced = new URLSearchParams(location.search).has('touch');
      const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      this.touchMode = forced || coarse;
    } catch (e) { this.touchMode = false; }
    this._touchReleasedAt = 0;
  }

  _syncTouchMode() {
    document.body.classList.toggle('touch-mode', !!this.touchMode);
  }

  _applySettings() {
    let s = {};
    try { s = this.game.settings || {}; } catch (e) { s = {}; }
    document.body.classList.toggle('no-grain', s.grain === false);
    if (this.hud.fps) this.hud.fps.hidden = !s.showFps;
    this._settings = s;
  }

  _readSetting(key, fallback) {
    try {
      const s = this.game.settings || {};
      return s[key] != null ? s[key] : fallback;
    } catch (e) { return fallback; }
  }
  _setSetting(key, value) {
    try {
      if (typeof this.game.setSetting === 'function') this.game.setSetting(key, value);
      else { this.game.settings = this.game.settings || {}; this.game.settings[key] = value; }
    } catch (e) { /* ignore */ }
    this._applySettings();
  }

  _call(method, ...args) {
    try {
      const fn = this.game && this.game[method];
      if (typeof fn === 'function') return fn.apply(this.game, args);
    } catch (e) {
      console.warn('[ui] game.' + method + ' failed:', e && e.message ? e.message : e);
    }
    return undefined;
  }

  _sfx(name) {
    if (!name) return;
    try {
      if (typeof this.game.sfx === 'function') this.game.sfx(name);
      else if (this.game.audio && typeof this.game.audio.play === 'function') this.game.audio.play(name);
    } catch (e) { /* ignore */ }
  }

  _later(fn, ms) {
    const id = setTimeout(() => { this._timers.delete(id); if (!this._destroyed) { try { fn(); } catch (e) { console.warn('[ui] timer', e); } } }, ms);
    this._timers.add(id);
    return id;
  }

  _setText(el, value) {
    if (!el) return false;
    const v = value == null ? '' : String(value);
    if (el.__uiText === v) return false;
    el.textContent = v;
    el.__uiText = v;
    return true;
  }

  _setAttr(el, name, value) {
    if (!el) return;
    if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value));
  }

  _hideBoot() {
    this._bootHidden = true;
    if (this.el.boot) this.el.boot.classList.add('is-done');
  }
  _hideBootSoon() {
    this._later(() => this._hideBoot(), 420);
  }

  /* ─────────────── события ─────────────── */

  _bindEvents() {
    this._onKeyDown = (e) => this._handleKeyDown(e);
    this._onKeyUp = (e) => this._onKeyUpHandler(e);
    this._onShiftUp = (e) => { if (e.key === 'Shift') this._shiftHeld = false; };
    window.addEventListener('keydown', this._onKeyDown, true);
    window.addEventListener('keyup', this._onKeyUp, true);
    window.addEventListener('keyup', this._onShiftUp, true);
    // Захват мыши для режима переназначения клавиш: слушатели всегда на window,
    // но реагируют только при активном this.rebinding (см. _handleRebindMouse).
    this._onMouseDownCapture = (e) => this._handleRebindMouse(e);
    this._onContextMenuCapture = (e) => {
      if (this.rebinding) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    window.addEventListener('mousedown', this._onMouseDownCapture, true);
    window.addEventListener('contextmenu', this._onContextMenuCapture, true);
    this._onClickCapture = (e) => {
      if (this._suppressClickUntil && nowMs() < this._suppressClickUntil) {
        this._suppressClickUntil = 0;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('click', this._onClickCapture, true);
    this._onResize = () => {
      if (this.modalOpen && this.modalName === 'map') {
        clearTimeout(this._mapResizeTimer);
        this._mapResizeTimer = setTimeout(() => { if (this.modalOpen && this.modalName === 'map') { this._sizeMap(); this._drawPdaMap(); } }, 120);
      }
    };
    window.addEventListener('resize', this._onResize);
    this._onBlur = () => this._releaseTouch();
    window.addEventListener('blur', this._onBlur);
    this._onVis = () => { if (document.hidden) this._releaseTouch(); };
    document.addEventListener('visibilitychange', this._onVis);

    if (this.el.btnNew) this.el.btnNew.addEventListener('click', () => this._titleNewGame());
    if (this.el.btnContinue) this.el.btnContinue.addEventListener('click', () => this._titleContinue());
    if (this.el.btnTitleCodex) this.el.btnTitleCodex.addEventListener('click', () => { this._sfx('ui_click'); this.openPanel('codex', { fromTitle: true }); });
    if (this.el.btnTitleControls) this.el.btnTitleControls.addEventListener('click', () => { this._sfx('ui_click'); this.openPanel('controls', { fromTitle: true }); });
    if (this.el.btnTitleSettings) this.el.btnTitleSettings.addEventListener('click', () => { this._sfx('ui_click'); this.openPanel('settings', { fromTitle: true }); });
    if (this.el.btnTitleRecords) this.el.btnTitleRecords.addEventListener('click', () => { this._sfx('ui_click'); this.openPanel('records', { fromTitle: true }); });

    if (this.hud.root) this.hud.root.addEventListener('click', (e) => this._onHudClick(e));
    if (this.el.panelRoot) {
      this.el.panelRoot.addEventListener('click', (e) => this._onPanelClick(e));
      this.el.panelRoot.addEventListener('input', (e) => this._onPanelInput(e));
      this.el.panelRoot.addEventListener('change', (e) => this._onPanelInput(e));
    }
    if (this.el.modalScrim) this.el.modalScrim.addEventListener('click', () => { if (this.modalOpen && !this.confirmOpen) this.closePanel(); });
    if (this.el.dialogue) this.el.dialogue.addEventListener('click', (e) => this._onDialogueClick(e));
    if (this.el.intro) this.el.intro.addEventListener('click', (e) => this._onIntroClick(e));
    if (this.el.confirmOk) this.el.confirmOk.addEventListener('click', () => this._finishConfirm(true));
    if (this.el.confirmCancel) this.el.confirmCancel.addEventListener('click', () => this._finishConfirm(false));
    if (this.el.confirmLayer) this.el.confirmLayer.addEventListener('click', (e) => { if (e.target === this.el.confirmLayer || e.target.classList.contains('confirm__scrim')) this._finishConfirm(false); });
    if (this.el.toastRoot) this.el.toastRoot.addEventListener('click', (e) => { const t = e.target.closest('.toast'); if (t) this._dismissToast(t); });

    this._bindTouch();
  }

  _bindTouch() {
    const bindStick = (el, knob, kind) => {
      if (!el || !knob) return;
      let activeId = null;
      const onDown = (e) => {
        if (activeId !== null) return;
        if (e.button != null && e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        activeId = e.pointerId;
        const r = el.getBoundingClientRect();
        const st = this._touch[kind];
        st.active = true; st.pointerId = e.pointerId;
        st.cx = r.left + r.width / 2; st.cy = r.top + r.height / 2;
        st.max = Math.max(24, r.width * 0.33);
        el.classList.add('is-active');
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        onMove(e);
      };
      const onMove = (e) => {
        if (activeId === null || e.pointerId !== activeId) return;
        e.preventDefault();
        const st = this._touch[kind];
        let dx = e.clientX - st.cx, dy = e.clientY - st.cy;
        const len = Math.hypot(dx, dy);
        const max = st.max || 40;
        if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
        knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        this._touchVec[kind].x = clamp(dx / max, -1, 1);
        this._touchVec[kind].y = clamp(dy / max, -1, 1);
        this._syncTouch();
      };
      const onUp = (e) => {
        if (activeId === null || (e && e.pointerId !== activeId && e.type !== 'lostpointercapture')) return;
        activeId = null;
        el.classList.remove('is-active');
        knob.style.transform = 'translate(0px, 0px)';
        this._touchVec[kind].x = 0; this._touchVec[kind].y = 0;
        this._touch[kind].active = false; this._touch[kind].pointerId = null;
        this._syncTouch();
      };
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
      el.addEventListener('lostpointercapture', onUp);
    };
    bindStick(this.sticks.move, this.sticks.moveKnob, 'move');
    bindStick(this.sticks.aim, this.sticks.aimKnob, 'aim');

    const actions = [
      ['tbtn-interact', 'interact'],
      ['tbtn-reload', 'reload'],
      ['tbtn-bolt', 'throwBolt'],
      ['tbtn-medkit', 'useQuickItem', 'medkit'],
      ['tbtn-weapon', 'cycleWeapon'],
    ];
    for (const [id, method, arg] of actions) {
      const btn = document.getElementById(id);
      if (!btn) continue;
      const fire = (e) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        this._sfx('ui_click');
        if (arg != null) this._call(method, arg); else this._call(method);
      };
      const release = () => btn.classList.remove('is-pressed');
      btn.addEventListener('pointerdown', fire);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    }
  }

  _syncTouch() {
    try {
      if (!this.game.input) this.game.input = {};
      if (!this.game.input.touch) this.game.input.touch = {};
      const t = this.game.input.touch;
      t.moveX = this._touchVec.move.x;
      t.moveY = this._touchVec.move.y;
      t.aimX = this._touchVec.aim.x;
      t.aimY = this._touchVec.aim.y;
      t.firing = !!this._touch.aim.active;
      t.active = !!(this._touch.move.active || this._touch.aim.active);
    } catch (e) { /* ignore */ }
  }

  _releaseTouch() {
    for (const kind of ['move', 'aim']) {
      this._touch[kind].active = false;
      this._touch[kind].pointerId = null;
      this._touchVec[kind].x = 0; this._touchVec[kind].y = 0;
    }
    if (this.sticks.move) this.sticks.move.classList.remove('is-active');
    if (this.sticks.aim) this.sticks.aim.classList.remove('is-active');
    if (this.sticks.moveKnob) this.sticks.moveKnob.style.transform = 'translate(0px, 0px)';
    if (this.sticks.aimKnob) this.sticks.aimKnob.style.transform = 'translate(0px, 0px)';
    this._syncTouch();
  }

  /* ═══════════════════════════ ТИТУЛ ═══════════════════════════ */

  _ensureTitleModule() {
    if (this._titleImport) return this._titleImport;
    this._titleImport = import('./title.js')
      .then((mod) => {
        if (mod && typeof mod.TitleScene === 'function') {
          this._titleCtor = mod.TitleScene;
          this._titleState = 'ready';
        } else {
          this._titleState = 'failed';
        }
      })
      .catch((e) => {
        this._titleState = 'failed';
        console.warn('[ui] title.js недоступен — используется fallback-фон', e && e.message ? e.message : e);
      })
      .then(() => { if (this.titleOpen) this._startTitleVisual(); });
    return this._titleImport;
  }

  _startTitleVisual() {
    const ready = this._titleState === 'ready' && !!this._titleCtor;
    if (this.el.titleScreen) this.el.titleScreen.classList.toggle('is-fallback', !ready);
    if (ready) {
      try {
        if (!this._titleScene) {
          this._titleScene = new this._titleCtor(this.el.titleCanvas);
        } else {
          this._titleScene.resize?.();
        }
        this._titleScene.start?.();
      } catch (e) {
        console.warn('[ui] TitleScene error — fallback:', e && e.message ? e.message : e);
        this._titleState = 'failed';
        this._stopTitleScene();
        if (this.el.titleScreen) this.el.titleScreen.classList.add('is-fallback');
      }
    } else {
      this._stopTitleScene();
    }
  }

  _stopTitleScene() {
    try { this._titleScene?.stop?.(); } catch (e) { /* ignore */ }
  }

  showTitle(hasSave) {
    this._hideBoot();
    if (this.modalOpen) this._forceCloseModal();
    if (this.dialogueOpen) this._dismissDialogue(null);
    if (this.introOpen) this._closeIntroSilently();
    this.showHUD(false);
    this.titleOpen = true;
    this._releaseTouch();
    document.body.classList.add('is-title');
    if (this.el.titleScreen) {
      this.el.titleScreen.hidden = false;
      this.el.titleScreen.classList.remove('is-ready');
      void this.el.titleScreen.offsetWidth;
      requestAnimationFrame(() => { if (this.titleOpen) this.el.titleScreen.classList.add('is-ready'); });
    }
    this._updateTitleSave(hasSave);
    this._startTitleVisual();
    this._ensureTitleModule();
    this._sfx('ui_open');
  }

  hideTitle() {
    if (!this.titleOpen) { this._stopTitleScene(); return; }
    this.titleOpen = false;
    this._stopTitleScene();
    if (this.el.titleScreen) {
      this.el.titleScreen.hidden = true;
      this.el.titleScreen.classList.remove('is-ready', 'is-fallback');
    }
    document.body.classList.remove('is-title');
    this._hideBoot();
  }

  _updateTitleSave(hasSave) {
    let has = !!hasSave;
    try { if (typeof this.game.hasSave === 'function') has = !!this.game.hasSave(); } catch (e) { /* ignore */ }
    let info = null;
    if (has) {
      try { info = typeof this.game.getSaveInfo === 'function' ? this.game.getSaveInfo() : null; } catch (e) { info = null; }
    }
    this._titleHasSave = has;
    this._titleSaveInfo = info;
    let short = 'Сохранений нет';
    let label = 'Сохранение не найдено';
    if (has) {
      if (info && typeof info === 'object') {
        const loc = info.location || 'Сектор 17';
        const parts = [];
        if (info.day) parts.push(`День ${info.day}`);
        if (info.time) parts.push(info.time);
        short = `${parts.join(' · ') || 'Сохранение'} · ${loc}`;
        const full = [...parts];
        if (info.level) full.push(`Ур. ${info.level}`);
        if (info.location) full.push(loc);
        label = `Сохранение: ${full.join(' · ') || 'в наличии'}`;
      } else {
        short = 'Сохранение найдено';
        label = 'Сохранение: в наличии';
      }
    }
    if (this.el.btnContinue) {
      this.el.btnContinue.disabled = !has;
      this.el.btnContinue.setAttribute('aria-disabled', String(!has));
    }
    if (this.el.titleSaveText) this.el.titleSaveText.textContent = short;
    if (this.el.titleSaveLabel) this.el.titleSaveLabel.textContent = label;
    if (this.el.titleSaveIndicator) this.el.titleSaveIndicator.classList.toggle('is-save', has);
    // Если сохранение есть — «Продолжить» становится первой и главной кнопкой.
    const menu = this.el.titleScreen ? $('.title-menu', this.el.titleScreen) : null;
    if (menu) menu.classList.toggle('has-save', has);
    const bn = this.el.btnNew, bc = this.el.btnContinue;
    if (bn && bc) {
      bn.classList.toggle('btn--primary', !has);
      bn.classList.toggle('btn--ghost', has);
      bc.classList.toggle('btn--primary', has);
      bc.classList.toggle('btn--ghost', !has);
    }
  }

  _titleNewGame() {
    if (!this.titleOpen || this.modalOpen || this.confirmOpen) return;
    this._sfx('ui_confirm');
    const has = (() => { try { return typeof this.game.hasSave === 'function' ? !!this.game.hasSave() : !!this._titleHasSave; } catch (e) { return !!this._titleHasSave; } })();
    const start = () => {
      const res = this._call('startNewGame');
      if (res === false) this.toast('Не удалось начать новый спуск', 'danger');
    };
    if (has) {
      this._confirm({
        icon: 'warning',
        title: 'Начать новый спуск?',
        text: 'Текущее сохранение будет перезаписано. Старый прогресс останется в резервной копии, но вернуться к нему из меню будет нельзя.',
        ok: 'Начать заново',
        cancel: 'Остаться',
      }).then((ok) => { if (ok) start(); });
    } else {
      start();
    }
  }

  _titleContinue() {
    if (!this.titleOpen || this.modalOpen || this.confirmOpen) return;
    if (this.el.btnContinue && this.el.btnContinue.disabled) return;
    this._sfx('ui_confirm');
    const res = this._call('continueGame');
    if (res === false) {
      this._updateTitleSave(true);
      this.toast('Не удалось загрузить сохранение', 'danger');
    }
  }

  /* ═══════════════════════════ ИНТРО ═══════════════════════════ */

  showIntro(cards, onDone) {
    this._hideBoot();
    this.hideTitle();
    const list = Array.isArray(cards) ? cards.filter(Boolean) : [];
    if (!list.length) {
      try { if (typeof onDone === 'function') onDone(); } catch (e) { console.warn('[ui] intro done', e); }
      return;
    }
    this._intro = { cards: list, index: 0, onDone: typeof onDone === 'function' ? onDone : null, finished: false };
    this.introOpen = true;
    this._releaseTouch();
    document.body.classList.add('is-intro', 'is-modal');
    if (this.el.intro) {
      this.el.intro.hidden = false;
      this._renderIntro();
    }
    this._sfx('ui_open');
  }

  _renderIntro() {
    const st = this._intro;
    if (!st || !this.el.intro) return;
    const i = st.index;
    const c = st.cards[i] || {};
    const total = st.cards.length;
    const last = i === total - 1;
    const count = String(i + 1).padStart(2, '0');
    const totalStr = String(total).padStart(2, '0');
    const dots = st.cards.map((_, k) => `<i class="${k === i ? 'is-on' : ''}"></i>`).join('');
    this.el.intro.innerHTML = `
      <div class="intro__bg" aria-hidden="true"></div>
      <div class="intro__emblem" aria-hidden="true">${ico('logo')}</div>
      <header class="intro__top">
        <div class="intro__brand">${ico('logo')}<span>СЕКТОР 17 · ВСТУПЛЕНИЕ</span></div>
        <button class="intro__skip" type="button" data-intro="skip">Пропустить ${ico('close', 'ico--xs')}</button>
      </header>
      <div class="intro__content">
        <div class="intro__count intro__card"><b>${count}</b><span>/ ${totalStr}</span></div>
        <div class="intro__kicker intro__card">${esc(c.kicker || 'Сектор 17')}</div>
        <h2 class="intro__title intro__card">${esc(c.title || '')}</h2>
        <div class="intro__text intro__card">${String(c.text || '').split(/\n+/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      </div>
      <footer class="intro__bottom">
        <div class="intro__dots" aria-hidden="true">${dots}</div>
        <div class="intro__hint"><kbd>Enter</kbd> далее <span>·</span> <kbd>Esc</kbd> пропустить</div>
        <div class="intro__actions">
          <button class="btn btn--ghost intro__next" type="button" data-intro="skip">Пропустить</button>
          <button class="btn btn--primary intro__next" type="button" data-intro="next">${last ? 'Начать спуск' : 'Далее'} ${ico('arrow-right', 'ico--sm')}</button>
        </div>
      </footer>`;
  }

  _introNext() {
    const st = this._intro;
    if (!st || !this.introOpen) return;
    if (st.index < st.cards.length - 1) {
      st.index += 1;
      this._renderIntro();
      this._sfx('ui_click');
    } else {
      this._finishIntro();
    }
  }

  _introSkip() {
    if (!this.introOpen) return;
    this._finishIntro();
  }

  _finishIntro() {
    const st = this._intro;
    if (!st || st.finished) return;
    st.finished = true;
    this.introOpen = false;
    if (this.el.intro) { this.el.intro.hidden = true; this.el.intro.innerHTML = ''; }
    document.body.classList.remove('is-intro', 'is-modal');
    this._sfx('ui_confirm');
    this._intro = null;
    try { if (typeof st.onDone === 'function') st.onDone(); } catch (e) { console.warn('[ui] intro onDone error', e); }
  }

  _closeIntroSilently() {
    const st = this._intro;
    if (st) st.finished = true;
    this.introOpen = false;
    if (this.el.intro) { this.el.intro.hidden = true; this.el.intro.innerHTML = ''; }
    document.body.classList.remove('is-intro', 'is-modal');
    this._intro = null;
  }

  _onIntroClick(e) {
    const t = e.target.closest('[data-intro]');
    if (!t) return;
    const act = t.getAttribute('data-intro');
    this._sfx('ui_click');
    if (act === 'skip') this._introSkip();
    else this._introNext();
  }

  /* ═══════════════════════════ ДИАЛОГ ═══════════════════════════ */

  showDialogue(dialogue, onChoice) {
    if (!dialogue) return;
    this._dismissDialogue(null, true);
    const d = dialogue || {};
    const rawChoices = Array.isArray(d.choices) && d.choices.length ? d.choices : [{ id: 'continue', text: 'Продолжить' }];
    const choices = rawChoices.map((c, i) => {
      if (typeof c === 'string') return { id: c, text: c };
      return { id: c.id != null ? c.id : (c.action != null ? c.action : null), text: c.text || c.title || `Вариант ${i + 1}`, action: c.action, desc: c.desc || '' };
    });
    const speaker = d.speaker || 'Зона';
    const role = d.role || '';
    this._dialogue = {
      dialogue: d, choices, onChoice: typeof onChoice === 'function' ? onChoice : null,
      full: String(d.text || ''), shown: 0, revealed: false, timer: null,
      openedAt: nowMs(), resolved: false,
    };
    this.dialogueOpen = true;
    this._releaseTouch();
    document.body.classList.add('is-modal', 'is-dialogue');
    if (this.el.dialogue) {
      this.el.dialogue.hidden = false;
      this._renderDialogue();
    }
    this._sfx('ui_open');
  }

  _initials(name) {
    const words = String(name || '?').replace(/[«»"']/g, '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  _renderDialogue() {
    const st = this._dialogue;
    if (!st || !this.el.dialogue) return;
    const d = st.dialogue;
    const speaker = d.speaker || 'Зона';
    const role = d.role || '';
    const special = /эхо|гелиос/i.test(speaker);
    const portraitIcon = ROLE_ICONS[speaker] || (special ? 'logo' : (/зона/i.test(speaker) ? 'anomaly' : null));
    const initials = portraitIcon ? ico(portraitIcon) : esc(this._initials(speaker));
    const multi = st.choices.length > 1;
    const choicesHtml = st.choices.map((c, i) => {
      const final = !!c.desc || !!c.action;
      return `<button class="dlg-choice ${final ? 'dlg-choice--final' : ''}" type="button" data-dlg-choice="${i}">
        <span class="dlg-choice__num">${i + 1}</span>
        <span class="dlg-choice__body">${final ? `<b>${esc(c.text)}</b>` : esc(c.text)}${c.desc ? `<span class="dlg-choice__desc">${esc(c.desc)}</span>` : ''}</span>
        ${ico('arrow-right', 'ico--sm')}
      </button>`;
    }).join('');
    this.el.dialogue.innerHTML = `
      <div class="dialogue__scrim" aria-hidden="true"></div>
      <div class="dialogue__panel" role="document">
        <div class="dlg-portrait" aria-hidden="true"><span class="dlg-portrait__initials">${initials}</span></div>
        <div class="dlg-body">
          <div class="dlg-head">
            <span class="dlg-speaker">${esc(speaker)}</span>
            ${role ? `<span class="dlg-role">${esc(role)}</span>` : ''}
          </div>
          <p class="dlg-text" id="dlg-text"></p>
          <div class="dlg-choices" id="dlg-choices">${choicesHtml}</div>
          <div class="dlg-foot">
            <span class="dlg-continue">${multi ? 'Выбери ответ' : 'Продолжить'} ${ico('arrow-right', 'ico--xs')}</span>
            <span class="dlg-hint">${multi ? `<kbd>1</kbd>–<kbd>${st.choices.length}</kbd> выбор` : '<kbd>Enter</kbd> далее'}${multi ? ' · <kbd>Enter</kbd> показать текст' : ''}</span>
          </div>
        </div>
      </div>`;
    const textEl = $('#dlg-text', this.el.dialogue);
    const reduced = this._reducedMotion();
    if (reduced || !st.full) {
      st.shown = st.full.length;
      st.revealed = true;
      if (textEl) textEl.textContent = st.full;
      this._dlgReady();
    } else {
      st.shown = 0;
      if (textEl) textEl.textContent = '';
      st.timer = setInterval(() => {
        if (!this._dialogue || this._dialogue !== st) { clearInterval(st.timer); return; }
        st.shown = Math.min(st.full.length, st.shown + 1);
        if (textEl) textEl.textContent = st.full.slice(0, st.shown);
        if (st.shown >= st.full.length) {
          clearInterval(st.timer); st.timer = null;
          this._dlgReady();
        }
      }, 14);
      this._timers.add(st.timer);
    }
  }

  _reducedMotion() {
    try { return !!window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  _dlgReveal() {
    const st = this._dialogue;
    if (!st || st.revealed) return;
    if (st.timer) { clearInterval(st.timer); st.timer = null; this._timers.delete(st.timer); }
    st.shown = st.full.length;
    st.revealed = true;
    const textEl = this.el.dialogue ? $('#dlg-text', this.el.dialogue) : null;
    if (textEl) textEl.textContent = st.full;
    this._dlgReady();
  }

  _dlgReady() {
    const st = this._dialogue;
    if (!st) return;
    st.revealed = true;
    const ch = this.el.dialogue ? $('#dlg-choices', this.el.dialogue) : null;
    if (ch) ch.classList.add('is-ready');
  }

  _dialogueAdvance() {
    const st = this._dialogue;
    if (!st) return;
    if (nowMs() - st.openedAt < 120) return;
    if (!st.revealed) { this._dlgReveal(); return; }
    if (st.choices.length === 1) this._dialoguePick(0);
  }

  _dialogueEscape() {
    const st = this._dialogue;
    if (!st) return;
    if (st.choices.length === 1) { this._dialoguePick(0); return; }
    if (!st.revealed) this._dlgReveal();
  }

  _dialoguePick(index) {
    const st = this._dialogue;
    if (!st) return;
    if (nowMs() - st.openedAt < 120) return;
    if (!st.revealed) { this._dlgReveal(); return; }
    const idx = Number(index);
    if (!Number.isFinite(idx) || idx < 0 || idx >= st.choices.length) return;
    const choice = st.choices[idx];
    const id = choice ? choice.id : null;
    this._dismissDialogue(id);
  }

  _dismissDialogue(result, silent = false) {
    const st = this._dialogue;
    if (!st) {
      this.dialogueOpen = false;
      if (this.el.dialogue) { this.el.dialogue.hidden = true; this.el.dialogue.innerHTML = ''; }
      return;
    }
    if (st.timer) { clearInterval(st.timer); this._timers.delete(st.timer); st.timer = null; }
    if (st.resolved) return;
    st.resolved = true;
    this._dialogue = null;
    this.dialogueOpen = false;
    if (this.el.dialogue) { this.el.dialogue.hidden = true; this.el.dialogue.innerHTML = ''; }
    document.body.classList.remove('is-dialogue');
    if (!this.modalOpen && !this.introOpen && !this.titleOpen) document.body.classList.remove('is-modal');
    if (!silent) this._sfx('ui_click');
    const cb = st.onChoice;
    const value = result !== undefined ? result : (st.choices[0] ? st.choices[0].id : null);
    if (cb) {
      try { cb(value); } catch (e) { console.warn('[ui] onChoice error', e); }
    }
  }

  _onDialogueClick(e) {
    const st = this._dialogue;
    if (!st) return;
    const pick = e.target.closest('[data-dlg-choice]');
    if (pick) {
      const idx = Number(pick.getAttribute('data-dlg-choice'));
      this._dialoguePick(idx);
      return;
    }
    if (e.target.closest('.dialogue__panel') || e.target.closest('.dialogue__scrim')) {
      if (nowMs() - st.openedAt < 120) return;
      if (!st.revealed) this._dlgReveal();
      else if (st.choices.length === 1) this._dialoguePick(0);
    }
  }

  /* ═══════════════════════════ CONFIRM ═══════════════════════════ */

  _confirm(opts = {}) {
    return new Promise((resolve) => {
      if (this.confirmOpen) this._finishConfirm(false);
      this._confirmResolve = resolve;
      this.confirmOpen = true;
      this._confirmPrevFocus = document.activeElement;
      const danger = !!opts.danger;
      if (this.el.confirmTitle) this.el.confirmTitle.textContent = opts.title || 'Подтверждение';
      if (this.el.confirmText) this.el.confirmText.innerHTML = opts.text || '';
      if (this.el.confirmOk) {
        this.el.confirmOk.textContent = opts.ok || 'Подтвердить';
        this.el.confirmOk.classList.toggle('btn--danger', danger);
        this.el.confirmOk.classList.toggle('btn--primary', !danger);
      }
      if (this.el.confirmCancel) this.el.confirmCancel.textContent = opts.cancel || 'Отмена';
      if (this.el.confirmIcon) this.el.confirmIcon.innerHTML = ico(opts.icon || 'warning');
      if (this.el.confirmBox) this.el.confirmBox.classList.toggle('confirm--danger', danger);
      if (this.el.confirmLayer) this.el.confirmLayer.hidden = false;
      document.body.classList.add('is-modal');
      this._sfx('ui_open');
      this._later(() => { try { this.el.confirmOk?.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 40);
    });
  }

  _finishConfirm(result) {
    if (!this.confirmOpen) return;
    this.confirmOpen = false;
    if (this.el.confirmLayer) this.el.confirmLayer.hidden = true;
    if (!this.modalOpen && !this.dialogueOpen && !this.introOpen && !this.titleOpen) document.body.classList.remove('is-modal');
    this._sfx(result ? 'ui_confirm' : 'ui_close');
    const r = this._confirmResolve;
    this._confirmResolve = null;
    try { this._confirmPrevFocus?.focus?.({ preventScroll: true }); } catch (e) { /* ignore */ }
    if (r) r(!!result);
  }

  /* ═══════════════════════════ ТОСТЫ / ПОДСКАЗКА ═══════════════════════════ */

  toast(text, kind = 'info') {
    if (text == null || text === '' || !this.el.toastRoot) return;
    const kinds = { info: 'info', success: 'check', warn: 'warning', danger: 'skull', loot: 'backpack', quest: 'quest' };
    const k = kinds[kind] ? kind : 'info';
    const duration = k === 'danger' ? 5200 : k === 'quest' ? 4800 : k === 'warn' ? 4400 : 3800;
    const root = this.el.toastRoot;
    const el = document.createElement('div');
    el.className = `toast toast--${k}`;
    el.setAttribute('role', 'status');
    el.innerHTML = `<span class="toast__icon">${ico(kinds[k])}</span><span class="toast__text">${esc(text)}</span><span class="toast__timer" style="animation-duration:${duration}ms"></span>`;
    // Не копим больше 4 тостов.
    while (root.children.length >= 4) root.removeChild(root.firstElementChild);
    root.appendChild(el);
    const id = ++this._toastId;
    el.dataset.toastId = String(id);
    const timer = setTimeout(() => { this._timers.delete(timer); this._dismissToast(el); }, duration);
    this._timers.add(timer);
    el._uiTimer = timer;
    if (!this.titleOpen) this._sfx('ui_click');
  }

  _dismissToast(el) {
    if (!el || !el.parentElement) return;
    if (el._uiTimer) { clearTimeout(el._uiTimer); this._timers.delete(el._uiTimer); el._uiTimer = null; }
    el.classList.add('is-leaving');
    setTimeout(() => { try { el.remove(); } catch (e) { /* ignore */ } }, 260);
  }

  setPrompt(text) {
    this._promptText = text || null;
    const p = this.hud.prompt;
    if (!p) return;
    if (!text) { p.hidden = true; return; }
    let key = '', label = String(text);
    const m = PROMPT_KEY_RE.exec(label);
    if (m) { key = m[1]; label = m[2]; }
    else key = this._keybindLabel('interact', 'E');
    if (this._promptKey !== key) {
      this._promptKey = key;
      if (this.hud.promptKey) {
        this.hud.promptKey.textContent = key;
        // Длинные подписи (Пробел, Backspace) не должны вылезать за квадрат клавиши.
        this.hud.promptKey.classList.toggle('wide', String(key).length > 3);
      }
    }
    if (this._promptLabel !== label) { this._promptLabel = label; this._setText(this.hud.promptText, label); }
    p.hidden = false;
  }

  /* ═══════════════════════════ HUD ═══════════════════════════ */

  showHUD(show) {
    this.hudVisible = !!show;
    this._hideBoot();
    const root = this.hud.root || this.el.hud;
    if (root) root.classList.toggle('is-hidden', !show);
    document.body.classList.toggle('is-hud', !!show);
    if (!show) {
      this._releaseTouch();
      if (this.hud.prompt) this.hud.prompt.hidden = true;
    } else {
      this._hudT = 1;
      this._lastHp = null;
      this._hpGhost = 0;
      this._lastQuickAt = 0;
      this._lastTrackerAt = 0;
      this._lastMiniAt = 0;
      try { this._refreshHud(0.1); } catch (e) { console.warn('[ui] HUD init', e); }
    }
    this._applySettings();
  }

  update(dt = 0.016) {
    if (this._destroyed) return;
    const d = clamp(dt, 0, 0.12);
    this._t += d;
    // FPS
    this._fpsAcc += d; this._fpsFrames += 1;
    if (this._fpsAcc >= 0.5) {
      this._fpsVal = Math.round(this._fpsFrames / this._fpsAcc);
      this._fpsAcc = 0; this._fpsFrames = 0;
      if (this.hud.fps) this._setText(this.hud.fps, `${this._fpsVal} FPS`);
    }
    // Затухание вспышки урона и «призрака» здоровья
    if (this._damageFlash > 0) {
      this._damageFlash = Math.max(0, this._damageFlash - d * 2.6);
      if (this.el.fxDamage) this.el.fxDamage.style.opacity = String(this._damageFlash);
    }
    if (this.hudVisible && !this.titleOpen) {
      const ghostTarget = this._hpGhost || 0;
      const hpNow = this._lastHp == null ? ghostTarget : this._lastHp;
      if (ghostTarget > hpNow) {
        this._hpGhost = Math.max(hpNow, ghostTarget - d * 26);
        if (this.hud.hpGhost) this.hud.hpGhost.style.width = `${clamp((this._hpGhost / (this._hpMax || 100)) * 100, 0, 100)}%`;
      }
    }
    if (!this.hudVisible || this.titleOpen || this.introOpen || this._destroyed) return;
    this._hudT += d;
    if (this._hudT >= 0.1) {
      const step = this._hudT;
      this._hudT = 0;
      try { this._refreshHud(step); } catch (e) { console.warn('[ui] HUD update', e); }
    }
  }

  _refreshHud(dt = 0.1) {
    if (!this.game || !this.hud.root) return;
    let hi = null;
    try { if (typeof this.game.getHudInfo === 'function') hi = this.game.getHudInfo(); } catch (e) { hi = null; }
    const st = (() => { try { return this.game.state || null; } catch (e) { return null; } })();
    const p = st && st.player ? st.player : null;
    if (!hi && p) {
      hi = {
        hp: p.hp, maxHp: p.maxHp, stamina: p.stamina, maxStamina: p.maxStamina, radiation: p.radiation, bleeding: p.bleeding,
        level: p.level, xp: p.xp, xpNext: p.xpNext, money: p.money, callsign: p.callsign || p.name || 'Курьер', faction: 'Вольные',
      };
    }
    if (!hi) hi = {};
    const now = nowMs();

    /* — витальные — */
    const hp = Math.max(0, Number(hi.hp) || 0);
    const maxHp = Math.max(1, Number(hi.maxHp) || 100);
    const stamina = Math.max(0, Number(hi.stamina) || 0);
    const maxStamina = Math.max(1, Number(hi.maxStamina) || 100);
    const rad = clamp(Number(hi.radiation) || 0, 0, 100);
    const bleeding = Number(hi.bleeding) || 0;
    const prevHp = this._lastHp;
    if (prevHp != null && hp < prevHp - 0.4) {
      this._hpGhost = Math.max(this._hpGhost || 0, prevHp);
      this._damageFlash = Math.min(1, (this._damageFlash || 0) + 0.45 + (prevHp - hp) / 45);
    }
    this._lastHp = hp;
    this._hpMax = maxHp;
    if (prevHp == null) this._hpGhost = hp;
    const hpPct = clamp((hp / maxHp) * 100, 0, 100);
    const stPct = clamp((stamina / maxStamina) * 100, 0, 100);
    const radPct = clamp(rad, 0, 100);
    if (this.hud.hpFill) this.hud.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    if (this.hud.staminaFill) this.hud.staminaFill.style.width = `${stPct.toFixed(1)}%`;
    if (this.hud.radFill) this.hud.radFill.style.width = `${radPct.toFixed(1)}%`;
    this._setText(this.hud.hp, Math.round(hp));
    this._setText(this.hud.hpMax, Math.round(maxHp));
    this._setText(this.hud.stamina, Math.round(stamina));
    this._setText(this.hud.staminaMax, Math.round(maxStamina));
    this._setText(this.hud.rad, Math.round(rad));
    this._setAttr(this.hud.hpBar, 'aria-valuenow', Math.round(hp));
    this._setAttr(this.hud.staminaBar, 'aria-valuenow', Math.round(stamina));
    this._setAttr(this.hud.radBar, 'aria-valuenow', Math.round(rad));
    if (this.hud.vitalHp) this.hud.vitalHp.classList.toggle('is-low', hp / maxHp <= 0.3);
    if (this.hud.vitalStamina) this.hud.vitalStamina.classList.toggle('is-low', stamina / maxStamina <= 0.12);
    if (this.hud.vitalRad) {
      this.hud.vitalRad.classList.toggle('is-warn', rad > 35 && rad <= 70);
      this.hud.vitalRad.classList.toggle('is-danger', rad > 70);
    }
    if (this.hud.bleed) this.hud.bleed.hidden = !(bleeding > 0);
    this._setText(this.hud.callsign, String(hi.callsign || hi.name || 'Курьер').toUpperCase());
    this._setText(this.hud.level, hi.level || 1);
    this._setText(this.hud.faction, hi.faction || 'Вольные');
    this._setText(this.hud.xp, Math.round(Number(hi.xp) || 0));
    this._setText(this.hud.xpNext, Math.round(Number(hi.xpNext) || 0));
    this._setText(this.hud.money, fmtMoney(hi.money || 0));

    /* — статус — */
    const em = hi.emission || (() => { try { return this.game.getEmissionInfo ? this.game.getEmissionInfo() : null; } catch (e) { return null; } })() || {};
    const phase = em.phase || 'calm';
    const sheltered = !!(em.sheltered || hi.inShelter);
    let statusText = 'В норме', statusCls = '';
    if (bleeding > 0) { statusText = 'Кровотечение'; statusCls = 'is-danger'; }
    else if (hp / maxHp <= 0.28) { statusText = 'Критическое состояние'; statusCls = 'is-danger'; }
    else if (rad > 70) { statusText = 'Острая лучевая'; statusCls = 'is-danger'; }
    else if (rad > 35) { statusText = 'Облучён'; statusCls = 'is-warn'; }
    else if (phase === 'active' && sheltered) { statusText = 'В укрытии'; statusCls = 'is-cyan'; }
    else if (phase === 'active') { statusText = 'Выброс!'; statusCls = 'is-danger'; }
    else if (phase === 'warning') { statusText = 'Тревога: Выброс'; statusCls = 'is-warn'; }
    this._setText(this.hud.status, statusText);
    if (this.hud.statusWrap && this.hud.statusWrap.__uiCls !== statusCls) {
      this.hud.statusWrap.__uiCls = statusCls;
      this.hud.statusWrap.classList.remove('is-warn', 'is-danger', 'is-cyan');
      if (statusCls) this.hud.statusWrap.classList.add(statusCls);
    }

    /* — классы тела для эффектов — */
    const body = document.body;
    body.classList.toggle('is-lowhp', hp / maxHp <= 0.28 && hp > 0);
    body.classList.toggle('is-bleeding', bleeding > 0);
    body.classList.toggle('is-rad', rad > 35);
    body.classList.toggle('is-emission-warning', phase === 'warning');
    body.classList.toggle('is-emission-active', phase === 'active');
    body.classList.toggle('is-shelter', sheltered);
    if (this.el.fxRad) this.el.fxRad.style.opacity = rad > 35 ? String(clamp((rad - 35) / 65, 0, 1) * 0.85) : '0';

    /* — часы и погода — */
    let clock = null;
    try { if (typeof this.game.getClockInfo === 'function') clock = this.game.getClockInfo(); } catch (e) { clock = null; }
    if (clock) {
      this._setText(this.hud.time, clock.time || '--:--');
      this._setText(this.hud.period, clock.period || '');
      this._setText(this.hud.day, clock.day || 1);
      this._setText(this.hud.weather, clock.weatherName || clock.weather || '—');
      const w = ['sun', 'cloud', 'rain', 'fog', 'storm'].includes(clock.weatherIcon) ? clock.weatherIcon : 'sun';
      const href = `#i-${w}`;
      if (this.hud.weatherUse && this.hud.weatherUse.__uiHref !== href) {
        this.hud.weatherUse.__uiHref = href;
        this.hud.weatherUse.setAttribute('href', href);
      }
    }

    /* — Выброс — */
    if (this.hud.emission) {
      const phaseNow = phase;
      if (this.hud.emission.dataset.phase !== phaseNow) this.hud.emission.dataset.phase = phaseNow;
      let emText = '', emFill = 0, emLabel = 'Выброс';
      if (phaseNow === 'calm') {
        const left = Math.max(0, Number(em.secondsToNext) || 0);
        emText = `через ${fmtTime(left)}`;
        emFill = clamp(1 - left / 120, 0, 1) * 100;
      } else if (phaseNow === 'warning') {
        const left = Math.max(0, Number(em.warningLeft) || 0);
        emText = `через ${fmtTime(left)}`;
        emFill = clamp(1 - left / 35, 0, 1) * 100;
        emLabel = 'Выброс';
      } else if (phaseNow === 'active') {
        const left = Math.max(0, Number(em.activeLeft) || 0);
        emText = `активен ${fmtTime(left)}`;
        emFill = clamp(1 - left / 18, 0, 1) * 100;
        emLabel = 'Выброс';
      } else if (phaseNow === 'after') {
        emText = 'волна прошла';
        emFill = 100;
        emLabel = 'Выброс';
      }
      this._setText(this.hud.emissionLabel, emLabel);
      this._setText(this.hud.emissionText, emText);
      if (this.hud.emissionFill) this.hud.emissionFill.style.width = `${emFill.toFixed(0)}%`;
    }

    /* — оружие / экипировка — */
    let eq = null;
    try { if (typeof this.game.getEquipmentView === 'function') eq = this.game.getEquipmentView(); } catch (e) { eq = null; }
    this._updateWeapon(eq, hi);
    this._updateArtifacts(eq);

    /* — быстрые слоты — */
    if (now - (this._lastQuickAt || 0) > 350) {
      this._lastQuickAt = now;
      let qc = null;
      try { if (typeof this.game.getQuickCounts === 'function') qc = this.game.getQuickCounts(); } catch (e) { qc = null; }
      if (!qc) {
        qc = { medkit: 0, bandage: 0, antirad: 0, energy: 0 };
        try {
          for (const it of (st && st.inventory) || []) if (it.id in qc) qc[it.id] = it.qty;
        } catch (e) { /* ignore */ }
      }
      for (const btn of this.hud.quickBtns) {
        const kind = btn.getAttribute('data-quick');
        const count = Number(qc[kind]) || 0;
        const cEl = btn.querySelector('.quick__count');
        if (cEl) this._setText(cEl, count);
        btn.classList.toggle('is-empty', count <= 0);
        btn.setAttribute('aria-label', `${btn.getAttribute('title') || kind}: ${count} шт.`);
      }
    }

    /* — трекер задания — */
    if (now - (this._lastTrackerAt || 0) > 450) {
      this._lastTrackerAt = now;
      this._updateTracker();
    }

    /* — детектор — */
    let det = null;
    try { if (typeof this.game.getDetectorInfo === 'function') det = this.game.getDetectorInfo(); } catch (e) { det = null; }
    if (!det) det = hi.detector || null;
    this._updateDetector(det, eq);

    /* — мини-карта — */
    if (now - (this._lastMiniAt || 0) > 330) {
      this._lastMiniAt = now;
      let md = null;
      try { if (typeof this.game.getMapData === 'function') md = this.game.getMapData(); } catch (e) { md = null; }
      if (md) {
        try { this._drawMinimap(md); } catch (e) { /* ignore */ }
        const pl = md.player || (p ? { x: p.x, y: p.y } : null);
        if (pl) this._setText(this.hud.coords, `X ${String(Math.round(pl.x)).padStart(3, '0')} · Y ${String(Math.round(pl.y)).padStart(3, '0')}`);
      }
    }
  }

  _updateWeapon(eq, hi) {
    const h = this.hud;
    if (!h.weapon) return;
    let weapon = null;
    let activeIdx = 0;
    let slots = [null, null];
    if (eq && Array.isArray(eq.weapons)) {
      slots = [eq.weapons[0] || null, eq.weapons[1] || null];
      activeIdx = clamp(Number(eq.activeWeapon) || 0, 0, 1);
      weapon = slots[activeIdx] || slots[0] || slots[1] || null;
      if (weapon && weapon.slot != null) activeIdx = weapon.slot;
    }
    // слоты
    for (const el of h.weaponSlots || []) {
      const i = Number(el.getAttribute('data-slot'));
      if (el.classList.contains('is-active') !== (i === activeIdx && !!slots[i])) el.classList.toggle('is-active', i === activeIdx && !!slots[i]);
      if (el.classList.contains('is-empty') !== !slots[i]) el.classList.toggle('is-empty', !slots[i]);
    }
    const def = weapon && weapon.def ? weapon.def : null;
    let name = 'Без оружия', cls = 'Слот пуст', icon = 'knife', melee = true;
    let mag = 0, magSize = 0, reserve = 0, reloading = false, reloadProgress = 0, low = false, empty = false;
    if (weapon && def) {
      name = def.name || weapon.itemId;
      melee = !!(def.melee || !def.ammo);
      icon = def.icon || 'rifle';
      mag = Number(weapon.ammoInMag != null ? weapon.ammoInMag : weapon.mag) || 0;
      magSize = Math.max(1, Number(weapon.magSize) || Number(def.magSize) || 1);
      reserve = Number(weapon.reserve) || 0;
      const wc = WEAPON_CLASS[def.weaponClass || (def.melee ? 'melee' : def.icon)] || 'Оружие';
      cls = melee ? 'Ближний бой' : `${wc} · ${AMMO_LABEL[def.ammo] || def.ammo || ''}`;
      reloading = !!weapon.reloading || !!(hi && hi.reloading);
      reloadProgress = Number(weapon.reloadProgress);
      if (!Number.isFinite(reloadProgress) || reloadProgress <= 0) {
        reloadProgress = hi && hi.reloading && hi.reloading.total ? 1 - hi.reloading.left / hi.reloading.total : 0;
      }
      reloadProgress = clamp(reloadProgress, 0, 1);
      low = !melee && mag <= magSize * 0.25;
      empty = !melee && mag <= 0;
    }
    this._setText(h.weaponName, name);
    this._setText(h.weaponClass, cls);
    if (h.weaponUse) {
      const href = `#i-${['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'knife'].includes(icon) ? icon : 'rifle'}`;
      if (h.weaponUse.__uiHref !== href) { h.weaponUse.__uiHref = href; h.weaponUse.setAttribute('href', href); }
    }
    if (h.ammo) {
      h.ammo.classList.toggle('is-low', low && !empty);
      h.ammo.classList.toggle('is-empty', empty);
      h.ammo.classList.toggle('is-melee', melee);
    }
    this._setText(h.ammoMag, melee ? (weapon && def ? '∞' : '—') : mag);
    this._setText(h.ammoReserve, melee ? '' : reserve);
    if (h.ammoReserve && h.ammoReserve.parentElement) h.ammoReserve.style.display = melee ? 'none' : '';
    // магазинные деления
    if (h.magPips) {
      const sig = melee ? 'melee' : `${weapon ? weapon.itemId : 'none'}:${magSize}`;
      if (h.magPips.__uiSig !== sig) {
        h.magPips.__uiSig = sig;
        h.magPips.classList.toggle('is-melee', melee);
        let html = '';
        const n = Math.min(30, Math.max(1, magSize));
        for (let i = 0; i < n; i++) html += '<i></i>';
        h.magPips.innerHTML = html;
        h.magPips.__uiPips = $$('i', h.magPips);
      }
      const pips = h.magPips.__uiPips || [];
      const n = pips.length;
      const fill = melee ? 0 : Math.min(n, Math.round((mag / magSize) * n));
      for (let i = 0; i < n; i++) {
        const on = i < fill;
        if (pips[i].classList.contains('is-full') !== on) pips[i].classList.toggle('is-full', on);
      }
      h.magPips.classList.toggle('is-low', low && !empty);
    }
    // перезарядка
    if (h.reload) {
      const show = reloading && !melee && reloadProgress > 0 && reloadProgress < 0.999;
      h.reload.hidden = !show;
      if (show && h.reloadFill) h.reloadFill.style.width = `${Math.round(reloadProgress * 100)}%`;
      if (!show && h.reloadFill) h.reloadFill.style.width = '0%';
    }
  }

  _updateArtifacts(eq) {
    const h = this.hud;
    if (!h.artSlots) return;
    let arts = [];
    if (eq && Array.isArray(eq.artifacts)) arts = eq.artifacts.slice(0, 3);
    while (arts.length < 3) arts.push(null);
    const sig = arts.map((a) => (a && a.itemId ? a.itemId : '')).join('|');
    if (h.artSlots.__uiSig === sig) return;
    h.artSlots.__uiSig = sig;
    const roman = ['I', 'II', 'III'];
    h.artSlots.innerHTML = arts.map((a, i) => {
      const def = a && a.def ? a.def : (a && a.itemId ? DATA_ITEMS[a.itemId] : null);
      if (!def) {
        return `<div class="art-chip art-chip--empty" title="Слот артефакта ${roman[i]} пуст"><span class="art-chip__orb">${ico('artifact')}</span><span class="art-chip__name">Слот ${roman[i]}</span><span class="art-chip__slot">${roman[i]}</span></div>`;
      }
      const glow = def.glow || '#f2ad55';
      const tip = `${def.name}${def.radiation != null ? ` · радиация +${fmtNum(def.radiation)}/с` : ''}${def.desc ? ` — ${def.desc}` : ''}`;
      const short = String(def.name || '').split(' ')[0].slice(0, 12);
      return `<div class="art-chip" style="--glow:${esc(glow)}" title="${esc(tip)}"><span class="art-chip__orb">${artifactSvg(def)}</span><span class="art-chip__name">${esc(short)}</span><span class="art-chip__slot">${roman[i]}</span></div>`;
    }).join('');
  }

  _updateTracker() {
    const h = this.hud;
    if (!h.quest) return;
    let tr = null;
    try { if (typeof this.game.getTracker === 'function') tr = this.game.getTracker(); } catch (e) { tr = null; }
    if (!tr) {
      h.quest.classList.add('is-empty');
      h.quest.classList.remove('is-side');
      this._setText(h.questKicker, 'Задание');
      this._setText(h.questType, '—');
      this._setText(h.questTitle, 'Нет активного задания');
      this._setText(h.questStep, 'Загляни в журнал или поговори с NPC');
      this._setText(h.questProgress, '');
      return;
    }
    h.quest.classList.remove('is-empty');
    const side = tr.type === 'side';
    h.quest.classList.toggle('is-side', side);
    this._setText(h.questKicker, side ? 'Побочный заказ' : 'Задание');
    this._setText(h.questType, QUEST_TYPE_LABEL[tr.type] || 'Задание');
    this._setText(h.questTitle, tr.title || 'Задание');
    this._setText(h.questStep, tr.stepText || '…');
    const progressBits = [];
    if (tr.stepsTotal) progressBits.push(`Шаг ${(Number(tr.step) || 0) + 1} / ${tr.stepsTotal}`);
    if (tr.distance != null && Number.isFinite(Number(tr.distance))) progressBits.push(`до цели ${Math.round(tr.distance)} т.`);
    if (Number(tr.count) > 1) progressBits.push(`${Math.min(Number(tr.progress) || 0, tr.count)} / ${tr.count}`);
    this._setText(h.questProgress, progressBits.join(' · '));
  }

  _updateDetector(det, eq) {
    const h = this.hud;
    if (!h.detector) return;
    const info = det || {};
    const signal = clamp(Number(info.signal) || 0, 0, 1);
    const anomaly = info.anomaly && ANOMALY_META[info.anomaly] ? info.anomaly : null;
    const meta = anomaly ? ANOMALY_META[anomaly] : null;
    const level = signal >= 0.72 ? 3 : signal >= 0.42 ? 2 : signal >= 0.12 ? 1 : 0;
    if (h.detector.dataset.level !== String(level)) h.detector.dataset.level = String(level);
    const aKey = anomaly || '';
    if (h.detector.dataset.anomaly !== aKey) h.detector.dataset.anomaly = aKey;
    const sigColor = level >= 3 ? '#ff8a70' : level === 2 ? '#f2ad55' : '#7fe7ff';
    if (h.detector.__uiColor !== sigColor) { h.detector.__uiColor = sigColor; h.detector.style.setProperty('--sig', sigColor); }
    const barsOn = Math.round(signal * 8);
    for (let i = 0; i < h.sigBars.length; i++) {
      const on = i < barsOn;
      if (h.sigBars[i].classList.contains('is-on') !== on) h.sigBars[i].classList.toggle('is-on', on);
    }
    this._setText(h.sigVal, signal.toFixed(2));
    if (h.anomalyUse) {
      const href = `#i-${meta ? meta.icon : (signal > 0.12 ? 'detector' : 'radiation')}`;
      if (h.anomalyUse.__uiHref !== href) { h.anomalyUse.__uiHref = href; h.anomalyUse.setAttribute('href', href); }
    }
    let anText = 'Фон чист';
    if (meta) anText = meta.label;
    else if (signal > 0.12) anText = 'Нестабильный фон';
    this._setText(h.anomalyText, anText);
    // имя детектора
    const detDef = eq && eq.detector && eq.detector.def ? eq.detector.def : (this.game.state && this.game.state.equipment ? DATA_ITEMS[this.game.state.equipment.detector] : null);
    if (detDef) this._setText(h.detectorName, detDef.name || 'Детектор');
    if (h.artifactNear) {
      const art = info.artifactNear ? info.artifact : null;
      h.artifactNear.hidden = !art;
      if (art) {
        const glow = art.glow || '#f2ad55';
        if (h.artifactNear.__uiArt !== (art.id || art.name)) {
          h.artifactNear.__uiArt = art.id || art.name;
          if (h.artifactNearOrb) {
            h.artifactNearOrb.style.setProperty('--glow', glow);
            h.artifactNearOrb.innerHTML = artifactSvg({ glow, shape: art.shape || 'orb' });
          }
          this._setText(h.artifactNearText, art.name || 'Артефакт');
        }
      } else {
        h.artifactNear.__uiArt = '';
      }
    }
  }

  /* ─────────────── мини-карта (радар) ─────────────── */

  _drawMinimap(data) {
    const c = this.hud.minimap;
    if (!c || !data) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const S = 360, C = S / 2, R = 172, TAU = Math.PI * 2;
    const p = data.player || { x: 0, y: 0 };
    const range = 74;
    const k = (R - 16) / range;
    const toPx = (x, y) => [C + ((Number(x) || 0) - p.x) * k, C + ((Number(y) || 0) - p.y) * k];
    ctx.clearRect(0, 0, S, S);
    const bg = ctx.createRadialGradient(C, C, 8, C, C, R + 6);
    bg.addColorStop(0, '#10201a');
    bg.addColorStop(0.62, '#0a1512');
    bg.addColorStop(1, '#050a08');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(C, C, R, 0, TAU); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(C, C, R, 0, TAU); ctx.clip();
    // Регионы — мягкие пятна
    for (const r of data.regions || []) {
      const cx = r.center && r.center.x != null ? r.center.x : (r.x || 0);
      const cy = r.center && r.center.y != null ? r.center.y : (r.y || 0);
      const [x, y] = toPx(cx, cy);
      const rr = Math.max(24, (Number(r.radius) || 36) * k);
      if (Math.hypot(x - C, y - C) > R + rr) continue;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, hexA(r.color, 0.22));
      g.addColorStop(1, hexA(r.color, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
    }
    // Сетка
    ctx.strokeStyle = 'rgba(231,225,207,.075)';
    ctx.lineWidth = 1;
    for (const f of [0.34, 0.67, 0.99]) { ctx.beginPath(); ctx.arc(C, C, R * f, 0, TAU); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(C - R, C); ctx.lineTo(C + R, C); ctx.moveTo(C, C - R); ctx.lineTo(C, C + R); ctx.stroke();
    // POI
    const disc = asSet(data.discovered);
    const hasDisc = data.discovered != null;
    for (const poi of data.pois || []) {
      const vis = poi.discovered != null ? !!poi.discovered : (hasDisc ? disc.has(poi.id) : true);
      if (!vis) continue;
      const [x, y] = toPx(poi.x, poi.y);
      const d = Math.hypot(x - C, y - C);
      if (d > R - 5) continue;
      const meta = poiTypeMeta(poi.type);
      const big = ['base', 'camp', 'final'].includes(poi.type);
      ctx.fillStyle = meta.color;
      ctx.beginPath(); ctx.arc(x, y, big ? 4.6 : 3, 0, TAU); ctx.fill();
      if (big) { ctx.strokeStyle = hexA(meta.color, 0.55); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.stroke(); }
    }
    // Маркеры
    const diamond = (x, y, size, color, fill = true) => {
      ctx.beginPath();
      ctx.moveTo(x, y - size); ctx.lineTo(x + size, y); ctx.lineTo(x, y + size); ctx.lineTo(x - size, y); ctx.closePath();
      if (fill) { ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = 'rgba(5,8,7,.9)'; ctx.lineWidth = 2; ctx.stroke(); }
      else { ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke(); }
    };
    for (const m of data.markers || []) {
      const [x, y] = toPx(m.x, m.y);
      if (Math.hypot(x - C, y - C) > R - 4) continue;
      if (m.kind === 'quest' || m.kind === 'tracked') {
        diamond(x, y, m.tracked ? 7 : 5.2, m.tracked ? '#ffd18c' : '#f2ad55');
        if (m.tracked) { ctx.strokeStyle = 'rgba(255,209,140,.55)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x, y, 12, 0, TAU); ctx.stroke(); }
      } else if (m.kind === 'stash') {
        ctx.fillStyle = '#7fe7ff'; ctx.fillRect(x - 4, y - 4, 8, 8); ctx.strokeStyle = 'rgba(5,8,7,.9)'; ctx.lineWidth = 2; ctx.strokeRect(x - 4, y - 4, 8, 8);
      } else if (m.kind === 'event') {
        ctx.fillStyle = '#e8563f'; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y + 5); ctx.lineTo(x - 6, y + 5); ctx.closePath(); ctx.fill();
      }
    }
    // Метка
    if (data.waypoint && Number.isFinite(Number(data.waypoint.x))) {
      let [x, y] = toPx(data.waypoint.x, data.waypoint.y);
      const dx = x - C, dy = y - C;
      const d = Math.hypot(dx, dy);
      if (d > R - 14) { x = C + (dx / d) * (R - 14); y = C + (dy / d) * (R - 14); }
      ctx.strokeStyle = 'rgba(127,231,255,.26)'; ctx.lineWidth = 1.4; ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.moveTo(C, C); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
      diamond(x, y, 6, '#7fe7ff');
    }
    // Игрок
    ctx.fillStyle = 'rgba(242,173,85,.16)'; ctx.beginPath(); ctx.arc(C, C, 17, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(242,173,85,.55)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(C, C, 17, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#ffd18c'; ctx.beginPath(); ctx.arc(C, C, 5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(C, C, 2, 0, TAU); ctx.fill();
    ctx.restore();
    // Обод и риски
    ctx.strokeStyle = 'rgba(231,225,207,.16)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(C, C, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(242,173,85,.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const r1 = R + 1, r2 = R + (i % 6 === 0 ? 9 : 5);
      ctx.beginPath(); ctx.moveTo(C + Math.cos(a) * r1, C + Math.sin(a) * r1); ctx.lineTo(C + Math.cos(a) * r2, C + Math.sin(a) * r2); ctx.stroke();
    }
  }

  /* ─────────────── клики по HUD ─────────────── */

  _onHudClick(e) {
    const openBtn = e.target.closest('[data-open]');
    if (openBtn) {
      e.preventDefault();
      this._sfx('ui_click');
      const name = openBtn.getAttribute('data-open');
      if (name === 'map' || name === 'inventory' || name === 'journal' || name === 'skills' || name === 'codex') {
        this.openPanel(this._lastPdaTab && name === 'map' && openBtn.classList.contains('hud-iconbtn--touch') ? this._lastPdaTab : name);
      } else {
        this.openPanel(name);
      }
      return;
    }
    const quick = e.target.closest('[data-quick]');
    if (quick) {
      e.preventDefault();
      const kind = quick.getAttribute('data-quick');
      this._call('useQuickItem', kind);
      quick.classList.remove('is-flash');
      void quick.offsetWidth;
      quick.classList.add('is-flash');
      this._sfx('ui_click');
      this._hudT = 1;
      this._lastQuickAt = 0;
      return;
    }
    if (e.target.closest('#btn-cycle-weapon')) {
      e.preventDefault();
      this._call('cycleWeapon');
      this._sfx('ui_click');
      this._lastHudForce = nowMs();
      this._hudT = 1;
      return;
    }
    if (e.target.closest('#hud-quest')) {
      e.preventDefault();
      this._sfx('ui_click');
      this.openPanel('journal');
      return;
    }
  }

  /* ═══════════════════════════ МОДАЛЬНЫЕ ПАНЕЛИ ═══════════════════════════ */

  openPanel(name, opts = {}) {
    if (!name || this._destroyed) return;
    const panel = String(name);
    // Открытие любой панели выключает режим переназначения клавиш.
    if (this.rebinding) this.rebinding = null;
    if (this.introOpen) this._closeIntroSilently();
    if (this.dialogueOpen) this._dismissDialogue(null, true);
    if (this.confirmOpen) this._finishConfirm(false);
    this._hideBoot();
    const prev = this.modalName;
    const prevOpts = this.modalOpts;
    if (this.modalOpen && prev && prev !== panel) this._notifyPanelClosed(prev, prevOpts);
    if (prev !== panel) {
      if (panel === 'trade') { this._tradeQty = {}; this._tradMode = 'buy'; }
      if (panel === 'loot') this._lootOpts = opts || {};
      if (panel === 'camp') this._campOpts = opts || {};
      if (panel === 'npc' || panel === 'guide' || panel === 'mechanic' || panel === 'craft' || panel === 'trade') {
        const nid = opts && opts.npcId ? opts.npcId : null;
        if (nid) this._npcId = nid;
        if (panel === 'guide' && nid) this._guideNpcId = nid;
      }
      if (panel === 'map') { this._mapSelTouched = false; }
    }
    this.modalOpen = true;
    this.modalName = panel;
    this.modalOpts = opts || {};
    if (PDA_IDS.has(panel)) {
      this._pdaTab = panel;
      this._pdaFromTitle = !!(opts && opts.fromTitle) || this.titleOpen;
      if (!this._pdaFromTitle) this._lastPdaTab = panel;
    }
    if (panel === 'death' || panel === 'ending') this._panelStack = [];
    this._releaseTouch();
    if (this.el.modal) {
      this.el.modal.dataset.size = PANEL_SIZES[panel] || 'lg';
      this.el.modal.hidden = false;
    }
    document.body.classList.add('is-modal');
    this._renderPanel(true);
    this._sfx('ui_open');
  }

  _switchPdaTab(tab) {
    if (!this.modalOpen || !PDA_IDS.has(tab)) return;
    if (this.modalName === tab) return;
    const prevName = this.modalName;
    this.modalName = tab;
    this._pdaTab = tab;
    if (!this._pdaFromTitle) this._lastPdaTab = tab;
    this._mapSelTouched = false;
    this._notifyPanelClosed(prevName, this.modalOpts);
    this._renderPanel(true);
    this._sfx('ui_click');
  }

  closePanel(opts = {}) {
    this.rebinding = null;
    if (!this.modalOpen) return;
    const closing = this.modalName;
    if (this._panelStack.length && !(opts && opts.force)) {
      const ret = this._panelStack.pop();
      this.openPanel(ret.name, ret.opts || {});
      return;
    }
    this._notifyPanelClosed(closing, this.modalOpts);
    this._forceCloseModal();
    this._sfx('ui_close');
  }

  _forceCloseModal() {
    this.rebinding = null;
    this.modalOpen = false;
    this.modalName = null;
    this.modalOpts = {};
    this._panelStack = [];
    if (this.el.modal) this.el.modal.hidden = true;
    if (this.el.panelRoot) this.el.panelRoot.innerHTML = '';
    this._mapData = null;
    this._mapSel = null;
    this._mapSelTouched = false;
    if (!this.dialogueOpen && !this.introOpen && !this.titleOpen && !this.confirmOpen) document.body.classList.remove('is-modal');
    this._releaseTouch();
  }

  _notifyPanelClosed(name, opts) {
    if (!name) return;
    try { if (typeof this.game.onPanelClosed === 'function') this.game.onPanelClosed(name, opts || {}); } catch (e) { /* ignore */ }
  }

  refresh() {
    this._applySettings();
    if (this.modalOpen) {
      try { this._renderPanel(false); } catch (e) { console.warn('[ui] refresh failed', e); }
    }
    this._hudT = 1;
    this._lastQuickAt = 0;
    this._lastTrackerAt = 0;
    if (this.titleOpen) this._updateTitleSave(this._titleHasSave);
  }

  isModalOpen() {
    return !!(this.modalOpen || this.dialogueOpen || this.introOpen || this.confirmOpen);
  }

  getModalName() {
    if (this.modalOpen) return this.modalName;
    if (this.dialogueOpen) return 'dialogue';
    if (this.introOpen) return 'intro';
    if (this.confirmOpen) return 'confirm';
    if (this.titleOpen) return 'title';
    return null;
  }

  _captureScroll() {
    const out = {};
    if (!this.el.panelRoot) return out;
    for (const el of $$('[data-scroll]', this.el.panelRoot)) {
      const k = el.getAttribute('data-scroll');
      if (k) out[k] = el.scrollTop;
    }
    return out;
  }

  _restoreScroll(map) {
    if (!map || !this.el.panelRoot) return;
    for (const el of $$('[data-scroll]', this.el.panelRoot)) {
      const k = el.getAttribute('data-scroll');
      if (k && map[k] != null) el.scrollTop = map[k];
    }
  }

  _renderPanel(initial = false) {
    const name = this.modalName;
    if (!name || !this.el.panelRoot) return;
    const scroll = this._captureScroll();
    let html = '';
    try {
      switch (name) {
        case 'map': html = this._renderMapPanel(); break;
        case 'journal': html = this._renderJournalPanel(); break;
        case 'inventory': html = this._renderInventoryPanel(); break;
        case 'skills': html = this._renderSkillsPanel(); break;
        case 'codex': html = this._renderCodexPanel(); break;
        case 'records': html = this._renderRecordsPanel(); break;
        case 'pause': html = this._renderPausePanel(); break;
        case 'settings': html = this._renderSettingsPanel(); break;
        case 'controls': html = this._renderControlsPanel(); break;
        case 'trade': html = this._renderTradePanel(); break;
        case 'npc': html = this._renderNpcPanel(); break;
        case 'mechanic': html = this._renderMechanicPanel(); break;
        case 'craft': html = this._renderCraftPanel(); break;
        case 'stash': html = this._renderStashPanel(); break;
        case 'loot': html = this._renderLootPanel(); break;
        case 'camp': html = this._renderCampPanel(); break;
        case 'guide': html = this._renderGuidePanel(); break;
        case 'death': html = this._renderDeathPanel(); break;
        case 'ending': html = this._renderEndingPanel(); break;
        default: html = this._renderUnknownPanel(name); break;
      }
    } catch (e) {
      console.error('[ui] panel render failed:', name, e);
      html = this._errorPanel(name, e);
    }
    this.el.panelRoot.innerHTML = html;
    this._restoreScroll(scroll);
    if (name === 'trade') this._applyTradeMode();
    if (name === 'map') {
      // Сначала синхронно (чтобы карта была готова и в dump-dom), затем ещё раз после layout.
      try { this._sizeMap(); this._drawPdaMap(); } catch (e) { console.warn('[ui] map draw', e); }
      requestAnimationFrame(() => {
        if (this.modalOpen && this.modalName === 'map') {
          try { this._sizeMap(); this._drawPdaMap(); } catch (e) { console.warn('[ui] map draw', e); }
        }
      });
    }
    if (name === 'death' || name === 'ending') {
      const sc = $('.death__inner, .ending', this.el.panelRoot);
      if (sc && name === 'ending') { try { sc.scrollTop = 0; } catch (e) { /* ignore */ } }
    }
  }

  /* ─────────────── общие части панелей ─────────────── */

  _head({ icon = 'logo', kicker = 'СЕКТОР 17', title = '', tabs = '', meta = '', close = true } = {}) {
    return `<header class="panel-head">
      <div class="panel-brand">
        <span class="panel-brand__icon">${ico(icon)}</span>
        <span class="panel-brand__text"><span class="panel-brand__kicker">${esc(kicker)}</span><span class="panel-brand__title">${esc(title)}</span></span>
      </div>
      ${tabs || ''}
      <div class="panel-head__meta">${meta || ''}${close ? `<button class="icon-btn panel-close" type="button" data-close aria-label="Закрыть" title="Закрыть (Esc)">${ico('close')}</button>` : ''}</div>
    </header>`;
  }

  _headMeta() {
    const parts = [];
    try {
      const clock = typeof this.game.getClockInfo === 'function' ? this.game.getClockInfo() : null;
      if (clock && clock.time) parts.push(`<span class="panel-head__chip panel-head__chip--time">${ico('clock', 'ico--xs')}<b>${esc(clock.time)}</b> · День ${esc(clock.day || 1)}</span>`);
    } catch (e) { /* ignore */ }
    try {
      const hi = typeof this.game.getHudInfo === 'function' ? this.game.getHudInfo() : null;
      if (hi && hi.money != null) parts.push(`<span class="panel-head__chip panel-head__chip--money">${ico('coin', 'ico--xs')}<b>${fmtMoney(hi.money)}</b> ₽</span>`);
    } catch (e) { /* ignore */ }
    return parts.join('');
  }

  _pdaCounts() {
    const out = { journal: 0, skills: 0 };
    try {
      const j = typeof this.game.getJournalInfo === 'function' ? this.game.getJournalInfo() : null;
      if (j && Array.isArray(j.active)) out.journal = j.active.length;
    } catch (e) { /* ignore */ }
    try {
      const s = typeof this.game.getSkillsInfo === 'function' ? this.game.getSkillsInfo() : null;
      if (s) out.skills = Number(s.skillPoints) || 0;
    } catch (e) { /* ignore */ }
    return out;
  }

  _pdaTabs(active, counts) {
    const c = counts || this._pdaCounts();
    return `<nav class="pda-tabs" role="tablist" aria-label="Разделы КПК">${PDA_TABS.map((t) => {
      let badge = '';
      if (t.id === 'journal' && c.journal > 0) badge = `<span class="pda-tab__badge" title="Активных заданий: ${c.journal}">${c.journal}</span>`;
      if (t.id === 'skills' && c.skills > 0) badge = `<span class="pda-tab__badge" title="Свободных очков навыков: ${c.skills}">${c.skills}</span>`;
      return `<button class="pda-tab ${t.id === active ? 'is-active' : ''}" type="button" role="tab" aria-selected="${t.id === active}" data-pda-tab="${t.id}" title="${esc(t.label)}${t.key ? ` (${t.key})` : ''}">${ico(t.icon)}<span>${esc(t.label)}</span>${badge}</button>`;
    }).join('')}</nav>`;
  }

  _pdaHead(tab) {
    const t = PDA_TABS.find((x) => x.id === tab) || PDA_TABS[0];
    const counts = this._pdaCounts();
    return this._head({
      icon: t.icon,
      kicker: 'КПК // СЕКТОР 17',
      title: t.label,
      tabs: this._pdaTabs(tab, counts),
      meta: this._headMeta(),
    });
  }

  _window({ pda = false, head = '', body = '', bodyClass = '', cls = '' } = {}) {
    const name = this.modalName || 'panel';
    return `<div class="panel-window panel-window--${esc(cls || (pda ? 'pda' : name))}" data-panel="${esc(name)}">
      <div class="modal-bg" aria-hidden="true"></div>
      ${head}
      <div class="${pda ? 'pda-body' : 'panel-body'} ${bodyClass}">${body}</div>
    </div>`;
  }

  _emptyState(icon, title, text = '') {
    return `<div class="empty-state"><span class="empty-state__icon">${ico(icon)}</span><span class="empty-state__title">${esc(title)}</span>${text ? `<span class="empty-state__text">${esc(text)}</span>` : ''}</div>`;
  }

  _renderUnknownPanel(name) {
    return this._window({
      head: this._head({ icon: 'info', kicker: 'СЕКТОР 17', title: 'Раздел' }),
      bodyClass: 'panel-scroll',
      body: this._emptyState('info', 'Раздел недоступен', `Неизвестный раздел интерфейса: ${name}.`),
    });
  }

  _errorPanel(name, err) {
    let msg = 'Попробуй открыть раздел ещё раз.';
    if (err && /state|undefined|null/i.test(String(err.message || ''))) msg = 'Данные ещё не загружены. Начни спуск или загрузи сохранение.';
    return `<div class="panel-window panel-window--${esc(name)}" data-panel="${esc(name)}">
      <div class="modal-bg" aria-hidden="true"></div>
      ${this._head({ icon: 'warning', kicker: 'СЕКТОР 17', title: 'Сбой терминала' })}
      <div class="panel-body panel-scroll">${this._emptyState('warning', 'Не удалось открыть раздел', msg)}</div>
    </div>`;
  }

  _scrollToDetail(sel) {
    if (!isNarrow()) return;
    this._later(() => {
      if (!this.modalOpen || !this.el.panelRoot) return;
      const el = $(sel, this.el.panelRoot);
      if (!el) return;
      try { el.scrollIntoView({ behavior: this._reducedMotion() ? 'auto' : 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
    }, 60);
  }

  _share() {
    let text = '';
    try {
      if (typeof this.game.getRecordsInfo === 'function') text = this.game.getRecordsInfo()?.shareText || '';
      if (!text && typeof this.game.getEndingInfo === 'function') text = this.game.getEndingInfo()?.shareText || '';
      if (!text && typeof this.game.getShareText === 'function') text = this.game.getShareText() || '';
    } catch (e) { text = ''; }
    this._copy(text || '«СЕКТОР 17: Эхо Гелиоса» — Зона не прощает. Она запоминает. Играй в браузере: https://dimono39.github.io/projects/sector-17/');
  }

  async _copy(text) {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; }
    } catch (e) { ok = false; }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e) { ok = false; }
    }
    if (ok) { this.toast('Текст для шаринга скопирован в буфер обмена', 'success'); this._sfx('ui_confirm'); }
    else this.toast('Не удалось скопировать. Текст для шаринга есть в разделах «Рекорды» и «Концовка».', 'warn');
  }

  /* ─────────────── обработка кликов в панелях ─────────────── */

  _onPanelClick(e) {
    if (!this.modalOpen || !this.el.panelRoot) return;
    if (e.target && e.target.id === 'pda-map-canvas') { this._onMapCanvasClick(e); return; }
    const t = e.target.closest ? e.target.closest('button') : null;
    if (!t || !this.el.panelRoot.contains(t)) return;
    const d = t.dataset || {};
    const has = (a) => t.hasAttribute(a);
    const click = () => this._sfx('ui_click');

    if (has('data-close')) { this.closePanel(); return; }
    if (d.pdaTab) { this._switchPdaTab(d.pdaTab); return; }
    if (d.controlsBack !== undefined) { this.closePanel(); return; }

    /* управление: переназначение клавиш */
    if (d.rebindAction) { click(); this._startRebind(d.rebindAction); return; }
    if (has('data-rebind-cancel')) { this._cancelRebind(); return; }
    if (has('data-keybind-reset')) { this._resetKeybinds(); return; }

    /* карта */
    if (d.poi != null) {
      const id = d.poi;
      this._mapSel = id;
      this._mapSelTouched = true;
      click();
      const ok = this._call('setWaypoint', id);
      if (ok === undefined && typeof this.game.setWaypoint !== 'function') this._renderPanel(false);
      return;
    }
    if (d.mapSet) {
      this._mapSel = d.mapSet;
      this._mapSelTouched = true;
      click();
      this._call('setWaypoint', d.mapSet);
      return;
    }
    if (has('data-map-clear')) {
      click();
      this._call('setWaypoint', null);
      return;
    }

    /* журнал */
    if (has('data-quest-select')) {
      this._journalSel = t.getAttribute('data-quest-select');
      click();
      this._renderPanel(false);
      this._scrollToDetail('.journal-detail');
      return;
    }
    if (d.questAction) { this._questAction(d.questAction, t.getAttribute('data-quest-id')); return; }

    /* инвентарь */
    if (d.invFilter) {
      this._invFilter = d.invFilter;
      this._invSel = null;
      click();
      this._renderPanel(false);
      return;
    }
    if (has('data-inv-item')) {
      this._invSel = t.getAttribute('data-inv-item');
      click();
      this._renderPanel(false);
      this._scrollToDetail('.inv-detail');
      return;
    }
    if (d.invAction) { this._invAction(d.invAction, d.itemId, d.slot, t); return; }
    if (d.equipActivate != null) {
      click();
      const slot = Number(d.equipActivate);
      const res = this._call('switchWeapon', slot);
      if (res === undefined && typeof this.game.switchWeapon !== 'function') this._renderPanel(false);
      return;
    }
    if (d.equipRemove) { this._equipRemove(d.equipRemove); return; }

    /* навыки */
    if (d.perk) { this._takePerk(d.perk); return; }

    /* кодекс */
    if (d.codexCat) {
      this._codexCat = d.codexCat;
      this._codexEntry = null;
      click();
      this._renderPanel(false);
      return;
    }
    if (has('data-codex-entry')) {
      this._codexEntry = t.getAttribute('data-codex-entry');
      click();
      this._renderPanel(false);
      this._scrollToDetail('.codex-read');
      return;
    }

    /* рекорды / шаринг */
    if (has('data-share')) { click(); this._share(); return; }

    /* пауза */
    if (d.menuAction) { this._menuAction(d.menuAction); return; }

    /* настройки */
    if (d.settingToggle) { click(); this._toggleSetting(d.settingToggle); return; }
    if (d.settingDifficulty) { click(); this._setDifficulty(d.settingDifficulty); return; }
    if (has('data-open-controls')) {
      click();
      this._panelStack.push({ name: 'settings', opts: this.modalOpts });
      this.openPanel('controls', this.modalOpts);
      return;
    }

    /* торговля */
    if (d.tradeMode) { click(); this._tradMode = d.tradeMode; this._applyTradeMode(); return; }
    if (d.tradeQty) { this._tradeQtyStep(d.tradeQty); return; }
    if (d.tradeBuy) { this._tradeBuy(d.tradeBuy); return; }
    if (d.tradeSell) { this._tradeSell(d.tradeSell); return; }

    /* NPC */
    if (d.npcService) { this._npcService(d.npcService); return; }
    if (d.npcAccept) { this._npcAccept(d.npcAccept); return; }

    /* мастерская / крафт / схрон / лут / костёр / проводник */
    if (d.mechUpgrade) { this._mechUpgrade(d.mechUpgrade); return; }
    if (d.craftId) { this._craft(d.craftId); return; }
    if (d.stashOp) { this._stashOp(d.stashOp, d.itemId); return; }
    if (d.lootIndex != null) { this._lootTake(Number(d.lootIndex)); return; }
    if (has('data-loot-all')) { this._lootTakeAll(); return; }
    if (d.campAction) { this._campAction(d.campAction); return; }
    if (d.guideGo) { this._guideGo(d.guideGo); return; }

    /* смерть / концовка */
    if (d.deathAction) { this._deathAction(d.deathAction); return; }
    if (d.endingAction) { this._endingAction(d.endingAction); return; }
  }

  _onPanelInput(e) {
    const t = e.target;
    if (!t || !this.modalOpen) return;
    if (t.matches && t.matches('input[data-setting-slider]')) {
      const key = t.getAttribute('data-setting-slider');
      const val = clamp(Number(t.value) / 100, 0, 1);
      this._setSetting(key, Math.round(val * 100) / 100);
      const out = t.parentElement ? t.parentElement.querySelector('.slider__val') : null;
      if (out) out.textContent = `${Math.round(val * 100)}%`;
      t.style.setProperty('--v', `${Math.round(val * 100)}%`);
    }
  }

  /* ═══════════════════════════ КАРТА ═══════════════════════════ */

  _renderMapPanel() {
    let data = null;
    try { data = typeof this.game.getMapData === 'function' ? this.game.getMapData() : null; } catch (e) { data = null; }
    const head = this._pdaHead('map');
    if (!data) {
      return this._window({ pda: true, head, body: this._emptyState('map', 'Карта недоступна', 'Карта откроется, когда ты выйдешь в Зону.') });
    }
    this._mapData = data;
    const regions = Array.isArray(data.regions) ? data.regions : [];
    const pois = Array.isArray(data.pois) ? data.pois : [];
    const hasDisc = data.discovered != null;
    const disc = asSet(data.discovered);
    const isDisc = (p) => (p.discovered != null ? !!p.discovered : (hasDisc ? disc.has(p.id) : true));
    const visible = pois.filter(isDisc);
    const waypoint = data.waypoint && Number.isFinite(Number(data.waypoint.x)) ? data.waypoint : null;
    const markers = Array.isArray(data.markers) ? data.markers : [];
    const questPois = new Set(markers.filter((m) => m.poiId).map((m) => m.poiId));
    // выбор POI
    let sel = this._mapSel ? visible.find((p) => p.id === this._mapSel) : null;
    if (!sel && !this._mapSelTouched) {
      const trackedM = markers.find((m) => m.kind === 'tracked' && m.poiId);
      const anyM = markers.find((m) => m.poiId);
      const want = (waypoint && waypoint.poiId) || (trackedM && trackedM.poiId) || (anyM && anyM.poiId) || null;
      if (want) sel = visible.find((p) => p.id === want) || null;
    }
    this._mapSel = sel ? sel.id : null;

    const poiBtns = visible.map((poi) => {
      const meta = poiTypeMeta(poi.type);
      const x = clamp(poi.x, 0, 320) / 320 * 100;
      const y = clamp(poi.y, 0, 320) / 320 * 100;
      const cls = ['poi',
        sel && sel.id === poi.id ? 'is-selected' : '',
        (waypoint && waypoint.poiId === poi.id) || questPois.has(poi.id) ? 'is-key' : '',
        x < 13 ? 'poi--left' : x > 87 ? 'poi--right' : '',
      ].filter(Boolean).join(' ');
      const side = y > 68 ? 'top' : 'bottom';
      return `<button type="button" class="${cls}" data-poi="${esc(poi.id)}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;--pc:${esc(meta.color)}" data-side="${side}" aria-label="${esc(poi.name)} — ${esc(meta.label)}" title="${esc(poi.name)}"><span class="poi__chip">${ico(poiIcon(poi))}</span><span class="poi__label">${esc(poi.name)}</span></button>`;
    }).join('');
    const pl = data.player || { x: 0, y: 0 };
    const plx = clamp(pl.x, 0, 320) / 320 * 100, ply = clamp(pl.y, 0, 320) / 320 * 100;

    const side = [
      sel ? this._mapPoiCard(sel, { data, regions, waypoint, questPois }) : this._mapHintCard(waypoint, pois),
      this._mapLegendCard(),
      this._mapRegionsCard(regions, sel),
      this._mapFoot(data, visible.length, pois.length),
    ].join('');

    const body = `<div class="pda-map">
      <div class="map-view">
        <div class="map-canvas-wrap" id="map-wrap">
          <canvas class="map-canvas" id="pda-map-canvas" aria-label="Карта Сектора 17"></canvas>
          <div class="map-overlay" id="map-overlay">${poiBtns}<div class="map-player" style="left:${plx.toFixed(2)}%;top:${ply.toFixed(2)}%" title="Ты здесь"></div></div>
          <div class="map-compass"><span>С</span><i></i></div>
          <div class="map-zoomhint">${ico('pin', 'ico--xs')} Клик по карте — поставить метку</div>
        </div>
      </div>
      <aside class="map-side" data-scroll="map-side">${side}</aside>
    </div>`;
    return this._window({ pda: true, head, body });
  }

  _mapPoiCard(poi, { data, regions, waypoint, questPois }) {
    const meta = poiTypeMeta(poi.type);
    const region = regions.find((r) => r.id === poi.region);
    const danger = clamp(Number(poi.danger || (region && region.danger) || 1), 1, 5);
    const isWp = !!(waypoint && waypoint.poiId === poi.id);
    const isQuest = questPois.has(poi.id);
    const badges = [];
    if (poi.safe) badges.push('<span class="badge badge--lime">Безопасно</span>');
    if (isQuest) badges.push('<span class="badge badge--amber">Цель задания</span>');
    if (isWp) badges.push('<span class="badge badge--cyan">Метка</span>');
    const desc = poi.desc || ({
      base: 'Безопасная база: здесь можно передохнуть, сохраниться и пополнить припасы.',
      camp: 'Костёр. Место, где можно перевести дух, поспать и собрать что-нибудь полезное.',
      anomaly: 'Аномальное поле. Держи детектор под рукой и не забывай про болты.',
      town: 'Мёртвый город. Тихо, пусто и очень внимательно.',
      industrial: 'Промзона. Здесь пахнет ржавчиной, мазутом и чужими проблемами.',
      ruin: 'Руины. Когда-то здесь жили люди; теперь здесь живёт Зона.',
      landmark: 'Ориентир, по которому сверяются сталкеры.',
      radio: 'Радиовышка. Отсюда Зона слышна особенно хорошо.',
      final: '«Гелиос-17». Точка, куда ведёт Эхо.',
    }[poi.type] || 'Точка интереса на карте Сектора.');
    const actions = isWp
      ? `<button class="btn btn--sm btn--ghost" type="button" data-map-clear>${ico('close', 'ico--sm')}Убрать метку</button>`
      : `<button class="btn btn--sm btn--primary" type="button" data-map-set="${esc(poi.id)}">${ico('pin', 'ico--sm')}Поставить метку</button>`;
    return `<div class="side-card poi-card">
      <div class="poi-card__head">
        <span class="poi-card__icon" style="--pc:${esc(meta.color)}">${ico(poiIcon(poi))}</span>
        <div>
          <div class="poi-card__name">${esc(poi.name)}</div>
          <div class="poi-card__type">${esc(meta.label)}${region ? ` · ${esc(region.name)}` : ''}</div>
        </div>
      </div>
      <div class="poi-card__meta">
        <span>Опасность ${dangerPips(danger)} <b style="color:var(--fog);font-weight:500;margin-left:2px">${esc(DANGER_LABELS[danger] || '')}</b></span>
        ${badges.join('')}
      </div>
      <p class="poi-card__desc">${esc(desc)}</p>
      <div class="poi-card__coords">Координаты: X ${Math.round(poi.x)} · Y ${Math.round(poi.y)}${poi.radius ? ` · радиус ${Math.round(poi.radius)} т.` : ''}</div>
      <div class="poi-card__actions">${actions}</div>
    </div>`;
  }

  _mapHintCard(waypoint, pois) {
    const wpLabel = waypoint ? (waypoint.label || (waypoint.poiId && (pois.find((p) => p.id === waypoint.poiId) || {}).name) || 'Метка') : '';
    const wpText = waypoint
      ? `<div class="poi-card__meta">${ico('pin', 'ico--xs')}<span>Метка: ${esc(wpLabel)} · X ${Math.round(waypoint.x)} · Y ${Math.round(waypoint.y)}</span></div>
         <div class="poi-card__actions"><button class="btn btn--sm btn--ghost" type="button" data-map-clear>${ico('close', 'ico--sm')}Убрать метку</button></div>`
      : `<div class="poi-card__coords">Метка не поставлена — выбери точку на карте.</div>`;
    return `<div class="side-card">
      <div class="side-title">${ico('map', 'ico--xs')} Карта Сектора 17</div>
      <div class="poi-card__empty"><b>Выбери точку.</b> Клик по значку POI откроет сведения и поставит метку. Клик по свободной клетке поставит метку на координаты.</div>
      ${wpText}
    </div>`;
  }

  _mapLegendCard() {
    return `<div class="side-card">
      <div class="side-title">${ico('info', 'ico--xs')} Легенда</div>
      <div class="legend-grid">
        <span class="legend-item"><i class="lg-player"></i>Ты</span>
        <span class="legend-item"><i class="lg-waypoint"></i>Метка</span>
        <span class="legend-item"><i class="lg-quest"></i>Цель задания</span>
        <span class="legend-item"><i class="lg-stash"></i>Схрон</span>
        <span class="legend-item"><i class="lg-event"></i>Событие</span>
        <span class="legend-item"><i class="lg-fog"></i>Туман</span>
        <span class="legend-item" style="color:${POI_TYPES.base.color}">${ico('base', 'ico--xs')}База</span>
        <span class="legend-item" style="color:${POI_TYPES.camp.color}">${ico('camp', 'ico--xs')}Костёр</span>
        <span class="legend-item" style="color:${POI_TYPES.anomaly.color}">${ico('anomaly', 'ico--xs')}Аномалия</span>
        <span class="legend-item" style="color:${POI_TYPES.final.color}">${ico('helios', 'ico--xs')}Гелиос</span>
      </div>
    </div>`;
  }

  _mapRegionsCard(regions, sel) {
    const rows = regions.map((r) => {
      const cx = r.center && r.center.x != null ? r.center.x : (r.x || 0);
      const cy = r.center && r.center.y != null ? r.center.y : (r.y || 0);
      const on = sel && sel.region === r.id;
      return `<div class="region-row ${on ? 'is-selected' : ''}" title="${esc(r.desc || r.name || '')}"><span class="region-dot" style="background:${esc(r.color || '#95a092')};color:${esc(r.color || '#95a092')}"></span><span class="region-row__name">${esc(r.name || r.id)}</span>${sidePips(r.danger)}</div>`;
    }).join('');
    return `<div class="side-card">
      <div class="side-title">${ico('anomaly', 'ico--xs')} Регионы · опасность</div>
      <div class="region-list">${rows || '<div class="poi-card__empty">Регионы не найдены.</div>'}</div>
    </div>`;
  }

  _mapFoot(data, found, total) {
    let fogPct = null;
    try {
      if (data.fogCells != null) {
        const cols = Number(data.fogCols) || 64, rows = Number(data.fogRows) || 64;
        const cells = asSet(data.fogCells);
        if (cols * rows > 0) fogPct = Math.round(clamp(cells.size / (cols * rows), 0, 1) * 100);
      }
    } catch (e) { fogPct = null; }
    const bits = [`Открыто: ${found} / ${total}`];
    if (fogPct != null) bits.push(`Туман: ${fogPct}%`);
    return `<div class="map-foot"><span>${bits.join(' · ')}</span><span>${ico('pin', 'ico--xs')} Метка ставится кликом</span></div>`;
  }

  _sizeMap() {
    if (!this.el.panelRoot) return 0;
    const wrap = $('#map-wrap', this.el.panelRoot);
    const view = $('.map-view', this.el.panelRoot);
    if (!wrap || !view) return 0;
    const narrow = isNarrow();
    const availW = view.clientWidth || 0;
    const availH = view.clientHeight || 0;
    let size;
    if (narrow) size = Math.min(availW || 360, 430);
    else size = Math.min(availW || 520, availH || availW || 520, 640);
    size = Math.max(240, Math.floor(size || 360));
    wrap.style.width = `${size}px`;
    wrap.style.height = `${size}px`;
    this._mapSize = size;
    const c = $('#pda-map-canvas', wrap);
    if (c) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const px = Math.round(size * dpr);
      if (c.width !== px || c.height !== px) { c.width = px; c.height = px; }
      c.style.width = `${size}px`;
      c.style.height = `${size}px`;
    }
    return size;
  }

  _drawPdaMap() {
    const root = this.el.panelRoot;
    const data = this._mapData;
    const size = this._mapSize || this._sizeMap();
    const c = root ? $('#pda-map-canvas', root) : null;
    if (!c || !data || !size) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const TAU = Math.PI * 2;
    const dpr = c.width / size || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const W = 320;
    const s = size / W;
    const P = (v) => (Number(v) || 0) * s;
    const regions = Array.isArray(data.regions) ? data.regions : [];
    const pois = Array.isArray(data.pois) ? data.pois : [];
    const markers = Array.isArray(data.markers) ? data.markers : [];
    const player = data.player || { x: 0, y: 0 };

    // фон
    const bg = ctx.createRadialGradient(size * 0.56, size * 0.42, size * 0.04, size * 0.5, size * 0.5, size * 0.78);
    bg.addColorStop(0, '#0d1a15');
    bg.addColorStop(0.55, '#08120f');
    bg.addColorStop(1, '#040806');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // сетка
    ctx.lineWidth = 1;
    for (let v = 20; v < W; v += 20) {
      ctx.strokeStyle = v % 40 === 0 ? 'rgba(231,225,207,.055)' : 'rgba(231,225,207,.028)';
      ctx.beginPath(); ctx.moveTo(P(v), 0); ctx.lineTo(P(v), size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, P(v)); ctx.lineTo(size, P(v)); ctx.stroke();
    }

    // регионы
    for (const r of regions) {
      const cx = r.center && r.center.x != null ? r.center.x : (r.x || 0);
      const cy = r.center && r.center.y != null ? r.center.y : (r.y || 0);
      const rr = Math.max(18, Number(r.radius) || 36) * s;
      const col = r.color || '#7b8a6a';
      const g = ctx.createRadialGradient(P(cx), P(cy), rr * 0.05, P(cx), P(cy), rr * 1.08);
      g.addColorStop(0, hexA(col, 0.3));
      g.addColorStop(0.55, hexA(col, 0.16));
      g.addColorStop(1, hexA(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(P(cx), P(cy), rr * 1.08, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexA(col, 0.3);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(P(cx), P(cy), rr, 0, TAU); ctx.stroke();
      ctx.strokeStyle = hexA(col, 0.14);
      ctx.setLineDash([3, 6]);
      ctx.beginPath(); ctx.arc(P(cx), P(cy), rr * 0.72, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(P(cx), P(cy), rr * 0.42, 0, TAU); ctx.stroke();
    }

    // мелкая «топографическая» текстура (детерминированная)
    let seed = 1337;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    ctx.fillStyle = 'rgba(231,225,207,.055)';
    for (let i = 0; i < 160; i++) {
      const x = rnd() * size, y = rnd() * size, rr = 0.6 + rnd() * 1.4;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
    }

    // туман
    try {
      if (data.fogCells != null) {
        const cols = Math.max(1, Number(data.fogCols) || 64);
        const rows = Math.max(1, Number(data.fogRows) || 64);
        const cells = asSet(data.fogCells);
        const cw = size / cols, ch = size / rows;
        ctx.fillStyle = 'rgba(4, 8, 6, 0.86)';
        for (let row = 0; row < rows; row++) {
          const y0 = Math.floor(row * ch);
          const y1 = Math.ceil((row + 1) * ch) + 1;
          for (let col = 0; col < cols; col++) {
            if (cells.has(row * cols + col)) continue;
            ctx.fillRect(Math.floor(col * cw), y0, Math.ceil(cw) + 1, y1 - y0);
          }
        }
        // лёгкая «дымка» поверх тумана
        const fog = ctx.createLinearGradient(0, 0, size, size);
        fog.addColorStop(0, 'rgba(149,160,146,.05)');
        fog.addColorStop(1, 'rgba(6,10,8,.12)');
        ctx.fillStyle = fog;
        ctx.fillRect(0, 0, size, size);
      }
    } catch (e) { /* ignore */ }

    // подписи регионов
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelSize = Math.max(8, Math.round(size * 0.0165));
    ctx.font = `600 ${labelSize}px "IBM Plex Mono", Consolas, monospace`;
    try { ctx.letterSpacing = '1.2px'; } catch (e) { /* ignore */ }
    for (const r of regions) {
      const cx = r.center && r.center.x != null ? r.center.x : (r.x || 0);
      const cy = r.center && r.center.y != null ? r.center.y : (r.y || 0);
      const col = r.color || '#95a092';
      ctx.shadowColor = 'rgba(0,0,0,.9)';
      ctx.shadowBlur = 5;
      ctx.fillStyle = hexA(col, 0.9);
      ctx.fillText(String(r.name || r.id || '').toUpperCase(), P(cx), P(cy));
      ctx.shadowBlur = 0;
    }
    try { ctx.letterSpacing = '0px'; } catch (e) { /* ignore */ }

    // линия к метке
    const wp = data.waypoint && Number.isFinite(Number(data.waypoint.x)) ? data.waypoint : null;
    if (wp) {
      ctx.strokeStyle = 'rgba(127,231,255,.24)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.moveTo(P(player.x), P(player.y)); ctx.lineTo(P(wp.x), P(wp.y)); ctx.stroke();
      ctx.setLineDash([]);
    }

    // маркеры заданий/событий
    const label = (text, x, y, color) => {
      const fs = Math.max(9, Math.round(size * 0.0175));
      ctx.font = `600 ${fs}px Manrope, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(text).width;
      const bw = tw + 12, bh = fs + 8;
      let lx = clamp(x, bw / 2 + 4, size - bw / 2 - 4);
      let ly = y - fs - 10;
      if (ly < bh / 2 + 4) ly = y + fs + 12;
      ctx.fillStyle = 'rgba(4, 7, 6, 0.88)';
      ctx.strokeStyle = hexA(color, 0.5);
      ctx.lineWidth = 1;
      const rx = lx - bw / 2, ry = ly - bh / 2, rr = 4;
      ctx.beginPath();
      ctx.moveTo(rx + rr, ry); ctx.lineTo(rx + bw - rr, ry); ctx.quadraticCurveTo(rx + bw, ry, rx + bw, ry + rr);
      ctx.lineTo(rx + bw, ry + bh - rr); ctx.quadraticCurveTo(rx + bw, ry + bh, rx + bw - rr, ry + bh);
      ctx.lineTo(rx + rr, ry + bh); ctx.quadraticCurveTo(rx, ry + bh, rx, ry + bh - rr);
      ctx.lineTo(rx, ry + rr); ctx.quadraticCurveTo(rx, ry, rx + rr, ry);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(text, lx, ly + 0.5);
    };
    const diamond = (x, y, s1, color, ring = false) => {
      ctx.beginPath();
      ctx.moveTo(x, y - s1); ctx.lineTo(x + s1, y); ctx.lineTo(x, y + s1); ctx.lineTo(x - s1, y); ctx.closePath();
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(4,7,6,.92)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fill();
      if (ring) { ctx.strokeStyle = hexA(color, 0.55); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, s1 + 6, 0, TAU); ctx.stroke(); }
    };
    for (const m of markers) {
      if (!Number.isFinite(Number(m.x)) || !Number.isFinite(Number(m.y))) continue;
      const x = P(m.x), y = P(m.y);
      const tracked = m.kind === 'tracked' || m.tracked;
      if (m.kind === 'quest' || m.kind === 'tracked') {
        diamond(x, y, tracked ? 6.5 : 5, tracked ? '#ffd18c' : '#f2ad55', tracked);
        if (tracked && m.label) label(String(m.label), x, y, '#ffd18c');
      } else if (m.kind === 'stash') {
        ctx.fillStyle = '#7fe7ff'; ctx.strokeStyle = 'rgba(4,7,6,.92)'; ctx.lineWidth = 2.2;
        ctx.fillRect(x - 4.5, y - 4.5, 9, 9); ctx.strokeRect(x - 4.5, y - 4.5, 9, 9);
      } else if (m.kind === 'event') {
        ctx.fillStyle = '#e8563f'; ctx.strokeStyle = 'rgba(4,7,6,.92)'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 6.4, y + 5); ctx.lineTo(x - 6.4, y + 5); ctx.closePath(); ctx.stroke(); ctx.fill();
      } else {
        ctx.fillStyle = '#e7e1cf'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU); ctx.fill();
      }
    }

    // метка
    if (wp) {
      const x = P(wp.x), y = P(wp.y);
      ctx.fillStyle = 'rgba(127,231,255,.16)';
      ctx.beginPath(); ctx.arc(x, y, 13, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(127,231,255,.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x, y, 12, 0, TAU); ctx.stroke();
      diamond(x, y, 6.4, '#7fe7ff');
      const wpLabel = wp.label || (wp.poiId && (pois.find((p) => p.id === wp.poiId) || {}).name) || 'Метка';
      label(String(wpLabel), x, y, '#d6fbff');
    }

    // рамка-виньетка и координатная линейка
    const vg = ctx.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.74);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(2, 4, 3, 0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, size, size);
    ctx.font = '500 7px "IBM Plex Mono", Consolas, monospace';
    ctx.fillStyle = 'rgba(231,225,207,.28)';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    for (const v of [40, 120, 200, 280]) {
      ctx.fillText(String(v), P(v) + 2, 4);
      ctx.fillText(String(v), 4, P(v) + 2);
    }
    // ровная тонкая рамка
    ctx.strokeStyle = 'rgba(231,225,207,.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  }

  _onMapCanvasClick(e) {
    const root = this.el.panelRoot;
    const wrap = root ? $('#map-wrap', root) : null;
    const data = this._mapData;
    if (!wrap || !data) return;
    const r = wrap.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const x = clamp(px / r.width, 0, 1) * 320;
    const y = clamp(py / r.height, 0, 1) * 320;
    const disc = asSet(data.discovered);
    const hasDisc = data.discovered != null;
    let best = null, bd = Infinity;
    for (const poi of data.pois || []) {
      if (poi.discovered != null ? !poi.discovered : (hasDisc ? !disc.has(poi.id) : false)) continue;
      const sx = (poi.x / 320) * r.width, sy = (poi.y / 320) * r.height;
      const dd = Math.hypot(sx - px, sy - py);
      const limit = Math.max(14, r.width * 0.022);
      if (dd < limit && dd < bd) { bd = dd; best = poi; }
    }
    this._sfx('ui_click');
    if (best) {
      this._mapSel = best.id;
      this._mapSelTouched = true;
      this._call('setWaypoint', best.id);
    } else {
      this._mapSelTouched = true;
      this._mapSel = null;
      this._call('setWaypoint', { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, label: 'Метка' });
    }
  }

  /* ═══════════════════════════ ЖУРНАЛ ═══════════════════════════ */

  _renderJournalPanel() {
    let info = null;
    try { info = typeof this.game.getJournalInfo === 'function' ? this.game.getJournalInfo() : null; } catch (e) { info = null; }
    if (!info) info = { active: [], completed: [], available: [] };
    const active = Array.isArray(info.active) ? info.active : [];
    const completed = Array.isArray(info.completed) ? info.completed : [];
    const available = Array.isArray(info.available) ? info.available : [];
    const all = [
      ...active.map((q) => ({ q, state: 'active' })),
      ...available.map((q) => ({ q, state: 'available' })),
      ...completed.map((q) => ({ q, state: 'done' })),
    ];
    let entry = all.find((x) => x.q && x.q.id === this._journalSel) || null;
    if (!entry) { entry = all[0] || null; this._journalSel = entry ? entry.q.id : null; }

    const card = (q, state) => {
      const isActive = state === 'active';
      const done = state === 'done';
      const type = q.type === 'main' ? 'main' : 'side';
      const cur = q.currentStep || (q.steps && q.steps[q.step != null ? q.step : 0]) || null;
      const stepText = done ? 'Задание выполнено' : (cur && cur.text ? cur.text : (q.summary || ''));
      const tracked = !!q.tracked || (isActive && info.trackedQuest === q.id);
      const cls = ['quest-card', `quest-card--${type}`, done ? 'quest-card--done' : '', state === 'available' ? 'quest-card--avail' : '', entry && entry.q.id === q.id ? 'is-active' : ''].filter(Boolean).join(' ');
      return `<button class="${cls}" type="button" data-quest-select="${esc(q.id)}">
        <span class="quest-card__top">
          <span class="badge ${type === 'main' ? 'badge--amber' : 'badge--cyan'}">${type === 'main' ? 'Основное' : 'Побочное'}</span>
          ${done ? '<span class="badge badge--lime">Выполнено</span>' : ''}
          ${state === 'available' ? '<span class="badge badge--lime">Доступно</span>' : ''}
          ${tracked ? `<span class="quest-card__pin">${ico('pin')}В работе</span>` : ''}
        </span>
        <span class="quest-card__title">${esc(q.title || 'Задание')}</span>
        <span class="quest-card__meta">${q.giverName ? `${ico('user', 'ico--xs')} ${esc(q.giverName)}` : ''}${q.giverName && q.regionName ? '<i></i>' : ''}${q.regionName ? esc(q.regionName) : ''}</span>
        <span class="quest-card__step"><span class="q-marker"></span><span>${esc(stepText)}</span></span>
      </button>`;
    };

    let listHtml = '';
    if (active.length) listHtml += `<div class="journal-group"><div class="group-title">Активные <b>${active.length}</b></div>${active.map((q) => card(q, 'active')).join('')}</div>`;
    if (available.length) listHtml += `<div class="journal-group"><div class="group-title">Доступные <b>${available.length}</b></div>${available.map((q) => card(q, 'available')).join('')}</div>`;
    if (completed.length) listHtml += `<div class="journal-group"><div class="group-title">Выполненные <b>${completed.length}</b></div>${completed.map((q) => card(q, 'done')).join('')}</div>`;
    if (!listHtml) listHtml = this._emptyState('journal', 'Журнал пуст', 'Активные и выполненные задания появятся здесь. Поговори с NPC на «Рубеже» — у них всегда есть работа.');

    const detailHtml = entry ? this._journalDetail(entry.q, entry.state) : this._emptyState('quest', 'Выбери задание', 'Слева — список заданий. Нажми на карточку, чтобы увидеть шаги и награду.');

    const body = `<div class="pda-journal">
      <div class="journal-list" data-scroll="journal-list">${listHtml}</div>
      <div class="journal-detail" data-scroll="journal-detail">${detailHtml}</div>
    </div>`;
    return this._window({ pda: true, head: this._pdaHead('journal'), body });
  }

  _journalDetail(q, state) {
    const done = state === 'done';
    const avail = state === 'available';
    const type = q.type === 'main' ? 'main' : 'side';
    const steps = Array.isArray(q.steps) ? q.steps : [];
    const curIdx = q.step != null ? Number(q.step) : (q.stepIndex != null ? Number(q.stepIndex) : -1);
    const cur = q.currentStep || null;
    const stepsHtml = steps.length ? `<div class="qd-section"><div class="qd-section__title">${ico('journal', 'ico--xs')} Этапы</div><div class="qd-steps">${steps.map((s, i) => {
      let cls = 'qd-step';
      let isDone = !!s.done || done || (curIdx >= 0 && i < curIdx);
      let isCur = !done && !avail && (s.current || (curIdx === i && !isDone));
      if (isDone) cls += ' is-done';
      if (isCur) cls += ' is-current';
      let extra = '';
      if (isCur && cur) {
        const cnt = Number(cur.count) || 0;
        const prog = Number(cur.progress) || 0;
        if (cnt > 1) extra = `<span class="qd-step__extra">${ico('check', 'ico--xs')} ${Math.min(prog, cnt)} / ${cnt}</span>`;
      }
      return `<div class="${cls}"><span class="qd-step__marker">${isDone ? ico('check') : ''}</span><span class="qd-step__text">${esc(s.text || (isCur && cur ? cur.text : '') || '…')}${extra}</span></div>`;
    }).join('')}</div></div>` : '';

    const actions = [];
    if (state === 'active') {
      if (q.tracked) actions.push(`<span class="badge badge--amber">${ico('pin', 'ico--xs')} Отслеживается</span>`);
      else actions.push(`<button class="btn btn--sm btn--primary" type="button" data-quest-action="track" data-quest-id="${esc(q.id)}">${ico('pin', 'ico--sm')}Отслеживать</button>`);
      if (type === 'side') {
        actions.push('<span class="spacer"></span>');
        actions.push(`<button class="btn btn--sm btn--danger" type="button" data-quest-action="abandon" data-quest-id="${esc(q.id)}">${ico('close', 'ico--sm')}Отказаться</button>`);
      }
    } else if (avail) {
      actions.push(`<span class="badge badge--lime">${ico('user', 'ico--xs')} Заказ у ${esc(q.giverName || 'NPC')}</span>`);
      actions.push('<span class="spacer"></span>');
      actions.push(`<button class="btn btn--sm btn--ghost" type="button" data-pda-tab="map">${ico('map', 'ico--sm')}Показать на карте</button>`);
    } else {
      actions.push(`<span class="qd-done-stamp">${ico('check', 'ico--xs')} Задание выполнено</span>`);
    }
    const actionsHtml = actions.length ? `<div class="qd-actions">${actions.join('')}</div>` : '';

    const meta = [];
    if (q.giverName) meta.push(`<span>${ico('user', 'ico--xs')} ${esc(q.giverName)}</span>`);
    if (q.regionName) meta.push(`<span>${ico('map', 'ico--xs')} ${esc(q.regionName)}</span>`);
    if (steps.length) meta.push(`<span>${ico('check', 'ico--xs')} ${steps.filter((s) => s.done).length} / ${steps.length} этапов</span>`);

    return `<div class="qd-kicker">
        <span class="badge ${type === 'main' ? 'badge--amber' : 'badge--cyan'}">${type === 'main' ? 'Основное задание' : 'Побочный заказ'}</span>
        ${done ? '<span class="badge badge--lime">Выполнено</span>' : ''}
        ${avail ? '<span class="badge badge--lime">Доступно</span>' : ''}
        ${q.tracked && state === 'active' ? `<span class="badge badge--amber">${ico('pin', 'ico--xs')} В работе</span>` : ''}
      </div>
      <div class="qd-title">${esc(q.title || 'Задание')}</div>
      ${meta.length ? `<div class="qd-meta">${meta.join('')}</div>` : ''}
      ${q.summary ? `<div class="qd-summary">${esc(q.summary)}</div>` : ''}
      ${q.description && q.description !== q.summary ? `<div class="qd-desc">${esc(q.description)}</div>` : ''}
      ${stepsHtml}
      ${this._rewardsHtml(q.rewards)}
      ${actionsHtml}`;
  }

  _rewardsHtml(rewards) {
    if (!rewards || typeof rewards !== 'object') return '';
    const chips = [];
    if (rewards.money) chips.push(`<span class="reward">${ico('coin')}${fmtMoney(rewards.money)} ₽</span>`);
    if (rewards.xp) chips.push(`<span class="reward reward--xp">${ico('xp')}${rewards.xp} XP</span>`);
    for (const it of Array.isArray(rewards.items) ? rewards.items : []) {
      if (!it || !it.id) continue;
      const def = DATA_ITEMS ? DATA_ITEMS[it.id] : null;
      chips.push(`<span class="reward reward--item">${def ? itemIconHtml(def) : ico('resource')}${esc(def ? def.name : it.id)}${it.qty > 1 ? ` <small>×${it.qty}</small>` : ''}</span>`);
    }
    if (rewards.rep && typeof rewards.rep === 'object') {
      for (const [f, v] of Object.entries(rewards.rep)) {
        if (!v) continue;
        chips.push(`<span class="reward">${ico('reputation')}${esc(FACTION_NAMES[f] || f)} ${v > 0 ? '+' : ''}${v}</span>`);
      }
    }
    if (Array.isArray(rewards.codex) && rewards.codex.length) {
      chips.push(`<span class="reward">${ico('codex')}Кодекс <small>+${rewards.codex.length}</small></span>`);
    }
    if (!chips.length) return '';
    return `<div class="qd-section"><div class="qd-section__title">${ico('trophy', 'ico--xs')} Награда</div><div class="qd-rewards">${chips.join('')}</div></div>`;
  }

  _questAction(action, id) {
    if (!id) return;
    if (action === 'track') {
      this._sfx('ui_click');
      this._call('trackQuest', id);
      this._journalSel = id;
      this._renderPanel(false);
      return;
    }
    if (action === 'abandon') {
      this._sfx('ui_click');
      this._confirm({
        icon: 'warning',
        title: 'Отказаться от заказа?',
        text: `Заказ <b>«${esc(this._questTitleById(id))}»</b> будет брошен. Взять его снова можно будет у заказчика, а вот выданные предметы придётся вернуть.`,
        ok: 'Отказаться',
        cancel: 'Остаться',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        const res = this._call('abandonQuest', id);
        if (res && res.ok === false) { this.toast('Не удалось отказаться от задания', 'warn'); return; }
        if (this._journalSel === id) this._journalSel = null;
        this._renderPanel(false);
      });
    }
  }

  _questTitleById(id) {
    try {
      const info = typeof this.game.getJournalInfo === 'function' ? this.game.getJournalInfo() : null;
      const found = info && [...(info.active || []), ...(info.completed || [])].find((q) => q.id === id);
      return found ? found.title : id;
    } catch (e) { return id; }
  }

  /* ═══════════════════════════ ИНВЕНТАРЬ ═══════════════════════════ */

  _renderInventoryPanel() {
    let view = null, eq = null;
    try { view = typeof this.game.getInventoryView === 'function' ? this.game.getInventoryView() : null; } catch (e) { view = null; }
    try { eq = typeof this.game.getEquipmentView === 'function' ? this.game.getEquipmentView() : null; } catch (e) { eq = null; }
    if (!view) view = { items: [], weight: 0, capacity: 0, money: 0 };
    const st = (() => { try { return this.game.state || {}; } catch (e) { return {}; } })();
    const meleeId = st && st.equipment ? st.equipment.melee : null;
    const items = (Array.isArray(view.items) ? view.items : []).map((it) => {
      const def = itemDef(it.def, it.id);
      if (!def) return null;
      const qty = Math.max(1, Number(it.qty) || 1);
      return { ...it, def, qty, totalWeight: it.totalWeight != null ? it.totalWeight : (it.weight != null ? it.weight : (def.weight || 0) * qty) };
    }).filter(Boolean);

    const equipped = new Set();
    if (eq) {
      for (const w of eq.weapons || []) if (w && w.itemId) equipped.add(w.itemId);
      if (eq.armor && eq.armor.itemId) equipped.add(eq.armor.itemId);
      if (eq.detector && eq.detector.itemId) equipped.add(eq.detector.itemId);
      for (const a of eq.artifacts || []) if (a && a.itemId) equipped.add(a.itemId);
    }
    if (meleeId) equipped.add(meleeId);

    const filter = INV_FILTERS.find((f) => f.id === this._invFilter) || INV_FILTERS[0];
    const order = { weapon: 0, armor: 1, detector: 2, artifact: 3, ammo: 4, consumable: 5, resource: 6, trophy: 7, quest: 8 };
    const filtered = items
      .filter((it) => filter.id === 'all' || (filter.types || []).includes(it.def.type))
      .sort((a, b) => (order[a.def.type] != null ? order[a.def.type] : 9) - (order[b.def.type] != null ? order[b.def.type] : 9) || String(a.def.name || '').localeCompare(String(b.def.name || ''), 'ru'));

    let sel = filtered.find((it) => it.id === this._invSel) || null;
    if (!sel) { sel = filtered[0] || null; }
    this._invSel = sel ? sel.id : null;

    const filtersHtml = INV_FILTERS.map((f) => {
      const n = f.id === 'all' ? items.length : items.filter((it) => (f.types || []).includes(it.def.type)).length;
      return `<button class="filter-chip ${f.id === filter.id ? 'is-active' : ''}" type="button" data-inv-filter="${f.id}">${esc(f.label)}<small>${n}</small></button>`;
    }).join('');

    const gridHtml = filtered.length ? filtered.map((it) => {
      const def = it.def;
      const rar = rarityMeta(def);
      const rc = rar ? rar.color : (def.type === 'artifact' ? (def.glow || '#f2ad55') : 'transparent');
      const isEq = equipped.has(it.id) || it.equipped;
      const art = def.type === 'artifact';
      return `<button class="inv-item ${sel && sel.id === it.id ? 'is-active' : ''} ${def.type === 'quest' ? 'inv-item--quest' : ''}" type="button" data-inv-item="${esc(it.id)}" style="--ic:${esc(this._itemColor(def))};--rarity:${esc(rc)}" title="${esc(def.name || it.id)}">
        ${isEq ? `<span class="inv-item__equipped" title="Экипировано">${ico('check')}</span>` : ''}
        <span class="inv-item__icon">${art ? artifactSvg(def) : itemIconHtml(def)}</span>
        <span class="inv-item__name">${esc(def.name || it.id)}</span>
        ${it.qty > 1 ? `<span class="inv-item__qty">×${it.qty}</span>` : ''}
        <span class="inv-item__weight">${fmtNum(it.totalWeight || 0)} кг</span>
      </button>`;
    }).join('') : this._emptyState('backpack', items.length ? 'В этой категории пусто' : 'Рюкзак пуст', items.length ? 'Выбери другой фильтр — или загляни к торговцу.' : 'Подбирай лут, покупай припасы и собирай артефакты. Всё, что найдёшь, появится здесь.');

    const equipHtml = this._equipHtml(eq, view, st);
    const detailHtml = sel ? this._invDetail(sel, eq, equipped, meleeId) : '<div class="id-empty">' + ico('backpack') + '<p>Выбери предмет в рюкзаке, чтобы увидеть характеристики и действия.</p></div>';

    const body = `<div class="pda-inventory">
      <div class="inv-equip" data-scroll="inv-equip">${equipHtml}</div>
      <div class="inv-main">
        <div class="inv-toolbar">${filtersHtml}<span class="inv-count">${filtered.length} из ${items.length}</span></div>
        <div class="inv-grid" data-scroll="inv-grid">${gridHtml}</div>
      </div>
      <aside class="inv-detail" data-scroll="inv-detail">${detailHtml}</aside>
    </div>`;
    return this._window({ pda: true, head: this._pdaHead('inventory'), body });
  }

  _itemColor(def) {
    if (!def) return '#e7e1cf';
    if (def.type === 'artifact') return def.glow || '#f2ad55';
    if (def.type === 'ammo') return '#7fe7ff';
    if (def.type === 'resource') return '#b9e05a';
    if (def.type === 'quest') return '#f2ad55';
    if (def.type === 'trophy') return '#e7e1cf';
    if (def.type === 'detector') return '#7fe7ff';
    return '#ffd18c';
  }

  _equipHtml(eq, view, st) {
    const weapons = eq && Array.isArray(eq.weapons) ? eq.weapons : [null, null];
    const active = eq ? clamp(Number(eq.activeWeapon) || 0, 0, 1) : 0;
    const canUnequipItem = typeof this.game.unequipItem === 'function';
    const roman = ['I', 'II', 'III'];
    const wSlots = [0, 1].map((i) => {
      const w = weapons[i] || null;
      const def = w && w.def ? w.def : null;
      const isActive = active === i;
      if (!w || !def) {
        return `<div class="equip-slot is-empty" title="Слот оружия ${roman[i]} пуст">
          <span class="equip-slot__icon">${ico('rifle')}</span>
          <span class="equip-slot__main"><span class="equip-slot__label">Оружие ${roman[i]}</span><span class="equip-slot__name">Пусто</span></span>
        </div>`;
      }
      const mag = w.ammoInMag != null ? w.ammoInMag : (w.mag != null ? w.mag : 0);
      const ammoText = def.melee ? 'Ближний бой' : `${mag} / ${w.magSize || def.magSize || 0} · запас ${w.reserve || 0}`;
      return `<div class="equip-slot ${isActive ? 'is-active' : ''}">
        <button class="equip-slot__hit" type="button" data-equip-activate="${i}" title="${isActive ? 'Активное оружие' : 'Взять в руки'}">
          <span class="equip-slot__icon">${ico(def.icon || 'rifle')}</span>
          <span class="equip-slot__main">
            <span class="equip-slot__label">Оружие ${roman[i]}${isActive ? ' · в руках' : ''}</span>
            <span class="equip-slot__name">${esc(def.name || w.itemId)}</span>
            <span class="equip-slot__sub">${esc(ammoText)}</span>
          </span>
        </button>
        <button class="equip-slot__x" type="button" data-equip-remove="weapon:${i}" aria-label="Снять оружие в рюкзак" title="Снять в рюкзак">${ico('close')}</button>
      </div>`;
    }).join('');

    const armorDef = eq && eq.armor && eq.armor.def ? eq.armor.def : null;
    const armorSlot = armorDef
      ? `<div class="equip-slot">
          <span class="equip-slot__icon">${ico(armorDef.icon || 'armor')}</span>
          <span class="equip-slot__main"><span class="equip-slot__label">Броня</span><span class="equip-slot__name">${esc(armorDef.name)}</span><span class="equip-slot__sub">Защита ${Math.round((armorDef.armor || 0) * 100)}% · рад ${Math.round((armorDef.radResist || 0) * 100)}%</span></span>
          ${canUnequipItem ? `<button class="equip-slot__x" type="button" data-equip-remove="armor" aria-label="Снять броню" title="Снять в рюкзак">${ico('close')}</button>` : ''}
        </div>`
      : `<div class="equip-slot is-empty"><span class="equip-slot__icon">${ico('armor')}</span><span class="equip-slot__main"><span class="equip-slot__label">Броня</span><span class="equip-slot__name">Нет брони</span></span></div>`;

    const detDef = eq && eq.detector && eq.detector.def ? eq.detector.def : null;
    const detSlot = detDef
      ? `<div class="equip-slot">
          <span class="equip-slot__icon">${ico('detector')}</span>
          <span class="equip-slot__main"><span class="equip-slot__label">Детектор</span><span class="equip-slot__name">${esc(detDef.name)}</span><span class="equip-slot__sub">Радиус ${fmtNum(detDef.range)} · точность ${Math.round((detDef.precision || 0) * 100)}%</span></span>
          ${canUnequipItem ? `<button class="equip-slot__x" type="button" data-equip-remove="detector" aria-label="Снять детектор" title="Снять в рюкзак">${ico('close')}</button>` : ''}
        </div>`
      : `<div class="equip-slot is-empty"><span class="equip-slot__icon">${ico('detector')}</span><span class="equip-slot__main"><span class="equip-slot__label">Детектор</span><span class="equip-slot__name">Нет детектора</span></span></div>`;

    const arts = eq && Array.isArray(eq.artifacts) ? eq.artifacts : [null, null, null];
    const artSlots = [0, 1, 2].map((i) => {
      const a = arts[i] || null;
      const def = a && a.def ? a.def : null;
      if (!a || !def) {
        return `<div class="equip-slot equip-slot--art is-empty"><span class="equip-slot__icon">${ico('artifact')}</span><span class="equip-slot__main"><span class="equip-slot__label">Артефакт ${roman[i]}</span><span class="equip-slot__name">Пусто</span></span></div>`;
      }
      const glow = def.glow || '#f2ad55';
      return `<div class="equip-slot equip-slot--art" style="--glow:${esc(glow)}" title="${esc(def.name)}${def.desc ? ' — ' + esc(def.desc) : ''}">
        <span class="equip-slot__orb">${artifactSvg(def)}</span>
        <span class="equip-slot__main"><span class="equip-slot__label">Артефакт ${roman[i]}</span><span class="equip-slot__name">${esc(def.name || a.itemId)}</span><span class="equip-slot__sub">${def.radiation != null ? `рад +${fmtNum(def.radiation)}/с` : ''}${def.effects ? ' · ' + esc(artifactEffectPairs(def).map((p) => `${p[0]} ${p[1]}`).join(', ')) : ''}</span></span>
        <button class="equip-slot__x" type="button" data-equip-remove="artifact:${i}" aria-label="Снять артефакт" title="Снять в рюкзак">${ico('close')}</button>
      </div>`;
    }).join('');

    // сводка
    const weight = Number(view.weight != null ? view.weight : (eq && eq.weight) || 0);
    const cap = Math.max(1, Number(view.capacity != null ? view.capacity : (eq && eq.capacity) || 1));
    const wPct = clamp((weight / cap) * 100, 0, 100);
    const activeDef = weapons[active] && weapons[active].def ? weapons[active].def : null;
    const radSum = arts.reduce((acc, a) => acc + (a && a.def && a.def.radiation ? Number(a.def.radiation) || 0 : 0), 0);
    const money = view.money != null ? view.money : (eq && eq.money != null ? eq.money : (st && st.player ? st.player.money : 0));
    const summary = `<div class="inv-summary">
      <div class="weight-row"><span>${ico('weight')}Вес</span><span><b>${fmtNum(weight)}</b> / ${fmtNum(cap)} кг</span></div>
      <div class="weight-bar ${wPct > 85 ? 'is-heavy' : ''}"><i style="width:${wPct.toFixed(1)}%"></i></div>
      <div class="weight-row"><span>${ico('coin')}Деньги</span><span><b>${fmtMoney(money)}</b> ₽</span></div>
      <div class="inv-stats">
        <span class="inv-stat">${ico('target')}Урон<b>${activeDef ? Math.round(Number(activeDef.damage) || 0) : '—'}</b></span>
        <span class="inv-stat">${ico('shield')}Броня<b>${armorDef ? Math.round((armorDef.armor || 0) * 100) + '%' : '—'}</b></span>
        <span class="inv-stat">${ico('radiation')}Рад/с<b>${fmtNum(radSum)}</b></span>
        <span class="inv-stat">${ico('weight')}Перенос<b>${fmtNum(cap)}</b></span>
      </div>
    </div>`;

    return `<div class="equip-title">${ico('shield', 'ico--xs')} Экипировка</div>
      ${wSlots}
      ${armorSlot}
      ${detSlot}
      <div class="equip-title">${ico('artifact', 'ico--xs')} Артефакты · 3 слота</div>
      ${artSlots}
      ${summary}`;
  }

  _invDetail(it, eq, equipped, meleeId) {
    const def = it.def;
    const rar = rarityMeta(def);
    const isQuest = def.type === 'quest';
    const isMelee = !!def.melee;
    const canUse = it.canUse != null ? it.canUse : def.type === 'consumable';
    const canDrop = it.canDrop != null ? it.canDrop : (def.droppable !== false && def.type !== 'quest' && def.type !== 'detector');
    const canEquip = it.canEquip != null ? it.canEquip : ['weapon', 'armor', 'detector', 'artifact'].includes(def.type);
    const isEquipped = equipped && equipped.has(it.id);
    const isMeleeActive = isMelee && meleeId === it.id;

    const actions = [];
    if (canUse) actions.push(`<button class="btn btn--sm btn--primary" type="button" data-inv-action="use" data-item-id="${esc(it.id)}">${ico('play', 'ico--sm')}Использовать</button>`);

    if (canEquip && !isMelee && !isEquipped) {
      if (def.type === 'weapon') {
        const ws = eq && Array.isArray(eq.weapons) ? eq.weapons : [null, null];
        const active = eq ? clamp(Number(eq.activeWeapon) || 0, 0, 1) : 0;
        const free = ws.findIndex((w) => !w);
        const pref = free >= 0 ? free : active;
        for (let i = 0; i < 2; i++) {
          actions.push(`<button class="btn btn--sm btn--slot ${i === pref ? 'btn--primary' : 'btn--ghost'}" type="button" data-inv-action="equip-weapon" data-item-id="${esc(it.id)}" data-slot="${i}" title="${ws[i] ? 'Заменить оружие в слоте' : 'Свободный слот'}">${ico('rifle', 'ico--sm')}В слот ${i === 0 ? 'I' : 'II'}${ws[i] ? ' ↻' : ''}</button>`);
        }
      } else if (def.type === 'artifact') {
        const arts = eq && Array.isArray(eq.artifacts) ? eq.artifacts : [null, null, null];
        const free = arts.findIndex((a) => !a);
        const pref = free >= 0 ? free : 0;
        for (let i = 0; i < 3; i++) {
          actions.push(`<button class="btn btn--sm btn--slot ${i === pref ? 'btn--primary' : 'btn--ghost'}" type="button" data-inv-action="equip-artifact" data-item-id="${esc(it.id)}" data-slot="${i}" title="${arts[i] ? 'Заменить артефакт в слоте' : 'Свободный слот'}">${ico('artifact', 'ico--sm')}Слот ${['I', 'II', 'III'][i]}${arts[i] ? ' ↻' : ''}</button>`);
        }
      } else {
        actions.push(`<button class="btn btn--sm btn--primary" type="button" data-inv-action="equip" data-item-id="${esc(it.id)}">${ico('shield', 'ico--sm')}${def.type === 'armor' ? 'Надеть' : def.type === 'detector' ? 'Взять детектор' : 'Экипировать'}</button>`);
      }
    }
    if (canDrop && !isQuest) {
      actions.push(`<button class="btn btn--sm btn--ghost" type="button" data-inv-action="stash" data-item-id="${esc(it.id)}" title="Положить в схрон (доступен на базе)">${ico('stash', 'ico--sm')}В схрон</button>`);
      actions.push(`<button class="btn btn--sm btn--danger" type="button" data-inv-action="drop" data-item-id="${esc(it.id)}">${ico('trash', 'ico--sm')}Выбросить</button>`);
    }
    const notes = [];
    if (isQuest) notes.push('Квестовый предмет: его нельзя продать, выбросить или положить в схрон.');
    if (isMelee) notes.push(isMeleeActive ? 'Нож всегда с тобой — слот не занимает.' : 'Нож всегда с тобой — слот не занимает.');
    if (def.type === 'detector') notes.push('Детектор всегда при тебе: он не занимает слот оружия.');
    if (def.sellable === false && !isQuest && def.type !== 'detector') notes.push('Этот предмет нельзя продать торговцу.');
    const actionsHtml = (actions.length || notes.length)
      ? `<div class="id-actions">${actions.join('')}${notes.map((n) => `<span class="id-note">${esc(n)}</span>`).join('')}</div>`
      : '';

    const effects = [];
    if (def.type === 'artifact') {
      const pairs = artifactEffectPairs(def);
      pairs.forEach(([k, v]) => effects.push(`<span class="effect-chip">${esc(k)} ${esc(v)}</span>`));
      if (def.radiation != null) effects.push(`<span class="effect-chip effect-chip--rad">${ico('radiation', 'ico--xs')} Радиация +${fmtNum(def.radiation)}/с</span>`);
    } else if (def.type === 'consumable') {
      consumableEffectPairs(def).forEach(([k, v]) => effects.push(`<span class="effect-chip">${esc(k)}${v ? ' ' + esc(v) : ''}</span>`));
    }
    const stats = itemStats(def).map(([k, v]) => `<div class="stat-row"><span class="stat-row__label">${esc(k)}</span><span class="stat-row__val">${esc(v)}</span></div>`).join('');
    // itemTypeText уже содержит тир и редкость для артефактов — не дублируем бейдж.
    const typeBits = [itemTypeText(def)];

    return `<div class="id-head">
        <span class="id-icon" style="--ic:${esc(this._itemColor(def))};--glow:${esc(def.glow || 'transparent')}">${def.type === 'artifact' ? artifactSvg(def) : itemIconHtml(def)}</span>
        <div class="id-titlewrap">
          <div class="id-name">${esc(def.name || it.id)}</div>
          <div class="id-type">${typeBits.map((t, i) => i === 0 ? `<span>${esc(t)}</span>` : `<span class="badge ${rar && rar.label === 'Легендарный' ? 'badge--amber' : rar && rar.label === 'Редкий' ? 'badge--cyan' : 'badge--muted'}">${esc(t)}</span>`).join('')}${it.qty > 1 ? `<span class="badge badge--bone">×${it.qty}</span>` : ''}</div>
        </div>
      </div>
      ${def.desc ? `<div class="id-desc">${esc(def.desc)}</div>` : ''}
      ${effects.length ? `<div class="id-section"><div class="id-section__title">${ico('skills', 'ico--xs')} Эффекты</div><div class="effect-chips">${effects.join('')}</div></div>` : ''}
      <div class="id-section"><div class="id-section__title">${ico('info', 'ico--xs')} Характеристики</div><div class="stat-list">${stats}</div></div>
      ${actionsHtml}`;
  }

  _invAction(action, itemId, slot, btn) {
    if (!itemId) return;
    const def = itemDef(null, itemId);
    const closeAfter = () => { /* nothing */ };
    if (action === 'use') {
      this._sfx('ui_click');
      this._call('useItem', itemId);
      this._renderPanel(false);
      return;
    }
    if (action === 'equip') {
      this._sfx('ui_click');
      const res = this._call('equipItem', itemId);
      this._invSel = null;
      this._renderPanel(false);
      return;
    }
    if (action === 'equip-weapon' || action === 'equip-artifact') {
      this._sfx('ui_click');
      const idx = Number(slot);
      const ok = action === 'equip-weapon' ? this._call('equipWeapon', itemId, idx) : this._call('equipArtifact', itemId, idx);
      this._invSel = null;
      this._renderPanel(false);
      return;
    }
    if (action === 'stash') {
      this._sfx('ui_click');
      this._call('stashItem', itemId);
      this._renderPanel(false);
      return;
    }
    if (action === 'drop') {
      this._sfx('ui_click');
      const name = def ? def.name : itemId;
      const qty = (() => { try { const v = this.game.getInventoryView?.(); const f = v && v.items ? v.items.find((x) => x.id === itemId) : null; return f ? f.qty : 1; } catch (e) { return 1; } })();
      this._confirm({
        icon: 'trash',
        title: 'Выбросить предмет?',
        text: `<b>${esc(name)}</b>${qty > 1 ? ` (×${qty})` : ''} останется на земле рядом с тобой. Подобрать можно будет через контейнер.`,
        ok: 'Выбросить',
        cancel: 'Оставить',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        const res = this._call('dropItem', itemId);
        if (res && res.ok === false) return;
        this._invSel = null;
        this._renderPanel(false);
      });
    }
  }

  _equipRemove(spec) {
    if (!spec) return;
    const [kind, idxRaw] = String(spec).split(':');
    const idx = Number(idxRaw);
    this._sfx('ui_click');
    if (kind === 'weapon') {
      const res = this._call('unequipWeapon', Number.isFinite(idx) ? idx : 0);
      if (res && res.ok === false && typeof this.game.unequipItem === 'function') this._call('unequipItem', 'weapon', idx);
    } else if (kind === 'artifact') {
      const res = this._call('unequipArtifact', Number.isFinite(idx) ? idx : 0);
      if (res && res.ok === false && typeof this.game.unequipItem === 'function') this._call('unequipItem', 'artifact', idx);
    } else if (kind === 'armor' || kind === 'detector') {
      if (typeof this.game.unequipItem === 'function') this._call('unequipItem', kind);
      else this.toast('Снять это снаряжение пока нельзя — просто надень другое.', 'info');
    }
    if (this.modalOpen) this._renderPanel(false);
  }

  /* ═══════════════════════════ НАВЫКИ ═══════════════════════════ */

  _renderSkillsPanel() {
    let info = null;
    try { info = typeof this.game.getSkillsInfo === 'function' ? this.game.getSkillsInfo() : null; } catch (e) { info = null; }
    if (!info) info = { level: 1, xp: 0, xpNext: 100, skillPoints: 0, perks: [], ownedCount: 0, nextLevel: 2 };
    const level = Number(info.level) || 1;
    const xp = Math.max(0, Number(info.xp) || 0);
    const xpNext = Math.max(1, Number(info.xpNext) || 100);
    const pts = Math.max(0, Number(info.skillPoints) || 0);
    const perks = Array.isArray(info.perks) ? info.perks.slice() : [];
    const xpPct = clamp((xp / xpNext) * 100, 0, 100);
    const left = Math.max(0, xpNext - xp);
    const tiers = [{ n: 1, label: 'I ступень', sub: 'Основы выживания' }, { n: 2, label: 'II ступень', sub: 'Опыт Зоны' }, { n: 3, label: 'III ступень', sub: 'Мастерство' }];
    const groups = tiers.map((t) => ({ ...t, perks: perks.filter((p) => (Number(p.tier) || 1) === t.n) }));
    const extraTier = perks.filter((p) => ![1, 2, 3].includes(Number(p.tier) || 1));
    if (extraTier.length) groups.push({ n: 9, label: 'Прочее', sub: '', perks: extraTier });

    const hero = `<div class="skills-hero">
      <div class="skills-level">
        <div class="skills-level__ring"><span class="skills-level__num">${esc(level)}</span></div>
        <div class="skills-level__label"><span>Уровень Курьера</span><b>${level >= 10 ? 'Ветеран Зоны' : level >= 6 ? 'Бывалый сталкер' : level >= 3 ? 'Ходок' : 'Новичок'}</b></div>
      </div>
      <div class="skills-xp">
        <div class="skills-xp__row"><span>Опыт</span><span><b>${fmtMoney(xp)}</b> / ${fmtMoney(xpNext)} XP</span></div>
        <div class="skills-xp__bar"><i style="width:${xpPct.toFixed(1)}%"></i></div>
        <div class="skills-xp__next">До уровня ${esc(info.nextLevel || level + 1)}: ${fmtMoney(left)} XP · Изучено навыков: ${esc(info.ownedCount || 0)}</div>
      </div>
      <div class="skills-points ${pts > 0 ? '' : 'is-empty'}"><b>${pts}</b><span>${pts > 0 ? 'очков навыков' : 'очков нет'}</span></div>
    </div>`;

    const perkCard = (p) => {
      const owned = !!p.owned;
      const available = !!p.available;
      const state = owned ? 'owned' : available ? 'available' : 'locked';
      const req = Number(p.reqLevel || p.minLevel || 1);
      let stateText = 'Изучено';
      let stateIcon = 'check';
      if (!owned) {
        if (available) { stateText = 'Доступно'; stateIcon = 'plus'; }
        else if (level < req) { stateText = `Нужен ур. ${req}`; stateIcon = 'lock'; }
        else if (pts <= 0) { stateText = 'Нет очков'; stateIcon = 'lock'; }
        else { stateText = 'Недоступно'; stateIcon = 'lock'; }
      }
      const rawIcon = String(p.icon || 'star');
      const iconName = rawIcon.startsWith('i-') ? rawIcon : `i-${rawIcon}`;
      const effect = p.effectText || '';
      return `<div class="perk-card is-${state}">
        <div class="perk-card__top">
          <span class="perk-card__icon">${ico(iconName)}</span>
          <span class="perk-card__name">${esc(p.name || 'Навык')}</span>
        </div>
        ${p.desc ? `<div class="perk-card__desc">${esc(p.desc)}</div>` : ''}
        ${effect ? `<div class="perk-card__effect">${esc(effect)}</div>` : ''}
        <div class="perk-card__foot">
          <span class="perk-card__state">${ico(stateIcon)}${esc(stateText)}</span>
          ${available ? `<button class="btn btn--xs btn--cyan perk-card__take" type="button" data-perk="${esc(p.id)}">${ico('plus')}Взять</button>` : ''}
        </div>
      </div>`;
    };

    const tiersHtml = groups.filter((g) => g.perks.length).map((g) => `<div class="skill-tier">
      <div class="skill-tier__title">${ico('skills', 'ico--xs')} <b>${esc(g.label)}</b>${g.sub ? `· ${esc(g.sub)}` : ''}</div>
      ${g.perks.map(perkCard).join('')}
    </div>`).join('');

    const body = `<div class="pda-skills">
      ${hero}
      ${tiersHtml ? `<div class="skills-tiers">${tiersHtml}</div>` : this._emptyState('skills', 'Навыки пока недоступны', 'Прокачивай уровень, выполняй заказы и убивай врагов — за уровень дают очко навыков.')}
      <div class="panel-note">${ico('info')}<span>Очко навыков даётся за каждый новый уровень. Выбирай ветку под свой стиль: <b>выживание</b>, <b>бой</b> или <b>Зона</b>. Изученные навыки действуют сразу.</span></div>
    </div>`;
    return this._window({ pda: true, head: this._pdaHead('skills'), body });
  }

  _takePerk(id) {
    if (!id) return;
    if (typeof this.game.choosePerk !== 'function') { this.toast('Навыки пока недоступны', 'warn'); return; }
    this._sfx('ui_click');
    const res = this._call('choosePerk', id);
    if (res && res.ok === false) {
      if (res.message) this.toast(res.message, 'warn');
    }
    if (this.modalOpen && this.modalName === 'skills') this._renderPanel(false);
  }

  /* ═══════════════════════════ КОДЕКС ═══════════════════════════ */

  _codexData() {
    let info = null;
    try { info = typeof this.game.getCodex === 'function' ? this.game.getCodex() : null; } catch (e) { info = null; }
    if (!info || !Array.isArray(info.entries) || !info.entries.length) {
      // Fallback: собираем из story.js (титул / state ещё не готов)
      try {
        const entries = (FALLBACK_CODEX || []).map((c) => ({ ...c, unlocked: !!c.startUnlocked }));
        if (entries.length) {
          const cats = [];
          for (const e of entries) if (!cats.includes(e.category)) cats.push(e.category);
          info = { entries, categories: cats, unlockedCount: entries.filter((e) => e.unlocked).length, total: entries.length };
        }
      } catch (e) { /* ignore */ }
    }
    if (!info) info = { entries: [], categories: [], unlockedCount: 0, total: 0 };
    if (!Array.isArray(info.categories) || !info.categories.length) {
      const cats = [];
      for (const e of info.entries) if (e.category && !cats.includes(e.category)) cats.push(e.category);
      info.categories = cats;
    }
    return info;
  }

  _renderCodexPanel() {
    const info = this._codexData();
    const entries = info.entries || [];
    const cats = info.categories || [];
    let cat = this._codexCat || 'all';
    if (cat !== 'all' && !cats.includes(cat)) { cat = 'all'; this._codexCat = 'all'; }
    const filtered = cat === 'all' ? entries : entries.filter((e) => e.category === cat);
    let entry = filtered.find((e) => e.id === this._codexEntry) || null;
    if (!entry) {
      entry = filtered.find((e) => e.unlocked) || filtered[0] || null;
      this._codexEntry = entry ? entry.id : null;
    }
    const catChips = [{ id: 'all', label: 'Все', count: entries.length }, ...cats.map((c) => ({ id: c, label: c, count: entries.filter((e) => e.category === c).length }))]
      .map((c) => `<button class="cat-chip ${c.id === cat ? 'is-active' : ''}" type="button" data-codex-cat="${esc(c.id)}">${esc(c.label)}<small style="opacity:.55;margin-left:3px">${c.count}</small></button>`).join('');
    const listHtml = filtered.length ? filtered.map((e, i) => {
      const globalIdx = entries.indexOf(e) + 1;
      return `<button class="codex-item ${e.unlocked ? 'is-unlocked' : 'is-locked'} ${entry && entry.id === e.id ? 'is-active' : ''}" type="button" data-codex-entry="${esc(e.id)}">
        <span class="codex-item__num">${String(globalIdx).padStart(2, '0')}</span>
        <span class="codex-item__body">
          <span class="codex-item__title">${e.unlocked ? esc(e.title || 'Запись') : 'Запись не открыта'}</span>
          <span class="codex-item__cat">${esc(e.category || 'Кодекс')}</span>
        </span>
        <span class="codex-item__lock">${ico(e.unlocked ? 'check' : 'lock')}</span>
      </button>`;
    }).join('') : this._emptyState('codex', 'В этой категории пусто', 'Записи открываются по мере продвижения по Зоне.');

    let readHtml;
    if (!entry) {
      readHtml = this._emptyState('codex', 'Кодекс пуст', 'Записи о Зоне, её обитателях и людях Сектора появятся, когда ты начнёшь исследовать Зону.');
    } else if (!entry.unlocked) {
      readHtml = `<article class="codex-read codex-read--locked">
        <div class="codex-locked-icon">${ico('lock')}</div>
        <div class="codex-read__kicker">${ico('codex', 'ico--xs')} ${esc(entry.category || 'Кодекс')} · Запись ${String(entries.indexOf(entry) + 1).padStart(2, '0')} / ${String(entries.length).padStart(2, '0')}</div>
        <h2 class="codex-read__title">Запись ещё не открыта</h2>
        <div class="codex-read__rule"></div>
        <div class="codex-locked-text">Эта страница появится, когда ты узнаешь о ней в Зоне: выполнишь заказ, встретишь нужного человека или дойдёшь до места, о котором лучше не говорить вслух.</div>
      </article>`;
    } else {
      const idx = entries.indexOf(entry) + 1;
      const paras = String(entry.text || '').split(/\n+/).map((p) => p.trim()).filter(Boolean);
      readHtml = `<article class="codex-read">
        <div class="codex-read__kicker">${ico('codex', 'ico--xs')} ${esc(entry.category || 'Кодекс')} · Запись ${String(idx).padStart(2, '0')} / ${String(entries.length).padStart(2, '0')}</div>
        <h2 class="codex-read__title">${esc(entry.title || 'Запись')}</h2>
        <div class="codex-read__rule"></div>
        <div class="codex-read__text">${paras.length ? paras.map((p) => `<p>${esc(p)}</p>`).join('') : '<p>…</p>'}</div>
        <div class="codex-read__meta">${ico('check', 'ico--xs')} Запись открыта · ${esc(entry.category || 'Кодекс')} · ${esc(info.unlockedCount || 0)} из ${esc(info.total || entries.length)}</div>
      </article>`;
    }

    const body = `<div class="pda-codex">
      <div class="codex-nav">
        <div class="codex-cats">${catChips}</div>
        <div class="codex-list" data-scroll="codex-list">${listHtml}</div>
        <div class="map-foot"><span>Открыто ${esc(info.unlockedCount || 0)} / ${esc(info.total || entries.length)}</span><span>${ico('lock', 'ico--xs')} Закрытые записи</span></div>
      </div>
      <div data-scroll="codex-read">${readHtml}</div>
    </div>`;
    return this._window({ pda: true, head: this._pdaHead('codex'), body });
  }

  /* ═══════════════════════════ РЕКОРДЫ ═══════════════════════════ */

  _recordsFallback() {
    let stored = null;
    try {
      const raw = localStorage.getItem('sector17.records.v1');
      if (raw) stored = JSON.parse(raw);
    } catch (e) { stored = null; }
    return {
      stats: [],
      best: stored && stored.best ? stored.best : null,
      runs: stored && Array.isArray(stored.runs) ? stored.runs : [],
      daily: null,
      shareText: '',
      canShare: false,
      ending: null,
    };
  }

  _renderRecordsPanel() {
    let info = null;
    try { info = typeof this.game.getRecordsInfo === 'function' ? this.game.getRecordsInfo() : null; } catch (e) { info = null; }
    if (!info) info = this._recordsFallback();
    const stats = Array.isArray(info.stats) ? info.stats : [];
    const runs = Array.isArray(info.runs) ? info.runs : [];
    const best = info.best || null;
    const shareText = info.shareText || '';
    const endTitle = (id) => ({ silence: 'Тишина', seal: 'Печать', echo: 'Голос' }[id] || '');
    const fmtDate = (v) => {
      try { const d = new Date(v); if (isNaN(d.getTime())) return ''; return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' }); } catch (e) { return ''; }
    };

    const statsHtml = stats.length
      ? `<div class="records-grid">${stats.map((s) => `<div class="record-card"><div class="record-card__top">${ico(s.icon || 'star')}${esc(s.label || '')}</div><div class="record-card__value">${esc(String(s.value == null ? '—' : s.value))}</div></div>`).join('')}</div>`
      : `<div class="records-empty">Статистика появится после первого спуска в Зону. Каждый шаг, выстрел и найденный артефакт останутся здесь.</div>`;

    let bestHtml = '';
    if (best && typeof best === 'object') {
      const rows = [];
      if (best.ending) rows.push(['Лучший финал', endTitle(best.ending) || String(best.ending)]);
      if (best.playTime != null) rows.push(['Время до финала', fmtDuration(best.playTime)]);
      if (best.level != null) rows.push(['Уровень', String(best.level)]);
      if (best.artifacts != null) rows.push(['Артефактов', String(best.artifacts)]);
      if (best.emissions != null) rows.push(['Выбросов', String(best.emissions)]);
      if (best.kills != null) rows.push(['Убито врагов', String(best.kills)]);
      if (best.contracts != null) rows.push(['Заказов', String(best.contracts)]);
      if (best.deaths != null) rows.push(['Смертей', String(best.deaths)]);
      if (best.at) rows.push(['Дата', fmtDate(best.at)]);
      if (rows.length) bestHtml = `<div class="records-section"><div class="qd-section__title">${ico('trophy', 'ico--xs')} Лучший спуск</div><div class="best-list">${rows.map(([k, v]) => `<div class="best-row"><span class="best-row__label">${esc(k)}</span><span class="best-row__val">${esc(v)}</span></div>`).join('')}</div></div>`;
    }

    let runsHtml = '';
    if (runs.length) {
      const visible = runs.slice(0, 6);
      runsHtml = `<div class="records-section"><div class="qd-section__title">${ico('journal', 'ico--xs')} История спусков <b style="color:var(--fog);font-weight:500">${runs.length}</b></div>
        <div class="best-list">${visible.map((r) => {
          const mins = Math.max(1, Math.round((Number(r.playTime) || 0) / 60));
          const parts = [`${mins} мин`, `ур. ${r.level || 1}`];
          if (r.artifacts != null) parts.push(`${r.artifacts} арт.`);
          if (r.kills != null) parts.push(`${r.kills} убийств`);
          return `<div class="best-row"><span class="best-row__label">${esc(fmtDate(r.at) || 'Спуск')}${r.ending ? ` · ${esc(endTitle(r.ending) || r.ending)}` : ''}</span><span class="best-row__val">${esc(parts.join(' · '))}</span></div>`;
        }).join('')}</div></div>`;
    }

    const shareBtn = `<button class="btn btn--sm btn--primary" type="button" data-share ${shareText ? '' : 'disabled'} title="${shareText ? 'Скопировать текст для шаринга' : 'Появится после первого финала'}">${ico('share', 'ico--sm')}Поделиться</button>`;

    const body = `<div class="pda-records">
      <div class="records-hero">
        <div class="records-hero__icon">${ico('records')}</div>
        <div class="records-hero__text">
          <div class="records-hero__kicker">Полевой журнал · Сектор 17</div>
          <div class="records-hero__title">Зона помнит каждый шаг</div>
          <div class="records-hero__sub">Статистика текущего спуска, лучший финал и история твоих вылазок. Поделись результатом — пусть Зона услышит.</div>
        </div>
        <div class="records-hero__share">${shareBtn}</div>
      </div>
      <div class="records-section"><div class="qd-section__title">${ico('records', 'ico--xs')} Статистика</div>${statsHtml}</div>
      ${bestHtml}
      ${runsHtml}
      ${!bestHtml && !runsHtml ? `<div class="panel-note">${ico('info')}<span><b>Рекордов пока нет.</b> Дойди до одной из трёх концовок — и твой спуск попадёт в историю Сектора 17.</span></div>` : ''}
    </div>`;
    return this._window({ pda: true, head: this._pdaHead('records'), body });
  }

  /* ═══════════════════════════ ПАУЗА ═══════════════════════════ */

  _renderPausePanel() {
    let clock = null, tracker = null, hi = null;
    try { clock = typeof this.game.getClockInfo === 'function' ? this.game.getClockInfo() : null; } catch (e) { clock = null; }
    try { tracker = typeof this.game.getTracker === 'function' ? this.game.getTracker() : null; } catch (e) { tracker = null; }
    try { hi = typeof this.game.getHudInfo === 'function' ? this.game.getHudInfo() : null; } catch (e) { hi = null; }
    let saveInfo = null, hasSave = false;
    try { hasSave = typeof this.game.hasSave === 'function' ? !!this.game.hasSave() : false; if (hasSave && typeof this.game.getSaveInfo === 'function') saveInfo = this.game.getSaveInfo(); } catch (e) { /* ignore */ }
    const saveLine = saveInfo && typeof saveInfo === 'object'
      ? [saveInfo.day ? `День ${saveInfo.day}` : null, saveInfo.time, saveInfo.location, saveInfo.level ? `ур. ${saveInfo.level}` : null].filter(Boolean).join(' · ')
      : (hasSave ? 'Сохранение в наличии' : 'Сохранений нет');
    const subParts = [];
    if (clock) { subParts.push(`День ${clock.day || 1} · ${clock.time || '--:--'}`); subParts.push(`${clock.weatherName || ''}${clock.period ? ' · ' + clock.period : ''}`); }
    if (hi && hi.location) subParts.push(hi.location);
    const diffName = { normal: 'Сталкер', hard: 'Хардкор' }[this._readSetting('difficulty', 'normal')] || 'Сталкер';
    const quote = tracker
      ? ''
      : '';
    const menu = [
      { action: 'resume', icon: 'play', label: 'Продолжить', sub: 'Вернуться в Зону', primary: true },
      { action: 'save', icon: 'save', label: 'Сохранить игру', sub: 'Записать прогресс в браузер' },
      { action: 'load', icon: 'load', label: 'Загрузить сохранение', sub: saveLine, disabled: !hasSave },
      { action: 'settings', icon: 'settings', label: 'Настройки', sub: 'Звук, сложность, интерфейс' },
      { action: 'controls', icon: 'keyboard', label: 'Управление', sub: 'Клавиши, мышь и касания' },
      { action: 'records', icon: 'records', label: 'Рекорды и статистика', sub: 'Лучшие спуски и достижения' },
      { action: 'title', icon: 'exit', label: 'В главное меню', sub: 'Прогресс сохранится автоматически', danger: true },
    ].map((m) => `<button class="menu-btn ${m.primary ? 'menu-btn--primary' : ''} ${m.danger ? 'menu-btn--danger' : ''}" type="button" data-menu-action="${m.action}" ${m.disabled ? 'disabled' : ''}>
        <span class="menu-btn__icon">${ico(m.icon)}</span>
        <span class="menu-btn__text"><b>${esc(m.label)}</b><small>${esc(m.sub || '')}</small></span>
        ${m.disabled ? ico('lock', 'ico--sm menu-btn__arrow') : ico('chevron-right', 'ico--sm menu-btn__arrow')}
      </button>`).join('');

    const questBox = tracker
      ? `<div class="pause-quest"><div class="pause-quest__kicker">${tracker.type === 'side' ? 'Побочный заказ' : 'Текущее задание'}</div><div class="pause-quest__title">${esc(tracker.title || '')}</div><div class="pause-quest__step">${esc(tracker.stepText || '')}</div></div>`
      : `<div class="pause-quest"><div class="pause-quest__kicker">Текущее задание</div><div class="pause-quest__title">Свободная охота</div><div class="pause-quest__step">Активных заданий нет — Зона подождёт.</div></div>`;

    const side = `<div class="pause-side">
      <div class="pause-emblem">${ico('pause')}</div>
      <div class="pause-kicker">Сектор 17 · Пауза</div>
      <div class="pause-title">Тишина</div>
      <div class="pause-sub">${subParts.map(esc).join('<br>')}<br>Сложность: <b>${esc(diffName)}</b></div>
      ${questBox}
      <div class="pause-quote">«Зона не прощает.<br><b>Она запоминает.</b>»<br><br>Дыши ровно. Ты ещё здесь.</div>
    </div>`;
    const body = `<div class="pause-layout">${side}<div class="pause-menu" data-scroll="pause-menu">${menu}
        <div class="pause-foot"><span>${ico('keyboard', 'ico--xs')} Esc — продолжить</span><span>v1.1.0 · Сектор 17</span></div>
    </div></div>`;
    const head = this._head({ icon: 'pause', kicker: 'СЕКТОР 17 // ПАУЗА', title: 'Пауза', meta: this._headMeta() });
    return this._window({ head, body, cls: 'pause' });
  }

  _menuAction(action) {
    if (!action) return;
    if (action === 'resume') { this.closePanel(); return; }
    if (action === 'save') {
      this._sfx('ui_click');
      if (typeof this.game.saveGame === 'function') {
        this._call('saveGame', true);
        this._renderPanel(false);
      } else this.toast('Сохранение недоступно', 'warn');
      return;
    }
    if (action === 'load') {
      this._sfx('ui_click');
      let has = false;
      try { has = typeof this.game.hasSave === 'function' ? !!this.game.hasSave() : false; } catch (e) { has = false; }
      if (!has) { this.toast('Сохранений нет', 'warn'); return; }
      this._confirm({
        icon: 'load',
        title: 'Загрузить сохранение?',
        text: 'Текущий прогресс с последнего сохранения будет потерян. Всё, что ты успел сделать после него, не сохранится.',
        ok: 'Загрузить',
        cancel: 'Остаться',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        if (typeof this.game.loadGame !== 'function') { this.toast('Загрузка недоступна', 'warn'); return; }
        const res = this._call('loadGame');
        if (res === false) this.toast('Не удалось загрузить сохранение', 'danger');
      });
      return;
    }
    if (action === 'settings' || action === 'controls' || action === 'records') {
      this._sfx('ui_click');
      this._panelStack.push({ name: 'pause', opts: {} });
      this.openPanel(action);
      return;
    }
    if (action === 'title') {
      this._sfx('ui_click');
      this._confirm({
        icon: 'exit',
        title: 'Выйти в главное меню?',
        text: 'Текущий прогресс будет сохранён. Ты сможешь продолжить спуск с этого места.',
        ok: 'Выйти в меню',
        cancel: 'Остаться',
      }).then((ok) => {
        if (!ok) return;
        this._forceCloseModal();
        this._call('returnToTitle');
      });
      return;
    }
  }

  /* ═══════════════════════════ НАСТРОЙКИ ═══════════════════════════ */

  _settingsData() {
    const s = (() => { try { return this.game.settings || {}; } catch (e) { return {}; } })();
    return {
      master: s.master != null ? Number(s.master) : 0.85,
      music: s.music != null ? Number(s.music) : 0.55,
      sfx: s.sfx != null ? Number(s.sfx) : 0.85,
      screenShake: s.screenShake !== false,
      grain: s.grain !== false,
      damageNumbers: s.damageNumbers !== false,
      difficulty: s.difficulty === 'hard' ? 'hard' : 'normal',
      showFps: s.showFps === true,
      autoAim: s.autoAim !== false,
    };
  }

  _renderSettingsPanel() {
    const s = this._settingsData();
    const sliderRow = (key, label, desc) => {
      const pct = Math.round(clamp(s[key], 0, 1) * 100);
      return `<div class="setting-row">
        <div class="setting-row__text"><div class="setting-row__label">${esc(label)}</div><div class="setting-row__desc">${esc(desc)}</div></div>
        <div class="setting-control"><input class="slider" type="range" min="0" max="100" step="1" value="${pct}" data-setting-slider="${key}" style="--v:${pct}%" aria-label="${esc(label)}"><span class="slider__val">${pct}%</span></div>
      </div>`;
    };
    const toggleRow = (key, label, desc, icon) => {
      const on = !!s[key];
      return `<div class="setting-row">
        <div class="setting-row__text"><div class="setting-row__label">${ico(icon, 'ico--xs')} ${esc(label)}</div><div class="setting-row__desc">${esc(desc)}</div></div>
        <div class="setting-control"><button class="switch ${on ? 'is-on' : ''}" type="button" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-setting-toggle="${key}"></button></div>
      </div>`;
    };
    const diffDesc = s.difficulty === 'hard'
      ? 'Враги бьют на 30% сильнее, Выбросы случаются чаще, а торговцы платят меньше. Для тех, кто уже слышал Эхо.'
      : 'Сбалансированный спуск: Зона ошибок не прощает, но даёт время понять правила. Рекомендуется для первого прохождения.';
    const diffOn = (v) => (s.difficulty === v ? 'is-active' : '');

    const body = `<div class="settings-body" data-scroll="settings">
      <div class="settings-section">
        <div class="settings-section__title">${ico('sound', 'ico--xs')} Звук</div>
        ${sliderRow('master', 'Общая громкость', 'Громкость всего звука игры: музыки, эффектов и окружения.')}
        ${sliderRow('music', 'Музыка', 'Атмосферные сцены: титул, Зона, бой, Выброс и финал.')}
        ${sliderRow('sfx', 'Эффекты', 'Выстрелы, шаги, детектор, интерфейс и голоса Зоны.')}
      </div>
      <div class="settings-section">
        <div class="settings-section__title">${ico('target', 'ico--xs')} Игра</div>
        <div class="setting-row">
          <div class="setting-row__text"><div class="setting-row__label">${ico('skull', 'ico--xs')} Сложность</div><div class="setting-row__desc">${esc(diffDesc)}</div></div>
          <div class="setting-control"><div class="segmented" role="group" aria-label="Сложность">
            <button class="seg-btn ${diffOn('normal')}" type="button" data-setting-difficulty="normal">Сталкер</button>
            <button class="seg-btn seg-btn--hard ${diffOn('hard')}" type="button" data-setting-difficulty="hard">Хардкор</button>
          </div></div>
        </div>
        ${toggleRow('autoAim', 'Автоприцел', 'На телефоне и при игре с геймпада прицел подтягивается к ближайшему врагу.', 'target')}
        ${toggleRow('damageNumbers', 'Числа урона', 'Показывать урон над врагами и всплывающие подсказки боя.', 'stamina')}
        ${toggleRow('screenShake', 'Тряска камеры', 'Лёгкая тряска при выстрелах, взрывах и ударах.', 'dodge')}
      </div>
      <div class="settings-section">
        <div class="settings-section__title">${ico('settings', 'ico--xs')} Интерфейс</div>
        ${toggleRow('grain', 'Зерно и шум', 'Плёночное зерно и сканлайны поверх изображения. Выключи, если нужна максимальная чёткость.', 'settings')}
        ${toggleRow('showFps', 'Счётчик FPS', 'Показывать частоту кадров под часами.', 'eye')}
        <div class="setting-row">
          <div class="setting-row__text"><div class="setting-row__label">${ico('keyboard', 'ico--xs')} Управление</div><div class="setting-row__desc">Полный список клавиш, мыши и жестов для телефона.</div></div>
          <div class="setting-control"><button class="btn btn--sm btn--ghost" type="button" data-open-controls>${ico('keyboard', 'ico--sm')}Открыть</button></div>
        </div>
      </div>
      <div class="panel-note">${ico('info')}<span>Настройки применяются сразу и сохраняются в браузере. Звук включится после первого клика или касания — так требуют правила браузеров.</span></div>
    </div>
    <footer class="settings-foot">
      <span class="settings-foot__note">${ico('check', 'ico--xs')} Настройки сохраняются автоматически</span>
      <span class="settings-foot__actions"><button class="btn btn--sm btn--ghost" type="button" data-close>Назад</button><button class="btn btn--sm btn--primary" type="button" data-close>Готово</button></span>
    </footer>`;
    const head = this._head({ icon: 'settings', kicker: 'СЕКТОР 17 // НАСТРОЙКИ', title: 'Настройки', meta: '' });
    return `<div class="panel-window panel-window--settings" data-panel="settings"><div class="modal-bg" aria-hidden="true"></div>${head}<div class="panel-body" style="display:flex;flex-direction:column;min-height:0;flex:1">${body}</div></div>`;
  }

  _toggleSetting(key) {
    if (!key) return;
    const s = this._settingsData();
    const next = !s[key];
    this._setSetting(key, next);
    if (this.modalOpen && this.modalName === 'settings') this._renderPanel(false);
  }

  _setDifficulty(value) {
    if (!value) return;
    const cur = this._readSetting('difficulty', 'normal');
    if (cur === value) return;
    this._setSetting('difficulty', value);
    if (this.modalOpen && this.modalName === 'settings') this._renderPanel(false);
  }

  /* ═══════════════════════════ УПРАВЛЕНИЕ ═══════════════════════════ */

  showControls() {
    if (this.modalOpen && (this.modalName === 'pause' || this.modalName === 'settings')) {
      this._panelStack.push({ name: this.modalName, opts: this.modalOpts });
    }
    this.openPanel('controls', this.modalOpen ? this.modalOpts : (this.titleOpen ? { fromTitle: true } : {}));
  }

  /** Данные раскладки из game.getKeybindInfo() с фолбэком на дефолты из core.js. */
  _keybindInfo() {
    let info = null;
    try { if (typeof this.game.getKeybindInfo === 'function') info = this.game.getKeybindInfo(); } catch (e) { info = null; }
    if (info && Array.isArray(info.actions) && info.actions.length) {
      return {
        groups: Array.isArray(info.groups) ? info.groups : [],
        actions: info.actions,
        fixed: Array.isArray(info.fixed) ? info.fixed : [],
        movementNote: info.movementNote || '',
      };
    }
    // Фолбэк: API ещё не готов — показываем дефолтную раскладку, чтобы панель не оставалась пустой.
    return {
      groups: KEYBIND_GROUPS,
      actions: KEYBIND_ACTIONS.map((a) => ({ id: a.id, group: a.group, label: a.label, hint: a.hint, code: a.default, keyLabel: formatKeyCode(a.default) })),
      fixed: [],
      movementNote: '',
    };
  }

  /** Подпись действия по текущей раскладке (HUD, подсказки, фолбэки). */
  _keybindLabel(action, fallback = '—') {
    let code = null;
    try { code = typeof this.game.getKeybind === 'function' ? this.game.getKeybind(action) : null; } catch (e) { code = null; }
    if (!code) {
      const meta = KEYBIND_ACTIONS.find((a) => a.id === action);
      code = meta ? meta.default : null;
    }
    if (!code) return fallback;
    if (action === 'sprint' && code === 'ShiftLeft') return 'Shift';
    return formatKeyCode(code);
  }

  _renderControlsPanel() {
    const info = this._keybindInfo();
    const actions = info.actions;
    const groups = info.groups;
    const fixed = info.fixed;
    let rebinding = this.rebinding && this.rebinding.action ? this.rebinding.action : null;
    const activeAction = rebinding ? actions.find((a) => a.id === rebinding) : null;
    // Если действие исчезло из раскладки — выходим из захвата, чтобы не остаться без кнопки «Отмена».
    if (rebinding && !activeAction) { this.rebinding = null; rebinding = null; }

    const keycap = (label) => {
      const text = label || '—';
      return `<kbd class="keybind-key${String(text).length > 3 ? ' wide' : ''}">${esc(text)}</kbd>`;
    };

    const actionRow = (a) => {
      const active = a.id === rebinding;
      const keyLabel = a.keyLabel || this._keybindLabel(a.id);
      return `<div class="control-row keybind-row${active ? ' is-rebinding' : ''}" data-keybind-row="${esc(a.id)}">
        <div class="keybind-row__main">
          <span class="keybind-row__name">${esc(a.label || a.id)}</span>
          ${a.hint ? `<span class="keybind-row__hint">${esc(a.hint)}</span>` : ''}
        </div>
        <div class="keybind-row__side">
          ${keycap(keyLabel)}
          ${active
            ? `<button class="keybind-edit keybind-edit--cancel" type="button" data-rebind-cancel title="Отменить назначение (Esc)">Отмена</button>`
            : `<button class="keybind-edit" type="button" data-rebind-action="${esc(a.id)}" title="Назначить клавишу или кнопку мыши для «${esc(a.label || a.id)}»">Изменить</button>`}
        </div>
        ${active ? `<div class="keybind-row__wait" role="status">${ico('keyboard', 'ico--xs')}<span>Нажми клавишу или кнопку мыши… <em>Esc — отмена</em></span></div>` : ''}
      </div>`;
    };

    const groupHtml = (g) => {
      const rows = actions.filter((a) => a.group === g.id).map(actionRow).join('');
      if (!rows) return '';
      return `<div class="controls-group controls-group--keybinds" data-keybind-card="${esc(g.id)}">
        <div class="controls-group__title">${ico(g.icon || 'keyboard', 'ico--xs')} ${esc(g.title || g.id)}</div>
        ${rows}
      </div>`;
    };
    let groupsHtml = groups.map(groupHtml).join('');
    if (!groupsHtml && actions.length) {
      groupsHtml = `<div class="controls-group controls-group--keybinds controls-group--wide">
        <div class="controls-group__title">${ico('keyboard', 'ico--xs')} Действия</div>
        ${actions.map(actionRow).join('')}
      </div>`;
    }

    const fixedHtml = fixed.length ? `<div class="controls-group controls-group--wide controls-fixed">
      <div class="controls-group__title">${ico('lock', 'ico--xs')} Фиксированные клавиши</div>
      <div class="controls-fixed__grid">
        ${fixed.map((f) => `<div class="control-row control-row--fixed">
          <span class="control-row__label">${esc(f.label || '')}</span>
          <span class="control-row__keys"><kbd class="${String(f.keys || '').length > 3 ? 'wide' : ''}">${esc(f.keys || '—')}</kbd></span>
        </div>`).join('')}
      </div>
    </div>` : '';

    const quickLabels = ['quickMedkit', 'quickBandage', 'quickAntirad', 'quickEnergy']
      .map((id) => {
        const a = actions.find((x) => x.id === id);
        return a ? (a.keyLabel || this._keybindLabel(id, '')) : this._keybindLabel(id, '');
      })
      .filter(Boolean);

    const touch = `<div class="controls-touch">
      <div class="touch-note">${ico('touch')}<div><b>Левый джойстик</b>Движение. Чем дальше от центра — тем быстрее шаг; на краю — бег.</div></div>
      <div class="touch-note">${ico('target')}<div><b>Правый джойстик</b>Прицел и огонь. Держи палец на джойстике — Курьер стреляет; автоприцел помогает.</div></div>
      <div class="touch-note">${ico('interact')}<div><b>Кнопки справа</b>Действие, перезарядка, болт, аптечка, смена оружия. КПК и пауза — в правом верхнем углу.</div></div>
    </div>`;

    const body = `<div class="controls-body" data-scroll="controls">
      <div class="panel-note controls-intro">${ico('keyboard')}<span><b>Раскладка настраивается.</b> Нажми «Изменить» у действия и введи новую клавишу или кнопку мыши. Если клавиша уже занята другим действием, они поменяются местами. <b>Esc</b> отменяет назначение.</span></div>
      <div class="controls-grid">${groupsHtml}</div>
      <div class="keybind-tools">
        <span class="keybind-tools__hint">${ico('check', 'ico--xs')} Изменения сохраняются в браузере сразу</span>
        <button class="btn btn--sm btn--ghost keybind-reset" type="button" data-keybind-reset>${ico('reload', 'ico--sm')}Сбросить по умолчанию</button>
      </div>
      ${fixedHtml}
      ${info.movementNote ? `<div class="panel-note panel-note--amber controls-move-note">${ico('walk')}<span>${esc(info.movementNote)}</span></div>` : ''}
      <div class="panel-note controls-mouse-note">${ico('mouse')}<span><b>Мышь и сенсор.</b> Нажми «Изменить» и кликни нужной кнопкой внутри окна: ЛКМ, СКМ и ПКМ назначаются как «ЛКМ», «СКМ» и «ПКМ». Кнопки «Изменить», «Отмена», «Сбросить по умолчанию» и «Понятно» не считаются нажатием мыши. На сенсорном экране касание считается ЛКМ, а экранные джойстики и кнопки работают независимо от раскладки.</span></div>
      ${touch}
      <div class="panel-note controls-slot-note">${ico('info')}<span>Быстрые слоты${quickLabels.length ? ` <b>${esc(quickLabels.join(' · '))}</b>` : ''} работают в любой момент игры. Если открыт КПК, цифры выбирают ответ в диалоге, а <b>Esc</b> закрывает окно. Клавиши работают в русской и английской раскладке.</span></div>
    </div>
    <footer class="controls-foot"><span class="controls-foot__note">${ico('info', 'ico--xs')} Раскладка сохраняется в браузере · мышь и клавиатура / сенсор</span><button class="btn btn--sm btn--primary" type="button" data-close>Понятно</button></footer>`;
    const head = this._head({ icon: 'keyboard', kicker: 'СЕКТОР 17 // УПРАВЛЕНИЕ', title: 'Управление', meta: '' });
    return `<div class="panel-window panel-window--controls" data-panel="controls"><div class="modal-bg" aria-hidden="true"></div>${head}<div class="panel-body" style="display:flex;flex-direction:column;min-height:0;flex:1">${body}</div></div>`;
  }

  /* ─────────────── переназначение клавиш ─────────────── */

  _startRebind(action) {
    if (!action || this._destroyed) return;
    const info = this._keybindInfo();
    if (!info.actions.some((a) => a.id === action)) {
      this._sfx('ui_error');
      this.toast('Действие не найдено в раскладке', 'warn');
      return;
    }
    this.rebinding = { action };
    if (this.modalOpen && this.modalName === 'controls') this._renderPanel(false);
    const reveal = () => {
      if (!this.rebinding || this.rebinding.action !== action || !this.el.panelRoot) return;
      try {
        const row = this.el.panelRoot.querySelector(`[data-keybind-row="${action}"]`);
        if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch (e) { /* ignore */ }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(reveal); else reveal();
  }

  _cancelRebind() {
    if (!this.rebinding) return;
    this.rebinding = null;
    this._sfx('ui_click');
    if (this.modalOpen && this.modalName === 'controls') this._renderPanel(false);
  }

  /** Клавиша в режиме захвата: Esc — отмена, остальное — назначение. */
  _handleRebindKey(e) {
    if (!this.rebinding || !e) return;
    if (e.repeat) return;
    if (e.key === 'Escape' || e.code === 'Escape') { this._cancelRebind(); return; }
    const code = e.code || this._codeFromKeyEvent(e);
    if (!code) return;
    this._applyRebind(this.rebinding.action, code);
  }

  /**
   * Мышь в режиме захвата: ЛКМ/СКМ/ПКМ → Mouse0/Mouse1/Mouse2.
   * Клики по управляющим кнопкам панели и по затемнению не перехватываются:
   * они должны штатно отработать кликом (Изменить / Отмена / Сброс / Закрыть).
   */
  _handleRebindMouse(e) {
    if (!this.rebinding || !e || this._destroyed) return;
    const button = typeof e.button === 'number' ? e.button : -1;
    if (button < 0 || button > 2) return;
    const t = e.target;
    if (!t || typeof t.closest !== 'function') return;
    if (t.closest('[data-rebind-action], [data-rebind-cancel], [data-keybind-reset], [data-close]')) return;
    if (!this.el.panelRoot || !this.el.panelRoot.contains(t)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    // Мышь назначена на mousedown; click от этого же нажатия после перерисовки панели не нужен.
    this._suppressClickUntil = nowMs() + 350;
    this._applyRebind(this.rebinding.action, `Mouse${button}`);
  }

  _applyRebind(action, code) {
    if (!this.rebinding || !action || !code) return false;
    this.rebinding = null;
    let res = null;
    try {
      if (typeof this.game.setKeybind === 'function') res = this.game.setKeybind(action, code);
    } catch (e) {
      console.warn('[ui] game.setKeybind failed:', e && e.message ? e.message : e);
      res = null;
    }
    if (res && res.ok) {
      const unchanged = res.message === 'Без изменений';
      this.toast(res.message || 'Клавиша назначена', res.swappedWith ? 'info' : (unchanged ? 'info' : 'success'));
      this._sfx('ui_confirm');
    } else {
      this.toast((res && res.message) || 'Не удалось назначить клавишу', 'warn');
      this._sfx('ui_error');
    }
    if (this.modalOpen && this.modalName === 'controls') this._renderPanel(false);
    this._syncKeybindLabels();
    return !!(res && res.ok);
  }

  _resetKeybinds() {
    this.rebinding = null;
    let res = null;
    try {
      if (typeof this.game.resetKeybinds === 'function') res = this.game.resetKeybinds();
    } catch (e) {
      console.warn('[ui] game.resetKeybinds failed:', e && e.message ? e.message : e);
      res = null;
    }
    if (res && res.ok) {
      this.toast(res.message || 'Раскладка сброшена по умолчанию', 'success');
      this._sfx('ui_confirm');
    } else {
      this.toast((res && res.message) || 'Не удалось сбросить раскладку', 'warn');
      this._sfx('ui_error');
    }
    if (this.modalOpen && this.modalName === 'controls') this._renderPanel(false);
    this._syncKeybindLabels();
  }

  /** Запасное определение кода клавиши, если событие пришло без e.code. */
  _codeFromKeyEvent(e) {
    const key = e && e.key;
    if (!key) return '';
    if (key === ' ' || key === 'Spacebar') return 'Space';
    if (/^[a-zA-Z]$/.test(key)) return `Key${key.toUpperCase()}`;
    if (/^[0-9]$/.test(key)) return `Digit${key}`;
    const map = {
      ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
      Shift: 'ShiftLeft', Control: 'ControlLeft', Tab: 'Tab', Escape: 'Escape',
      Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End',
      PageUp: 'PageUp', PageDown: 'PageDown',
    };
    return map[key] || '';
  }

  /**
   * Синхронизация подсказок HUD с текущей раскладкой:
   * [data-keybind] (клавиша действия), [data-keybind-group="move"] (W A S D)
   * и текущая подсказка взаимодействия.
   */
  _syncKeybindLabels() {
    if (typeof document === 'undefined') return;
    try {
      for (const el of $$('[data-keybind]')) {
        const action = el.getAttribute('data-keybind');
        if (!action) continue;
        let code = null;
        try { code = typeof this.game.getKeybind === 'function' ? this.game.getKeybind(action) : null; } catch (e) { code = null; }
        if (!code) continue;
        const label = action === 'sprint' && code === 'ShiftLeft' ? 'Shift' : formatKeyCode(code);
        if (el.textContent !== label) el.textContent = label;
        el.classList.toggle('wide', label.length > 3);
      }
      const moveText = ['moveUp', 'moveLeft', 'moveDown', 'moveRight']
        .map((a) => this._keybindLabel(a, ''))
        .filter(Boolean)
        .join(' ');
      if (moveText) {
        for (const el of $$('[data-keybind-group="move"]')) {
          if (el.textContent !== moveText) el.textContent = moveText;
        }
      }
      // В тексте текущей подсказки HUD хранится старая клавиша — пересобираем её с актуальной.
      if (this._promptText && this.hud.prompt && !this.hud.prompt.hidden) {
        const raw = String(this._promptText);
        const m = PROMPT_KEY_RE.exec(raw);
        const label = m ? m[2] : raw;
        const key = this._keybindLabel('interact', 'E');
        this.setPrompt(`${key} — ${label}`);
      }
    } catch (e) { /* ignore */ }
  }

  /* ═══════════════════════════ ТОРГОВЛЯ ═══════════════════════════ */

  _renderTradePanel() {
    const npcId = (this.modalOpts && this.modalOpts.npcId) || this._npcId || null;
    let info = null;
    try { info = typeof this.game.getTradeInfo === 'function' ? this.game.getTradeInfo(npcId) : null; } catch (e) { info = null; }
    if (!info) info = { npc: { id: npcId || '', name: 'Торговец', role: '', factionName: '' }, money: 0, buy: [], sell: [], discount: 0, sellRate: 45 };
    this._tradeInfo = info;
    const npc = info.npc || {};
    const money = Number(info.money) || 0;
    const discount = Number(info.discount) || 0;
    const sellRate = Number(info.sellRate) || 45;
    const buy = Array.isArray(info.buy) ? info.buy : [];
    const sell = Array.isArray(info.sell) ? info.sell : [];
    const mode = this._tradMode === 'sell' ? 'sell' : 'buy';

    const iconFor = (it) => { const def = itemDef(it.def, it.id); return def ? (def.type === 'artifact' ? artifactSvg(def) : itemIconHtml(def)) : ico('resource'); };
    const colorFor = (it) => { const def = itemDef(it.def, it.id); return this._itemColor(def); };

    const qtyRow = (key, qty, max, disabledMin, disabledMax) => `<span class="trade-row__qty">
      <button class="qty-btn" type="button" data-trade-qty="${esc(key)}:-1" ${disabledMin ? 'disabled' : ''} aria-label="Меньше" title="Меньше">${ico('minus')}</button>
      <span class="qty-val">${qty}</span>
      <button class="qty-btn" type="button" data-trade-qty="${esc(key)}:1" ${disabledMax ? 'disabled' : ''} aria-label="Больше" title="Больше (Shift — +5)">${ico('plus')}</button>
    </span>`;

    const buyRows = buy.length ? buy.map((it) => {
      const def = itemDef(it.def, it.id);
      if (!def) return '';
      const price = Math.max(1, Number(it.price) || 0);
      const stock = Math.max(1, Number(it.stock) || 99);
      const key = `buy:${it.id}`;
      const maxQ = Math.min(99, stock);
      const qty = clamp(Number(this._tradeQty[key]) || 1, 1, maxQ);
      const total = price * qty;
      const afford = total <= money;
      return `<div class="trade-row" data-row="${esc(key)}">
        <span class="trade-row__icon" style="--ic:${esc(colorFor(it))}">${iconFor(it)}</span>
        <span class="trade-row__main"><span class="trade-row__name">${esc(def.name || it.id)}</span><span class="trade-row__meta">В наличии: <b>${stock}</b> · ${esc(itemTypeText(def))}</span></span>
        ${qtyRow(key, qty, maxQ, qty <= 1, qty >= maxQ)}
        <span class="trade-row__price">${fmtMoney(total)} ₽<small>${qty > 1 ? `${fmtMoney(price)} / шт.` : 'за шт.'}</small></span>
        <span class="trade-row__action"><button class="btn btn--sm btn--primary" type="button" data-trade-buy="${esc(it.id)}" ${afford ? '' : 'disabled title="Не хватает денег"'}>Купить</button></span>
      </div>`;
    }).join('') : `<div class="trade-empty">${ico('trade')}<div>У ${esc(npc.name || 'торговца')} сейчас нет товаров. Загляни позже.</div></div>`;

    const sellRows = sell.length ? sell.map((it) => {
      const def = itemDef(it.def, it.id);
      if (!def) return '';
      const price = Math.max(1, Number(it.price) || 0);
      const have = Math.max(1, Number(it.qty) || 1);
      const key = `sell:${it.id}`;
      const qty = clamp(Number(this._tradeQty[key]) || 1, 1, have);
      const total = price * qty;
      return `<div class="trade-row" data-row="${esc(key)}">
        <span class="trade-row__icon" style="--ic:${esc(colorFor(it))}">${iconFor(it)}</span>
        <span class="trade-row__main"><span class="trade-row__name">${esc(def.name || it.id)}</span><span class="trade-row__meta">У тебя: <b>${have}</b> · ${esc(itemTypeText(def))}</span></span>
        ${qtyRow(key, qty, have, qty <= 1, qty >= have)}
        <span class="trade-row__price">${fmtMoney(total)} ₽<small>${qty > 1 ? `${fmtMoney(price)} / шт.` : 'за шт.'}</small></span>
        <span class="trade-row__action"><button class="btn btn--sm btn--ghost" type="button" data-trade-sell="${esc(it.id)}">${ico('coin', 'ico--sm')}Продать</button></span>
      </div>`;
    }).join('') : `<div class="trade-empty">${ico('backpack')}<div>Нечего продать. Квестовые предметы и детекторы торговцы не берут.</div></div>`;

    const body = `<div class="trade-body">
      <div class="trade-topline">
        <div class="trade-npc"><span class="trade-npc__emblem">${esc(this._initials(npc.name || 'Т'))}</span><div><div class="trade-npc__name">${esc(npc.name || 'Торговец')}</div><div class="trade-npc__role">${esc(npc.role || 'Торговец')}${npc.factionName ? ` · <b>${esc(npc.factionName)}</b>` : ''}</div></div></div>
        <div class="trade-topline__meta"><span class="trade-money">${ico('coin')}${fmtMoney(money)} ₽</span></div>
      </div>
      <div class="trade-tabs" role="tablist" aria-label="Торговля">
        <button class="trade-tab ${mode === 'buy' ? 'is-active' : ''}" type="button" data-trade-mode="buy">Купить · ${buy.length}</button>
        <button class="trade-tab ${mode === 'sell' ? 'is-active' : ''}" type="button" data-trade-mode="sell">Продать · ${sell.length}</button>
      </div>
      <div class="trade-layout">
        <div class="trade-pane trade-pane--buy ${mode === 'buy' ? 'is-active' : ''}" data-mode="buy">
          <div class="trade-pane__head"><span class="trade-pane__title">${ico('trade', 'ico--xs')} Купить</span><span class="trade-pane__hint">${buy.length} позиций · Shift + «+» = 5</span></div>
          <div class="trade-list" data-scroll="trade-buy">${buyRows}</div>
        </div>
        <div class="trade-pane trade-pane--sell ${mode === 'sell' ? 'is-active' : ''}" data-mode="sell">
          <div class="trade-pane__head"><span class="trade-pane__title">${ico('coin', 'ico--xs')} Продать</span><span class="trade-pane__hint">${sell.length} позиций</span></div>
          <div class="trade-list" data-scroll="trade-sell">${sellRows}</div>
        </div>
      </div>
      <div class="trade-foot">
        <span>Скидка репутации: <b>−${discount}%</b> · выкуп: <b>${sellRate}%</b> от цены</span>
        <span>${ico('info', 'ico--xs')} Квестовые предметы не продаются</span>
      </div>
    </div>`;
    const head = this._head({ icon: 'trade', kicker: `ТОРГОВЛЯ // ${npc.factionName || 'СЕКТОР 17'}`, title: 'Торговля', meta: this._headMeta() });
    return this._window({ head, body, cls: 'trade' });
  }

  _applyTradeMode() {
    if (!this.el.panelRoot) return;
    const mode = this._tradMode === 'sell' ? 'sell' : 'buy';
    for (const pane of $$('.trade-pane', this.el.panelRoot)) pane.classList.toggle('is-active', pane.getAttribute('data-mode') === mode);
    for (const tab of $$('.trade-tab', this.el.panelRoot)) tab.classList.toggle('is-active', tab.getAttribute('data-trade-mode') === mode);
  }

  _tradeQtyStep(spec) {
    if (!spec) return;
    const parts = String(spec).split(':');
    const dir = Number(parts.pop());
    const mode = parts.shift();
    const id = parts.join(':');
    if (!mode || !id || !dir) return;
    const info = this._tradeInfo;
    if (!info) return;
    const key = `${mode}:${id}`;
    let max = 1;
    if (mode === 'buy') { const it = (info.buy || []).find((x) => x.id === id); max = Math.min(99, Math.max(1, Number(it && it.stock) || 99)); }
    else { const it = (info.sell || []).find((x) => x.id === id); max = Math.max(1, Number(it && it.qty) || 1); }
    const step = Math.abs(dir) > 1 ? Math.abs(dir) : (this._shiftHeld ? 5 : 1);
    const cur = Number(this._tradeQty[key]) || 1;
    this._tradeQty[key] = clamp(cur + (dir > 0 ? step : -step), 1, max);
    this._sfx('ui_click');
    this._renderPanel(false);
  }

  _tradeBuy(id) {
    if (!id) return;
    const key = `buy:${id}`;
    const qty = clamp(Number(this._tradeQty[key]) || 1, 1, 99);
    this._sfx('ui_click');
    if (typeof this.game.buyItem !== 'function') { this.toast('Торговля недоступна', 'warn'); return; }
    const res = this._call('buyItem', id, qty);
    if (res && res.ok === false) { /* root уже показал причину */ }
    else delete this._tradeQty[key];
    if (this.modalOpen && this.modalName === 'trade') this._renderPanel(false);
  }

  _tradeSell(id) {
    if (!id) return;
    const key = `sell:${id}`;
    const qty = clamp(Number(this._tradeQty[key]) || 1, 1, 999);
    this._sfx('ui_click');
    if (typeof this.game.sellItem !== 'function') { this.toast('Торговля недоступна', 'warn'); return; }
    const res = this._call('sellItem', id, qty);
    if (res && res.ok === false) { /* root уже показал причину */ }
    else delete this._tradeQty[key];
    if (this.modalOpen && this.modalName === 'trade') this._renderPanel(false);
  }

  /* ═══════════════════════════ NPC ═══════════════════════════ */

  _renderNpcPanel() {
    const npcId = (this.modalOpts && this.modalOpts.npcId) || this._npcId || null;
    let info = null;
    try { info = npcId && typeof this.game.getNpcInfo === 'function' ? this.game.getNpcInfo(npcId) : null; } catch (e) { info = null; }
    if (!info) {
      const head = this._head({ icon: 'user', kicker: 'СЕКТОР 17 // NPC', title: 'Сталкер', meta: this._headMeta() });
      return this._window({ head, bodyClass: 'panel-scroll', body: this._emptyState('user', 'Никого нет', 'Здесь пусто. Возможно, собеседник уже ушёл по своим делам.'), cls: 'npc' });
    }
    this._npcId = info.id || npcId;
    const name = info.name || 'Сталкер';
    const role = info.role || '';
    const factionName = info.factionName || FACTION_NAMES[info.faction] || '';
    const factionColor = info.factionColor || '#f2ad55';
    const services = Array.isArray(info.services) ? info.services.filter((s) => SERVICE_META[s] && s !== 'talk' && s !== 'quests') : [];
    const quests = Array.isArray(info.quests) ? info.quests : [];
    const healCost = Number(info.healCost) || 0;

    const servicesHtml = services.length ? `<div class="npc-services"><div class="npc-services__title">${ico('trade', 'ico--xs')} Услуги</div>${services.map((key) => {
      const meta = SERVICE_META[key];
      let sub = meta.sub;
      if (key === 'heal') {
        const hurt = (Number(info.playerHp) || 0) < (Number(info.playerMaxHp) || 100) || (Number(info.playerRad) || 0) > 4 || (Number(info.playerBleeding) || 0) > 0;
        sub = healCost ? `${fmtMoney(healCost)} ₽ · ${hurt ? 'подлатать раны и сбить фон' : 'ты пока здоров'}` : 'Подлатать раны и сбить фон';
      }
      if (key === 'guide') sub = 'Дорога в открытые места';
      return `<button class="svc-btn" type="button" data-npc-service="${esc(key)}"><span class="svc-btn__icon">${ico(meta.icon)}</span><span class="svc-btn__text"><b>${esc(meta.label)}</b><small>${esc(sub)}</small></span>${ico('chevron-right', 'ico--sm svc-btn__arrow')}</button>`;
    }).join('')}</div>` : '';

    const questsHtml = quests.length ? `<div class="npc-quests"><div class="npc-quests__title">${ico('journal', 'ico--xs')} Заказы</div>${quests.map((q) => {
      const type = q.type === 'main' ? 'main' : 'side';
      const state = q.state || 'available';
      const cls = state === 'available' ? 'is-available' : state === 'active' ? 'is-active' : 'is-done';
      let stateText = 'Можно взять', stateIcon = 'quest', action = '';
      if (state === 'active') { stateText = 'В работе'; stateIcon = 'reload'; action = `<button class="btn btn--xs btn--ghost" type="button" data-quest-action="track" data-quest-id="${esc(q.id)}">${ico('pin')}Отслеживать</button>`; }
      else if (state === 'done') { stateText = 'Выполнено'; stateIcon = 'check'; }
      else { action = `<button class="btn btn--xs btn--primary" type="button" data-npc-accept="${esc(q.id)}">${ico('plus')}Взять заказ</button>`; }
      return `<div class="npc-quest ${cls}">
        <div class="npc-quest__head">
          <span class="badge ${type === 'main' ? 'badge--amber' : 'badge--cyan'}">${type === 'main' ? 'Основное' : 'Побочное'}</span>
          ${q.region ? `<span class="badge badge--muted">${esc(this._regionName(q.region))}</span>` : ''}
        </div>
        <div class="npc-quest__title">${esc(q.title || 'Заказ')}</div>
        ${q.summary ? `<div class="npc-quest__summary">${esc(q.summary)}</div>` : ''}
        <div class="npc-quest__foot"><span class="npc-quest__state">${ico(stateIcon)}${esc(stateText)}</span>${action}</div>
      </div>`;
    }).join('')}</div>` : `<div class="npc-quests"><div class="npc-quests__title">${ico('journal', 'ico--xs')} Заказы</div><div class="npc-quests__empty">${ico('journal')}<div>Сейчас заказов нет. Загляни позже — или спроси о Зоне.</div></div></div>`;

    const left = `<div class="npc-card">
      <div class="npc-emblem">${ROLE_ICONS[name] ? ico(ROLE_ICONS[name]) : `<span class="npc-emblem__initials">${esc(this._initials(name))}</span>`}</div>
      <div class="npc-name">${esc(name)}</div>
      <div class="npc-role">${esc(role)}</div>
      ${factionName ? `<span class="npc-faction" style="--fc:${esc(factionColor)}"><i></i>${esc(factionName)}</span>` : ''}
      ${info.desc ? `<div class="npc-quote">${esc(info.desc)}</div>` : ''}
      ${info.greeting ? `<div class="npc-quote" style="border-left-color:rgba(127,231,255,.4);margin-top:9px">«${esc(info.greeting)}»</div>` : ''}
      ${servicesHtml}
    </div>`;
    const body = `<div class="npc-layout">${left}${questsHtml}</div>`;
    const head = this._head({ icon: ROLE_ICONS[name] || 'user', kicker: `СЕКТОР 17 // ${factionName || 'СТАЛКЕРЫ'}`, title: name, meta: this._headMeta() });
    return this._window({ head, body, cls: 'npc' });
  }

  _regionName(id) {
    if (!id) return '';
    try {
      const md = typeof this.game.getMapData === 'function' ? this.game.getMapData() : null;
      const r = md && Array.isArray(md.regions) ? md.regions.find((x) => x.id === id) : null;
      return r ? r.name : '';
    } catch (e) { return ''; }
  }

  _npcService(action) {
    if (!action) return;
    const npcId = this._npcId || (this.modalOpts && this.modalOpts.npcId);
    if (!npcId) return;
    this._sfx('ui_click');
    if (typeof this.game.npcAction !== 'function') { this.toast('Этот сталкер сейчас не настроен на разговор', 'warn'); return; }
    this._call('npcAction', npcId, action);
    const panelFor = { trade: 'trade', mechanic: 'mechanic', guide: 'guide', craft: 'craft' };
    if (action === 'heal') {
      this._later(() => { if (this.modalOpen && this.modalName === 'npc') this._renderPanel(false); }, 140);
      return;
    }
    if (panelFor[action]) {
      // Если root открыл панель сам — modalName уже изменился. Если нет — откроем через 90 мс.
      this._later(() => {
        if (this.modalOpen && this.modalName === 'npc') {
          this._panelStack = [];
          this.openPanel(panelFor[action], { npcId });
        }
      }, 90);
    }
  }

  _npcAccept(id) {
    if (!id) return;
    this._sfx('ui_click');
    if (typeof this.game.acceptQuest !== 'function') { this.toast('Заказы пока недоступны', 'warn'); return; }
    const res = this._call('acceptQuest', id);
    if (res && res.ok === false) {
      this.toast(res.message || 'Не удалось взять заказ', 'warn');
      return;
    }
    // root мог закрыть панель и запустить диалог; если панель ещё открыта — обновим
    this._later(() => { if (this.modalOpen && this.modalName === 'npc') this._renderPanel(false); }, 60);
  }

  /* ═══════════════════════════ МАСТЕРСКАЯ ═══════════════════════════ */

  _renderMechanicPanel() {
    let info = null;
    try { info = typeof this.game.getMechanicInfo === 'function' ? this.game.getMechanicInfo() : null; } catch (e) { info = null; }
    if (!info) info = { money: 0, items: [] };
    const money = Number(info.money) || 0;
    const items = Array.isArray(info.items) ? info.items : [];
    let npc = null;
    try { const nid = (this.modalOpts && this.modalOpts.npcId) || this._npcId; if (nid && typeof this.game.getNpcInfo === 'function') npc = this.game.getNpcInfo(nid); } catch (e) { npc = null; }
    const cards = items.length ? items.map((it) => {
      const def = itemDef(it.def, it.itemId);
      const maxL = Math.max(1, Number(it.maxLevel) || 3);
      const lvl = clamp(Number(it.level) || 0, 0, maxL);
      const maxed = lvl >= maxL;
      const cost = Number(it.cost) || 0;
      const can = !!it.canUpgrade;
      const iconName = def && def.icon ? def.icon : (it.icon || (it.kind === 'armor' ? 'armor' : 'rifle'));
      const pips = Array.from({ length: maxL }, (_, i) => `<i class="${i < lvl ? 'is-on' : ''}"></i>`).join('');
      return `<div class="mech-card ${maxed ? 'is-max' : ''}">
        <span class="mech-card__icon">${ico(iconName)}</span>
        <div class="mech-card__main">
          <div class="mech-card__head"><span class="mech-card__name">${esc(it.name || (def && def.name) || it.itemId)}</span><span class="mech-card__kind">${it.kind === 'armor' ? 'Броня' : 'Оружие'}</span>${it.equipped ? '<span class="badge badge--lime">Экипировано</span>' : ''}</div>
          <div class="level-pips">${pips}<span>${lvl} / ${maxL}</span></div>
          <div class="mech-effect">${esc(it.effectText || (it.kind === 'armor' ? 'Броня и защита от радиации растут с каждым уровнем.' : 'Урон и магазин растут, перезарядка становится быстрее.'))}</div>
        </div>
        <div class="mech-card__foot">
          ${maxed ? `<span class="mech-cost is-max">${ico('check', 'ico--xs')} Максимум</span>` : `<span class="mech-cost">${fmtMoney(cost)} ₽</span><button class="btn btn--sm ${can ? 'btn--primary' : 'btn--ghost'}" type="button" data-mech-upgrade="${esc(it.itemId)}" ${can ? '' : `disabled title="${money < cost ? 'Не хватает денег' : 'Недоступно'}"`}>${ico('mechanic', 'ico--sm')}Улучшить</button>`}
        </div>
      </div>`;
    }).join('') : this._emptyState('mechanic', 'Нечего улучшать', 'Купи оружие или броню у торговца — или найди в Зоне. Мастерская берёт только деньги, без материалов.');

    const body = `<div class="panel-scroll" data-scroll="mechanic">
      <div class="mech-top">
        <span class="mech-top__note">${ico('mechanic', 'ico--xs')} Оружие: +12% урона · +10% магазина · −8% перезарядки за уровень</span>
        <span class="trade-money">${ico('coin')}${fmtMoney(money)} ₽</span>
      </div>
      ${items.length ? `<div class="mech-grid">${cards}</div>` : cards}
      <div class="panel-note">${ico('info')}<span>Улучшения делаются у <b>Штиля</b> на «Рубеже» и у любого торговца-техника. Уровень предмета — до <b>3</b>; материалы не нужны, только деньги. Улучшения сохраняются при ремонте и переходах.</span></div>
    </div>`;
    const head = this._head({ icon: 'mechanic', kicker: `МАСТЕРСКАЯ // ${npc && npc.name ? npc.name : 'ШТИЛЬ'}`, title: 'Мастерская', meta: this._headMeta() });
    return this._window({ head, body, cls: 'mechanic' });
  }

  _mechUpgrade(itemId) {
    if (!itemId) return;
    this._sfx('ui_click');
    if (typeof this.game.upgradeItem !== 'function') { this.toast('Мастерская недоступна', 'warn'); return; }
    const res = this._call('upgradeItem', itemId);
    if (res && res.ok === false) { /* root уже показал причину */ }
    if (this.modalOpen && this.modalName === 'mechanic') this._renderPanel(false);
  }

  /* ═══════════════════════════ КРАФТ ═══════════════════════════ */

  _renderCraftPanel() {
    let info = null;
    try { info = typeof this.game.getCraftInfo === 'function' ? this.game.getCraftInfo() : null; } catch (e) { info = null; }
    const recipes = info && Array.isArray(info.recipes) ? info.recipes : [];
    const cards = recipes.length ? recipes.map((r) => {
      const resultDef = itemDef(r.result && r.result.def, r.result && r.result.id);
      const resId = r.result && r.result.id;
      const resQty = Number(r.result && r.result.qty) || 1;
      const can = !!r.canCraft;
      const needs = Array.isArray(r.needs) ? r.needs : [];
      return `<div class="recipe-card ${can ? 'is-craftable' : ''}">
        <div class="recipe-card__head">
          <span class="recipe-icon">${resultDef ? (resultDef.type === 'artifact' ? artifactSvg(resultDef) : itemIconHtml(resultDef)) : ico('craft')}</span>
          <div><div class="recipe-name">${esc(r.name || (resultDef && resultDef.name) || 'Рецепт')}</div><div class="recipe-desc">${esc(r.desc || '')}</div></div>
        </div>
        <div class="recipe-needs">${needs.map((n) => {
          const nd = itemDef(n.def, n.id);
          const nm = nd ? nd.name : n.id;
          return `<span class="need ${n.ok ? 'is-ok' : 'is-missing'}" title="${esc(nm)}: есть ${n.have != null ? n.have : '—'}, нужно ${n.qty}">${ico(n.ok ? 'check' : 'close')}${esc(nm)} <b>${n.have != null ? n.have : 0}/${n.qty}</b></span>`;
        }).join('')}</div>
        <div class="recipe-foot">
          <span class="recipe-result">${ico('craft', 'ico--xs')} На выходе: <b>${esc(resultDef ? resultDef.name : resId || '')} ×${resQty}</b></span>
          <button class="btn btn--sm ${can ? 'btn--primary' : 'btn--ghost'}" type="button" data-craft-id="${esc(r.id)}" ${can ? '' : 'disabled title="Не хватает материалов"'}>${ico('craft', 'ico--sm')}Создать</button>
        </div>
      </div>`;
    }).join('') : this._emptyState('craft', 'Рецептов нет', 'Схемы крафта появятся, когда ты найдёшь верстак.');

    const body = `<div class="panel-scroll" data-scroll="craft">
      <div class="panel-note panel-note--amber">${ico('craft')}<span><b>Верстак.</b> Собирай аптечки, бинты, антирад, энергетик и патроны из ресурсов, которые нашёл в Зоне. Крафт доступен у <b>Штиля</b> на «Рубеже» и у любого костра.</span></div>
      ${recipes.length ? `<div class="craft-grid">${cards}</div>` : cards}
      <div class="panel-note">${ico('info')}<span>Не хватает материалов? Ищи <b>ткань</b>, <b>металлолом</b>, <b>детали</b>, <b>электронику</b> и <b>полынь</b> в тайниках, на телах врагов и в аномальных полях. Полынь можно собрать в Зоне.</span></div>
    </div>`;
    const head = this._head({ icon: 'craft', kicker: 'ВЕРСТАК // КРАФТ', title: 'Крафт', meta: this._headMeta() });
    return this._window({ head, body, cls: 'craft' });
  }

  _craft(id) {
    if (!id) return;
    this._sfx('ui_click');
    if (typeof this.game.craftItem !== 'function') { this.toast('Крафт недоступен', 'warn'); return; }
    const res = this._call('craftItem', id);
    if (res && res.ok === false) { /* root уже показал причину */ }
    if (this.modalOpen && this.modalName === 'craft') this._renderPanel(false);
  }

  /* ═══════════════════════════ СХРОН ═══════════════════════════ */

  _renderStashPanel() {
    let info = null;
    try { info = typeof this.game.getStashInfo === 'function' ? this.game.getStashInfo() : null; } catch (e) { info = null; }
    if (!info) info = { stash: [], inventory: [], weight: 0, capacity: 0 };
    const stash = (Array.isArray(info.stash) ? info.stash : []).map((it) => ({ ...it, def: itemDef(it.def, it.id) })).filter((it) => it.def);
    const inv = (Array.isArray(info.inventory) ? info.inventory : []).map((it) => ({ ...it, def: itemDef(it.def, it.id) })).filter((it) => it.def);
    const canStash = (def) => !!def && def.type !== 'quest' && def.type !== 'detector' && def.stashable !== false;

    const row = (it, op) => {
      const def = it.def;
      const icon = def.type === 'artifact' ? artifactSvg(def) : itemIconHtml(def);
      const color = this._itemColor(def);
      if (op === 'stash') {
        const ok = canStash(def);
        return `<div class="stash-row">
          <span class="stash-row__icon" style="--ic:${esc(color)}">${icon}</span>
          <span class="stash-row__main"><span class="stash-row__name">${esc(def.name || it.id)}</span><span class="stash-row__meta"><b>×${it.qty}</b> · ${fmtNum(def.weight || 0)} кг${ok ? '' : ' · не кладётся'}</span></span>
          <button class="btn btn--xs ${ok ? 'btn--ghost' : 'btn--ghost'}" type="button" data-stash-op="stash" data-item-id="${esc(it.id)}" ${ok ? '' : 'disabled title="Квестовые предметы и детекторы в схрон не кладутся"'}>${ico('stash', 'ico--xs')}Положить</button>
        </div>`;
      }
      return `<div class="stash-row">
        <span class="stash-row__icon" style="--ic:${esc(color)}">${icon}</span>
        <span class="stash-row__main"><span class="stash-row__name">${esc(def.name || it.id)}</span><span class="stash-row__meta"><b>×${it.qty}</b> · ${fmtNum(def.weight || 0)} кг</span></span>
        <button class="btn btn--xs btn--cyan" type="button" data-stash-op="take" data-item-id="${esc(it.id)}">${ico('backpack', 'ico--xs')}Забрать</button>
      </div>`;
    };

    const invHtml = inv.length ? inv.map((it) => row(it, 'stash')).join('') : `<div class="stash-empty">${ico('backpack')}<div>Рюкзак пуст.</div></div>`;
    const stashHtml = stash.length ? stash.map((it) => row(it, 'take')).join('') : `<div class="stash-empty">${ico('stash')}<div>Схрон пуст. Положи сюда то, что не хочешь тащить в Зону.</div></div>`;

    const body = `<div class="stash-layout">
      <div class="stash-pane">
        <div class="stash-pane__head"><span class="stash-pane__title">${ico('backpack', 'ico--xs')} Рюкзак</span><span class="stash-pane__hint">${inv.length} поз. · ${fmtNum(info.weight || 0)} / ${fmtNum(info.capacity || 0)} кг</span></div>
        <div class="stash-list" data-scroll="stash-inv">${invHtml}</div>
      </div>
      <div class="stash-pane stash-pane--stash">
        <div class="stash-pane__head"><span class="stash-pane__title">${ico('stash', 'ico--xs')} Схрон</span><span class="stash-pane__hint">${stash.length} поз.</span></div>
        <div class="stash-list" data-scroll="stash-store">${stashHtml}</div>
      </div>
    </div>`;
    const head = this._head({ icon: 'stash', kicker: 'СХРОН // «РУБЕЖ»', title: 'Схрон', meta: this._headMeta() });
    return this._window({ head, body, cls: 'stash' });
  }

  _stashOp(op, itemId) {
    if (!itemId || !op) return;
    this._sfx('ui_click');
    const method = op === 'stash' ? 'stashItem' : 'takeStashItem';
    if (typeof this.game[method] !== 'function') { this.toast('Схрон недоступен', 'warn'); return; }
    this._call(method, itemId);
    if (this.modalOpen && this.modalName === 'stash') this._renderPanel(false);
  }

  /* ═══════════════════════════ ЛУТ ═══════════════════════════ */

  _renderLootPanel() {
    const opts = this.modalOpts || {};
    const containerId = opts.containerId;
    let info = null;
    try { info = typeof this.game.getLootInfo === 'function' ? this.game.getLootInfo(containerId) : null; } catch (e) { info = null; }
    if (!info) info = { title: 'Контейнер', items: [] };
    const items = Array.isArray(info.items) ? info.items : [];
    const rows = items.map((it, i) => {
      const def = itemDef(it.def, it.id);
      const icon = def && def.type === 'artifact' ? artifactSvg(def) : itemIconHtml(def);
      const color = def ? this._itemColor(def) : '#e7e1cf';
      return `<div class="loot-row">
        <span class="loot-row__icon" style="--ic:${esc(color)}">${icon}</span>
        <span class="loot-row__main"><span class="loot-row__name">${esc(def ? def.name : it.id)}</span><span class="loot-row__meta"><b>×${it.qty || 1}</b>${def && def.weight ? ` · ${fmtNum((def.weight || 0) * (it.qty || 1))} кг` : ''}</span></span>
        <button class="btn btn--sm btn--primary" type="button" data-loot-index="${i}">${ico('plus', 'ico--sm')}Взять</button>
      </div>`;
    }).join('');
    const body = `<div class="loot-body">
      <div class="loot-head"><div class="loot-head__kicker">${ico('backpack', 'ico--xs')} Содержимое контейнера</div><div class="loot-head__title">${esc(info.title || 'Контейнер')}</div></div>
      <div class="loot-list" data-scroll="loot-list">${items.length ? rows : `<div class="loot-empty">${ico('check')}<div><b>Здесь пусто.</b><br>Ты забрал всё, что было внутри.</div></div>`}</div>
      <div class="loot-foot">
        <span class="loot-foot__hint">${items.length ? 'Бери по одному или всё сразу' : 'Можно закрывать'}</span>
        <span class="loot-foot__actions"><button class="btn btn--sm btn--ghost" type="button" data-close>Закрыть</button>${items.length ? `<button class="btn btn--sm btn--primary" type="button" data-loot-all>${ico('backpack', 'ico--sm')}Забрать всё</button>` : ''}</span>
      </div>
    </div>`;
    const head = this._head({ icon: 'backpack', kicker: 'ЛУТ // СЕКТОР 17', title: 'Лут', meta: this._headMeta() });
    return this._window({ head, bodyClass: 'loot-body', body, cls: 'loot' });
  }

  _lootTake(index) {
    if (!Number.isFinite(index)) return;
    this._sfx('ui_click');
    if (typeof this.game.takeLootItem !== 'function') { this.toast('Лут недоступен', 'warn'); return; }
    this._call('takeLootItem', index);
    if (this.modalOpen && this.modalName === 'loot') this._renderPanel(false);
  }

  _lootTakeAll() {
    this._sfx('ui_click');
    if (typeof this.game.takeAllLoot !== 'function') { this.toast('Лут недоступен', 'warn'); return; }
    const res = this._call('takeAllLoot');
    if (res && res.ok === false) { /* root уже показал причину */ }
    if (this.modalOpen && this.modalName === 'loot') this._renderPanel(false);
  }

  /* ═══════════════════════════ КОСТЁР ═══════════════════════════ */

  _renderCampPanel() {
    let info = null;
    try { info = typeof this.game.getCampInfo === 'function' ? this.game.getCampInfo() : null; } catch (e) { info = null; }
    if (!info) info = { name: 'Костёр', canRest: true, time: '', day: 1 };
    const canRest = info.canRest !== false;
    const opts = [
      { action: 'rest', icon: 'campfire', label: 'Отдохнуть у костра', sub: canRest ? 'Здоровье до максимума · −20 радиации · +2 часа' : 'Сейчас не до сна: пережди Выброс', disabled: !canRest },
      { action: 'save', icon: 'save', label: 'Сохранить игру', sub: 'Записать прогресс в браузер' },
      { action: 'craft', icon: 'craft', label: 'Крафт', sub: 'Собрать расходники и патроны у верстака' },
    ].map((o) => `<button class="camp-opt" type="button" data-camp-action="${o.action}" ${o.disabled ? 'disabled' : ''}>
        <span class="camp-opt__icon">${ico(o.icon)}</span>
        <span class="camp-opt__text"><b>${esc(o.label)}</b><small>${esc(o.sub)}</small></span>
        ${ico('chevron-right', 'ico--sm camp-opt__arrow')}
      </button>`).join('');
    const body = `<div class="camp-body">
      <div class="camp-hero">
        <div class="camp-emblem">${ico('campfire')}</div>
        <div><div class="camp-kicker">${ico('flame', 'ico--xs')} Привал · ${info.day ? `День ${esc(info.day)}` : 'Сектор 17'}${info.time ? ` · ${esc(info.time)}` : ''}</div><div class="camp-name">${esc(info.name || 'Костёр')}</div><div class="camp-desc">У костра можно перевести дух: раны затянутся, кровь остановится, а время сдвинется на пару часов. Здесь же можно сохраниться и собрать что-нибудь полезное.</div></div>
      </div>
      <div class="camp-options">${opts}</div>
      <div class="camp-foot"><span class="camp-foot__note">${ico('check', 'ico--xs')} Отдых и сохранение доступны у любого костра</span><button class="btn btn--sm btn--ghost" type="button" data-close>Закрыть</button></div>
    </div>`;
    const head = this._head({ icon: 'campfire', kicker: 'ПРИВАЛ // СЕКТОР 17', title: 'Костёр', meta: this._headMeta() });
    return this._window({ head, body, cls: 'camp' });
  }

  _campAction(action) {
    if (!action) return;
    this._sfx('ui_click');
    if (action === 'rest') {
      if (typeof this.game.restAtCamp !== 'function') { this.toast('Отдых недоступен', 'warn'); return; }
      const res = this._call('restAtCamp');
      if (res && res.ok === false) { if (this.modalOpen && this.modalName === 'camp') this._renderPanel(false); return; }
      if (this.modalOpen && this.modalName === 'camp') this._renderPanel(false);
      return;
    }
    if (action === 'save') {
      if (typeof this.game.saveGame !== 'function') { this.toast('Сохранение недоступно', 'warn'); return; }
      this._call('saveGame', true);
      if (this.modalOpen && this.modalName === 'camp') this._renderPanel(false);
      return;
    }
    if (action === 'craft') {
      if (typeof this.game.openCraft === 'function') { this._call('openCraft'); return; }
      if (typeof this.game.npcAction === 'function') { this._call('npcAction', 'shtil', 'craft'); this._later(() => { if (this.modalOpen && this.modalName === 'camp') this.openPanel('craft', { npcId: 'shtil' }); }, 90); return; }
      this.openPanel('craft', { npcId: 'shtil' });
    }
  }

  /* ═══════════════════════════ ПРОВОДНИК ═══════════════════════════ */

  _renderGuidePanel() {
    let info = null;
    try { info = typeof this.game.getTravelOptions === 'function' ? this.game.getTravelOptions() : null; } catch (e) { info = null; }
    if (!info) info = { money: 0, destinations: [] };
    const dests = Array.isArray(info.destinations) ? info.destinations : [];
    const money = Number(info.money) || 0;
    const npcId = (this.modalOpts && this.modalOpts.npcId) || this._guideNpcId || this._npcId || null;
    let npc = null;
    try { if (npcId && typeof this.game.getNpcInfo === 'function') npc = this.game.getNpcInfo(npcId); } catch (e) { npc = null; }
    const rows = dests.length ? dests.map((d) => {
      const cost = Number(d.cost) || 0;
      const afford = money >= cost;
      const t = poiTypeMeta(d.type || 'base');
      return `<div class="guide-row ${afford ? '' : 'is-locked'}">
        <span class="guide-row__icon" style="color:${esc(t.color)}">${ico(t.icon)}</span>
        <span class="guide-row__main"><span class="guide-row__name">${esc(d.name || 'Точка')}</span><span class="guide-row__region">${esc(d.region || 'Сектор 17')}${d.distance != null ? ` · ${Math.round(d.distance)} т.` : ''}${d.type === 'camp' ? ' · костёр' : ''}</span></span>
        <span class="guide-row__cost ${afford ? '' : 'is-free'}" style="${afford ? '' : 'color:var(--alarm-hi)'}">${fmtMoney(cost)} ₽<small>${afford ? 'дорога' : 'не хватает'}</small></span>
        <button class="btn btn--sm ${afford ? 'btn--primary' : 'btn--ghost'}" type="button" data-guide-go="${esc(d.poiId)}" ${afford ? '' : 'disabled title="Не хватает денег"'}>${ico('guide', 'ico--sm')}В путь</button>
      </div>`;
    }).join('') : `<div class="guide-empty">${ico('guide')}<div style="margin-top:6px">Проводник пока не знает, куда тебя вести. Открывай новые базы и костры — и возвращайся.</div></div>`;

    const body = `<div class="panel-scroll" data-scroll="guide">
      <div class="mech-top">
        <span class="mech-top__note">${ico('guide', 'ico--xs')} Проводник знает тропы: только открытые базы и костры</span>
        <span class="trade-money">${ico('coin')}${fmtMoney(money)} ₽</span>
      </div>
      <div class="guide-list">${rows}</div>
      <div class="guide-note">${ico('info', 'ico--xs')}<span>Дорога стоит денег, а во время Выброса проводники не ходят. После перехода ты окажешься у выбранного костра или базы; время в пути не тратится.</span></div>
    </div>`;
    const head = this._head({ icon: 'guide', kicker: `ПРОВОДНИК // ${npc && npc.name ? npc.name : 'ЗОНА'}`, title: 'Проводник', meta: this._headMeta() });
    return this._window({ head, body, cls: 'guide' });
  }

  _guideGo(poiId) {
    if (!poiId) return;
    this._sfx('ui_click');
    if (typeof this.game.fastTravel !== 'function') { this.toast('Проводник недоступен', 'warn'); return; }
    const res = this._call('fastTravel', poiId);
    if (res && res.ok === false) { /* root уже показал причину */ }
    if (this.modalOpen && this.modalName === 'guide') this._renderPanel(false);
  }

  /* ═══════════════════════════ СМЕРТЬ ═══════════════════════════ */

  _statPairs(stats) {
    if (Array.isArray(stats)) {
      return stats.map((s) => {
        if (Array.isArray(s)) return [String(s[0] == null ? '' : s[0]), String(s[1] == null ? '' : s[1])];
        return [String((s && (s.label != null ? s.label : s.name)) || ''), String((s && s.value != null) ? s.value : '')];
      }).filter((p) => p[0]);
    }
    if (stats && typeof stats === 'object') return Object.entries(stats).map(([k, v]) => [String(k), String(v == null ? '' : v)]);
    return [];
  }

  _statValue(pairs, label) {
    const f = pairs.find((p) => p[0] === label);
    return f ? f[1] : '—';
  }

  _renderDeathPanel() {
    let info = null;
    try { info = typeof this.game.getDeathInfo === 'function' ? this.game.getDeathInfo() : null; } catch (e) { info = null; }
    if (!info) info = { cause: 'Зона не прощает ошибок', lostMoney: 0, timeAlive: 0, location: '', stats: [] };
    const pairs = this._statPairs(info.stats);
    let hasSave = false;
    try { hasSave = typeof this.game.hasSave === 'function' ? !!this.game.hasSave() : false; } catch (e) { hasSave = false; }
    const used = ['Время в Зоне', 'Уровень', 'Убито врагов'];
    const more = pairs.filter((p) => !used.includes(p[0])).slice(0, 8);
    const html = `<div class="death">
      <div class="death__inner">
        <div class="death__emblem">${ico('skull')}</div>
        <div class="death__kicker">Зона запомнила</div>
        <h2 class="death__title">ТЫ ПОГИБ</h2>
        <div class="death__cause">Причина: <b>${esc(info.cause || 'Зона не прощает ошибок')}</b>${info.location ? ` · ${esc(info.location)}` : ''}</div>
        <div class="death__rule"></div>
        <div class="death__stats">
          <div class="death-stat"><span class="death-stat__label">Время в Зоне</span><span class="death-stat__value">${esc(fmtDuration(info.timeAlive))}</span></div>
          <div class="death-stat"><span class="death-stat__label">Потеряно денег</span><span class="death-stat__value is-alarm">−${fmtMoney(info.lostMoney || 0)} ₽</span></div>
          <div class="death-stat"><span class="death-stat__label">Уровень</span><span class="death-stat__value">${esc(this._statValue(pairs, 'Уровень'))}</span></div>
          <div class="death-stat"><span class="death-stat__label">Убито врагов</span><span class="death-stat__value">${esc(this._statValue(pairs, 'Убито врагов'))}</span></div>
        </div>
        ${more.length ? `<div class="death__stats-more">${more.map(([k, v]) => `<span>${esc(k)}: <b>${esc(v)}</b></span>`).join('')}</div>` : ''}
        <div class="death__quote">«Зона не прощает. <b>Она запоминает.</b>»<br>Очнуться у костра — потерять 20% денег и забыть последние минуты.</div>
        <div class="death__actions">
          <button class="btn btn--primary" type="button" data-death-action="respawn">${ico('campfire')}Очнуться у последнего костра</button>
          <button class="btn btn--ghost" type="button" data-death-action="load" ${hasSave ? '' : 'disabled title="Сохранений нет"'}>${ico('load')}Загрузить сохранение</button>
          <button class="btn btn--ghost" type="button" data-death-action="title">${ico('exit')}В главное меню</button>
        </div>
      </div>
    </div>`;
    return html;
  }

  _deathAction(action) {
    if (!action) return;
    this._sfx('ui_click');
    if (action === 'respawn') {
      if (typeof this.game.respawn !== 'function') { this.toast('Возрождение недоступно', 'warn'); return; }
      this._call('respawn');
      if (this.modalOpen && this.modalName === 'death') {
        this._forceCloseModal();
        this.showHUD(true);
      }
      return;
    }
    if (action === 'load') {
      let has = false;
      try { has = typeof this.game.hasSave === 'function' ? !!this.game.hasSave() : false; } catch (e) { has = false; }
      if (!has) { this.toast('Сохранений нет', 'warn'); return; }
      this._confirm({
        icon: 'load',
        title: 'Загрузить сохранение?',
        text: 'Текущий спуск будет потерян. Ты вернёшься к последнему сохранению — со здоровьем и деньгами на тот момент.',
        ok: 'Загрузить',
        cancel: 'Остаться',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        if (typeof this.game.loadGame !== 'function') { this.toast('Загрузка недоступна', 'warn'); return; }
        const res = this._call('loadGame');
        if (res === false) { this.toast('Не удалось загрузить сохранение', 'danger'); return; }
        if (this.modalOpen && this.modalName === 'death') this._forceCloseModal();
      });
      return;
    }
    if (action === 'title') {
      this._confirm({
        icon: 'exit',
        title: 'Выйти в главное меню?',
        text: 'Несохранённый прогресс с последнего сохранения будет потерян. Ты сможешь загрузить последнее сохранение из меню.',
        ok: 'Выйти в меню',
        cancel: 'Остаться',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        this._forceCloseModal();
        this._call('returnToTitle');
      });
    }
  }

  /* ═══════════════════════════ КОНЦОВКА ═══════════════════════════ */

  _endingMeta(id) {
    return ({
      silence: { roman: 'I', accent: '#7fe7ff', icon: 'emission', label: 'Тишина' },
      seal: { roman: 'II', accent: '#f2ad55', icon: 'shield', label: 'Печать' },
      echo: { roman: 'III', accent: '#b9e05a', icon: 'logo', label: 'Голос' },
    })[id] || { roman: 'I', accent: '#f2ad55', icon: 'logo', label: 'Финал' };
  }

  _renderEndingPanel() {
    let info = null;
    try { info = typeof this.game.getEndingInfo === 'function' ? this.game.getEndingInfo() : null; } catch (e) { info = null; }
    if (!info) info = { ending: 'silence', title: 'Тишина', tagline: '', paragraphs: [], epilogue: '', stats: [], shareText: '' };
    this._endingInfo = info;
    const ending = info.ending || 'silence';
    const em = this._endingMeta(ending);
    const paragraphs = Array.isArray(info.paragraphs) ? info.paragraphs : [];
    const pairs = this._statPairs(info.stats).slice(0, 10);
    const shareText = info.shareText || '';
    const html = `<div class="ending" data-ending="${esc(ending)}" style="--ea:${em.accent}">
      <div class="ending__inner">
        <div class="ending__main">
          <div class="ending__kicker">${ico('logo', 'ico--xs')} Финал · Концовка ${em.roman} · ${esc(info.title || em.label)}</div>
          <h2 class="ending__title">${esc(info.title || em.label)}</h2>
          ${info.tagline ? `<div class="ending__tagline">${esc(info.tagline)}</div>` : ''}
          <div class="ending__rule"></div>
          <div class="ending__text">${paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}${info.epilogue ? `<p><em>${esc(info.epilogue)}</em></p>` : ''}</div>
          <div class="ending__actions">
            <button class="btn btn--primary" type="button" data-ending-action="continue">${ico('play')}Продолжить в Зоне</button>
            <button class="btn btn--ghost" type="button" data-ending-action="share" ${shareText ? '' : 'disabled'}>${ico('share')}Поделиться</button>
            <button class="btn btn--ghost" type="button" data-ending-action="title">${ico('exit')}В главное меню</button>
          </div>
          <div class="ending__share-note">${ico('info', 'ico--xs')} «Продолжить в Зоне» вернёт тебя в открытый мир после финала: можно добить заказы и найти то, что не нашёл.</div>
        </div>
        <aside class="ending__aside">
          <div class="ending__emblem">${ico(em.icon)}<span class="ending__stamp">${esc(info.title || em.label)} · Сектор 17</span></div>
          <div class="ending__stats-card">
            <div class="ending__stats-title">${ico('records', 'ico--xs')} Итоги спуска</div>
            <div class="ending__stats">${pairs.length ? pairs.map(([k, v]) => `<div class="ending__stat"><span class="ending__stat__label">${esc(k)}</span><span class="ending__stat__value">${esc(v)}</span></div>`).join('') : '<div class="ending__stat"><span class="ending__stat__label">Итоги</span><span class="ending__stat__value">—</span></div>'}</div>
          </div>
          <div class="ending__codex">${ico('codex', 'ico--sm')}<span>Финал сохранён в <b>Рекордах</b>. Спасибо, что дошёл до Эха.</span></div>
        </aside>
      </div>
    </div>`;
    return html;
  }

  _endingAction(action) {
    if (!action) return;
    this._sfx('ui_click');
    if (action === 'continue') {
      if (typeof this.game.continueAfterEnding !== 'function') { this.toast('Продолжение недоступно', 'warn'); return; }
      this._call('continueAfterEnding');
      if (this.modalOpen && this.modalName === 'ending') { this._forceCloseModal(); this.showHUD(true); }
      return;
    }
    if (action === 'share') {
      const text = (this._endingInfo && this._endingInfo.shareText) || (() => { try { return this.game.getShareText ? this.game.getShareText() : ''; } catch (e) { return ''; } })();
      this._copy(text);
      return;
    }
    if (action === 'title') {
      this._confirm({
        icon: 'exit',
        title: 'В главное меню?',
        text: 'Финал сохранён. Ты сможешь вернуться в Сектор 17 с последнего сохранения или начать новый спуск.',
        ok: 'В меню',
        cancel: 'Остаться',
      }).then((ok) => {
        if (!ok) return;
        this._forceCloseModal();
        this._call('returnToTitle');
      });
    }
  }

  /* ═══════════════════════════ КЛАВИАТУРА ═══════════════════════════ */

  _handleKeyDown(e) {
    if (!e || e.isComposing) return;
    // Режим переназначения клавиши: перехватываем ввод раньше confirm/intro/dialogue/modal/title.
    if (this.rebinding) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this._handleRebindKey(e);
      return;
    }
    if (!this._shiftHeld && e.key === 'Shift') this._shiftHeld = true;
    const key = e.key;
    const code = e.code;
    const targetIsButton = !!(e.target && e.target.closest && e.target.closest('button'));

    if (this.confirmOpen) {
      if (key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this._finishConfirm(false); return; }
      if (key === 'Enter' && !targetIsButton) { e.preventDefault(); e.stopImmediatePropagation(); this._finishConfirm(true); return; }
      return;
    }
    if (this.introOpen) {
      if (key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this._introSkip(); return; }
      if (key === 'Enter' || code === 'Space' || key === ' ' || code === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); this._introNext(); return; }
      return;
    }
    if (this.dialogueOpen) {
      if (/^[1-9]$/.test(key)) { e.preventDefault(); e.stopImmediatePropagation(); this._dialoguePick(Number(key) - 1); return; }
      if (key === 'Enter' || code === 'Space' || key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); this._dialogueAdvance(); return; }
      if (key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this._dialogueEscape(); return; }
      return;
    }
    if (this.modalOpen) {
      if (key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.closePanel(); return; }
      if (PDA_IDS.has(this.modalName) && PDA_KEYS[code]) { e.preventDefault(); e.stopImmediatePropagation(); this._switchPdaTab(PDA_KEYS[code]); return; }
      return;
    }
    if (this.titleOpen) {
      if ((key === 'Enter' || code === 'Space') && !targetIsButton) {
        e.preventDefault();
        if (this._titleHasSave) this._titleContinue(); else this._titleNewGame();
      }
      return;
    }
  }

  _onKeyUpHandler(e) {
    if (e && e.key === 'Shift') this._shiftHeld = false;
    if (e && e.key === 'Escape' && !this.modalOpen && !this.dialogueOpen && !this.introOpen && !this.confirmOpen && !this.titleOpen) this._releaseTouch();
  }

  /* ═══════════════════════════ ЗАВЕРШЕНИЕ ═══════════════════════════ */

  destroy() {
    this._destroyed = true;
    this.rebinding = null;
    for (const id of this._timers) { try { clearTimeout(id); clearInterval(id); } catch (e) { /* ignore */ } }
    this._timers.clear();
    try { window.removeEventListener('keydown', this._onKeyDown, true); } catch (e) { /* ignore */ }
    try { window.removeEventListener('keyup', this._onKeyUp, true); } catch (e) { /* ignore */ }
    try { window.removeEventListener('mousedown', this._onMouseDownCapture, true); } catch (e) { /* ignore */ }
    try { window.removeEventListener('contextmenu', this._onContextMenuCapture, true); } catch (e) { /* ignore */ }
    try { window.removeEventListener('click', this._onClickCapture, true); } catch (e) { /* ignore */ }
    try { window.removeEventListener('resize', this._onResize); } catch (e) { /* ignore */ }
    try { window.removeEventListener('blur', this._onBlur); } catch (e) { /* ignore */ }
    try { document.removeEventListener('visibilitychange', this._onVis); } catch (e) { /* ignore */ }
    try { this._stopTitleScene(); this._titleScene?.destroy?.(); } catch (e) { /* ignore */ }
    this._titleScene = null;
    this._releaseTouch();
    for (const el of [this.el.intro, this.el.dialogue, this.el.modal, this.el.confirmLayer]) { if (el) el.hidden = true; }
    if (this.el.toastRoot) this.el.toastRoot.innerHTML = '';
    this.modalOpen = false; this.dialogueOpen = false; this.introOpen = false; this.confirmOpen = false; this.titleOpen = false;
    this._confirmResolve = null;
    this._dialogue = null;
    this._intro = null;
  }
}
