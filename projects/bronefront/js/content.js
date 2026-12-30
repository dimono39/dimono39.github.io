/*
 * БРОНЕФРОНТ — данные игры.
 * Чистые константы без побочных эффектов: их используют и симуляция, и оба рендерера, и интерфейс.
 * Координаты мира: x → вправо, y → вниз (как на штабной карте). 0° — восток, угол растёт по часовой стрелке.
 */

export const VERSION = '1.2.0';
export const SAVE_KEY = 'bronefront.save.v1';

export const ARENA = {
  width: 2400,
  height: 1800,
  margin: 58,
  playerSpawn: { x: 1200, y: 1300, angle: -Math.PI / 2 }
};

/** Точки выхода на арену. Используются для предупреждений о спавне и для выбора безопасного сектора. */
export const GATES = [
  { x: 120, y: 130, side: 'top-left' },
  { x: 1200, y: 100, side: 'top' },
  { x: 2280, y: 130, side: 'top-right' },
  { x: 110, y: 900, side: 'left' },
  { x: 2290, y: 900, side: 'right' },
  { x: 120, y: 1670, side: 'bottom-left' },
  { x: 1200, y: 1700, side: 'bottom' },
  { x: 2280, y: 1670, side: 'bottom-right' }
];

/**
 * Типы укрытий. hp: Infinity — несокрушимое; иначе укрытие можно разбить снарядами.
 * Высота нужна только 3D-сцене; footprint (w × h) — общий для симуляции и обоих рендереров.
 */
export const OBSTACLE_TYPES = {
  bunker: {
    name: 'Командный пункт',
    hp: Infinity,
    blocksLos: true,
    height: 132,
    destructible: false
  },
  container: {
    name: 'Грузовой контейнер',
    hp: 180,
    blocksLos: true,
    height: 88,
    destructible: true
  },
  barricade: {
    name: 'Бетонный барьер',
    hp: 86,
    blocksLos: true,
    height: 48,
    destructible: true
  },
  barrel: {
    name: 'Топливный бак',
    hp: 24,
    blocksLos: false,
    height: 48,
    destructible: true,
    explosive: true
  }
};

/**
 * Карта «ПЕРЕКРЁСТОК-7». Центральный КП, четыре контейнера по диагоналям,
 * бетонные барьеры и топливные баки. Между укрытиями оставлены широкие проходы.
 */
export const OBSTACLES = [
  // Несокрушимые командные пункты
  { id: 'bunker-center', type: 'bunker', x: 1200, y: 880, w: 150, h: 150 },
  { id: 'bunker-left', type: 'bunker', x: 310, y: 880, w: 120, h: 240 },
  { id: 'bunker-right', type: 'bunker', x: 2090, y: 880, w: 120, h: 240 },

  // Грузовые контейнеры (разрушаемые)
  { id: 'container-nw', type: 'container', x: 420, y: 420, w: 230, h: 104 },
  { id: 'container-ne', type: 'container', x: 1980, y: 420, w: 230, h: 104 },
  { id: 'container-sw', type: 'container', x: 400, y: 1400, w: 230, h: 104 },
  { id: 'container-se', type: 'container', x: 2000, y: 1400, w: 230, h: 104 },

  // Бетонные барьеры вокруг центрального КП
  { id: 'bar-center-n', type: 'barricade', x: 1200, y: 600, w: 170, h: 40 },
  { id: 'bar-center-s', type: 'barricade', x: 1200, y: 1160, w: 170, h: 40 },
  { id: 'bar-center-w', type: 'barricade', x: 880, y: 880, w: 40, h: 150 },
  { id: 'bar-center-e', type: 'barricade', x: 1520, y: 880, w: 40, h: 150 },

  // Диагональные барьеры
  { id: 'bar-nw', type: 'barricade', x: 760, y: 560, w: 160, h: 38 },
  { id: 'bar-ne', type: 'barricade', x: 1640, y: 560, w: 160, h: 38 },
  { id: 'bar-sw', type: 'barricade', x: 760, y: 1200, w: 160, h: 38 },
  { id: 'bar-se', type: 'barricade', x: 1640, y: 1200, w: 160, h: 38 },
  { id: 'bar-w', type: 'barricade', x: 600, y: 780, w: 38, h: 150 },
  { id: 'bar-e', type: 'barricade', x: 1800, y: 780, w: 38, h: 150 },
  { id: 'bar-w2', type: 'barricade', x: 600, y: 1010, w: 38, h: 150 },
  { id: 'bar-e2', type: 'barricade', x: 1800, y: 1010, w: 38, h: 150 },

  // Топливные баки: взрываются цепочкой и задевают всех
  { id: 'barrel-1', type: 'barrel', x: 1030, y: 470, w: 44, h: 44 },
  { id: 'barrel-2', type: 'barrel', x: 1370, y: 470, w: 44, h: 44 },
  { id: 'barrel-3', type: 'barrel', x: 700, y: 900, w: 44, h: 44 },
  { id: 'barrel-4', type: 'barrel', x: 1700, y: 900, w: 44, h: 44 },
  { id: 'barrel-5', type: 'barrel', x: 980, y: 1290, w: 44, h: 44 },
  { id: 'barrel-6', type: 'barrel', x: 1420, y: 1290, w: 44, h: 44 },
  { id: 'barrel-7', type: 'barrel', x: 600, y: 1300, w: 44, h: 44 },
  { id: 'barrel-8', type: 'barrel', x: 1800, y: 1300, w: 44, h: 44 }
];

/** Игровые машины. Числа — боевые ТТХ; визуал и силуэт строятся рендерерами по id. */
export const TANKS = {
  strela: {
    id: 'strela',
    name: 'СТРЕЛА',
    latin: 'STRELA',
    role: 'СРЕДНИЙ ТАНК',
    index: '01',
    tagline: 'Золотая середина.',
    desc: 'Ровный характер без слабых мест. Успевает и ударить, и уйти.',
    maxHp: 100,
    speed: 220,
    damage: 25,
    reload: 0.68,
    shellSpeed: 980,
    splash: 82,
    radius: 27,
    turretRate: 18,
    tankTurnRate: 3.0,
    stats: { armor: 3, firepower: 3, speed: 3 }
  },
  bastion: {
    id: 'bastion',
    name: 'БАСТИОН',
    latin: 'BASTION',
    role: 'ТЯЖЁЛЫЙ ТАНК',
    index: '02',
    tagline: 'Держит удар.',
    desc: 'Толстая броня и тяжёлый снаряд. Медлителен, но прощает ошибки.',
    maxHp: 170,
    speed: 166,
    damage: 36,
    reload: 1.04,
    shellSpeed: 920,
    splash: 104,
    radius: 32,
    turretRate: 15,
    tankTurnRate: 2.35,
    stats: { armor: 5, firepower: 5, speed: 2 }
  },
  osa: {
    id: 'osa',
    name: 'ОСА',
    latin: 'OSA',
    role: 'ЛЁГКИЙ ТАНК',
    index: '03',
    tagline: 'Скорость решает.',
    desc: 'Быстрая машина с скорострельной пушкой. Не подставляйся под залп.',
    maxHp: 76,
    speed: 270,
    damage: 17,
    reload: 0.38,
    shellSpeed: 1040,
    splash: 54,
    radius: 23,
    turretRate: 21,
    tankTurnRate: 3.6,
    stats: { armor: 2, firepower: 2, speed: 5 }
  }
};

export const TANK_ORDER = ['strela', 'bastion', 'osa'];

/** Противники. hp/damage дополнительно масштабируются номером волны и сложностью. */
export const ENEMIES = {
  scout: {
    id: 'scout',
    name: 'РАЗВЕДЧИК',
    role: 'ЛЁГКИЙ',
    maxHp: 58,
    speed: 196,
    radius: 24,
    damage: 9,
    reload: 1.55,
    shellSpeed: 720,
    splash: 36,
    score: 100,
    preferredRange: 285,
    turretRate: 2.7,
    turnRate: 4.2,
    fireArc: 0.2,
    dropChance: 0.12,
    color: '#e0b25a'
  },
  line: {
    id: 'line',
    name: 'ЛИНЕЙНЫЙ',
    role: 'СРЕДНИЙ',
    maxHp: 125,
    speed: 138,
    radius: 28,
    damage: 15,
    reload: 2.1,
    shellSpeed: 650,
    splash: 58,
    score: 180,
    preferredRange: 410,
    turretRate: 2.0,
    turnRate: 3.4,
    fireArc: 0.16,
    dropChance: 0.2,
    color: '#d36b45'
  },
  heavy: {
    id: 'heavy',
    name: 'ТЯЖЁЛЫЙ',
    role: 'ТЯЖЁЛЫЙ',
    maxHp: 340,
    speed: 88,
    radius: 35,
    damage: 28,
    reload: 2.9,
    shellSpeed: 580,
    splash: 98,
    score: 380,
    preferredRange: 360,
    turretRate: 1.35,
    turnRate: 2.6,
    fireArc: 0.12,
    dropChance: 0.34,
    color: '#b44b3a'
  },
  mortar: {
    id: 'mortar',
    name: 'ГРОЗА',
    role: 'МИНОМЁТ',
    maxHp: 82,
    speed: 82,
    radius: 27,
    damage: 26,
    reload: 3.25,
    shellSpeed: 0,
    splash: 128,
    score: 240,
    preferredRange: 660,
    turretRate: 1.6,
    turnRate: 2.8,
    fireArc: 0.35,
    dropChance: 0.22,
    mortar: true,
    flightTime: 1.45,
    color: '#c78e48'
  },
  goliath: {
    id: 'goliath',
    name: 'ГОЛИАФ',
    role: 'ТЯЖЁЛЫЙ ПРОТОТИП',
    maxHp: 1100,
    speed: 60,
    radius: 52,
    damage: 22,
    reload: 1.85,
    shellSpeed: 540,
    splash: 80,
    score: 2000,
    preferredRange: 430,
    turretRate: 1.5,
    turnRate: 1.9,
    fireArc: 0.12,
    dropChance: 1,
    boss: true,
    color: '#ff5b2e'
  }
};

export const DIFFICULTY_ORDER = ['recruit', 'veteran', 'legend'];

export const DIFFICULTIES = {
  recruit: {
    id: 'recruit',
    name: 'НОВОБРАНЕЦ',
    short: 'I',
    tagline: 'Спокойный старт',
    desc: 'Враг слабее и осторожнее. Хороший выбор для первых боёв.',
    enemyHp: 0.8,
    enemyDamage: 0.72,
    enemySpeed: 0.93,
    score: 0.75
  },
  veteran: {
    id: 'veteran',
    name: 'ВЕТЕРАН',
    short: 'II',
    tagline: 'Честный бой',
    desc: 'Эталонный баланс. Таким и задумывалась арена.',
    enemyHp: 1,
    enemyDamage: 1,
    enemySpeed: 1,
    score: 1
  },
  legend: {
    id: 'legend',
    name: 'ЛЕГЕНДА',
    short: 'III',
    tagline: 'Без права на ошибку',
    desc: 'Плотнее броня, злее орудия, больше очков. Только для своих.',
    enemyHp: 1.26,
    enemyDamage: 1.36,
    enemySpeed: 1.08,
    score: 1.6
  }
};

/** Улучшения между волнами. max — максимальное число стаков. */
export const UPGRADES = {
  damage: {
    id: 'damage',
    name: 'БРОНЕБОЙНЫЙ СНАРЯД',
    short: 'Бронебойный',
    glyph: 'AP',
    tag: 'ОРУДИЕ',
    desc: '+20% к урону основного орудия.',
    max: 4
  },
  reload: {
    id: 'reload',
    name: 'АВТОМАТ ЗАРЯЖАНИЯ',
    short: 'Автомат заряжания',
    glyph: 'АЗ',
    tag: 'ОРУДИЕ',
    desc: '−12% ко времени перезарядки орудия.',
    max: 4
  },
  hull: {
    id: 'hull',
    name: 'КОМПОЗИТНАЯ БРОНЯ',
    short: 'Композитная броня',
    glyph: 'КБ',
    tag: 'КОРПУС',
    desc: '+25 к максимуму прочности и ремонт на 25.',
    max: 4
  },
  speed: {
    id: 'speed',
    name: 'ФОРСИРОВАННЫЙ ДВИГАТЕЛЬ',
    short: 'Форсированный двигатель',
    glyph: 'ФД',
    tag: 'ХОД',
    desc: '+10% к скорости хода.',
    max: 4
  },
  splash: {
    id: 'splash',
    name: 'ОСКОЛОЧНЫЙ ЗАРЯД',
    short: 'Осколочный заряд',
    glyph: 'ОЗ',
    tag: 'ОРУДИЕ',
    desc: '+22% к радиусу разлёта осколков.',
    max: 3
  },
  smoke: {
    id: 'smoke',
    name: 'ДЫМОВАЯ ЗАВЕСА',
    short: 'Дымовая завеса',
    glyph: 'ДЗ',
    tag: 'ЗАЩИТА',
    desc: '−18% к перезарядке дыма и +0,7 с к его длительности.',
    max: 3
  },
  repair: {
    id: 'repair',
    name: 'ПОЛЕВАЯ МАСТЕРСКАЯ',
    short: 'Полевая мастерская',
    glyph: 'ПМ',
    tag: 'КОРПУС',
    desc: 'Ремонт 35% прочности и +10 к максимуму.',
    max: 5
  }
};

export const UPGRADE_ORDER = ['damage', 'reload', 'hull', 'speed', 'splash', 'smoke', 'repair'];

/** Общие параметры боя. */
export const RULES = {
  bossEvery: 5,
  comboWindow: 4.5,
  comboStep: 0.2,
  comboCap: 3,
  waveBonus: 120,
  smokeCooldown: 15,
  smokeDuration: 4.8,
  smokeRadius: 170,
  smokeOffset: 74,
  shellRadius: 5,
  barrelBlastRadius: 152,
  barrelBlastDamage: 86,
  /** Взрыв бака бьёт по своим мягче: игрок получает 55% урона бака, враги — полностью. */
  barrelPlayerFactor: 0.55,
  /** Задний ход в танковом управлении: медленнее переднего. */
  tankReverseFactor: 0.7,
  enemySpawnGap: 0.82,
  enemySpawnDelay: 1.7,
  waveClearDelay: 0.7,
  pickupRadius: 26,
  pickupLifetime: 18,
  pickupMagnet: 98,
  repairAmount: 26,
  rageDuration: 8,
  rageReload: 0.62,
  rageDamage: 1.22,
  rageSpeed: 1.1
};

/**
 * Описание двух проекций. Тексты видны в меню и помогают сделать осознанный выбор.
 */
export const MODES = {
  '2d': {
    id: '2d',
    index: '01',
    code: '2D',
    name: 'ШТАБ',
    title: 'ВИД СВЕРХУ',
    subtitle: 'Тактическая карта',
    tagline: 'Читай поле целиком.',
    desc: 'Вся арена как на ладони: траектории, укрытия, вражеские залпы. Чистая тактика и точный расчёт.',
    tags: ['Тактика', 'Обзор всей арены', 'Точный прицел'],
    preview: 'assets/previews/preview-2d.webp'
  },
  '3d': {
    id: '3d',
    index: '02',
    code: '3D',
    name: 'ПОЛИГОН',
    title: 'ОТ ТРЕТЬЕГО ЛИЦА',
    subtitle: 'Полевой бой',
    tagline: 'Почувствуй вес машины.',
    desc: 'Камера за кормой, пыль из-под гусениц, свет и тени. Тот же бой — но теперь он вокруг тебя.',
    tags: ['Кинематографично', 'Камера за кормой', 'Полное погружение'],
    preview: 'assets/previews/preview-3d.webp'
  }
};

export const MODE_ORDER = ['2d', '3d'];

export const DEFAULTS = {
  mode: '3d',
  tank: 'strela',
  difficulty: 'veteran',
  settings: {
    sfx: true,
    music: true,
    shake: true,
    quality: 'high',
    controls: 'tank',
    sensitivity: 'medium'
  }
};

export const SETTINGS_LIMITS = {
  quality: ['low', 'medium', 'high'],
  controls: ['tank', 'arcade'],
  sensitivity: ['low', 'medium', 'high']
};

/** Цвета HUD, радара, частиц и общей типографики. */
export const COLORS = {
  ink: '#0d0f0c',
  inkSoft: '#151813',
  panel: '#1b1f18',
  paper: '#ece5d3',
  paperDim: '#b9b29f',
  muted: '#8a8a78',
  line: 'rgba(236, 229, 211, 0.16)',
  orange: '#ff5b2e',
  orangeDeep: '#d9401c',
  amber: '#f4b63f',
  olive: '#89905b',
  oliveDeep: '#4d5437',
  steel: '#8b9690',
  red: '#ff4636',
  heal: '#9fe17f',
  blue: '#8bc7c2'
};

/** Краткие подписи для HUD-радара и таблиц. */
export const ENEMY_ORDER = ['scout', 'line', 'heavy', 'mortar', 'goliath'];
