# -*- coding: utf-8 -*-
import json, io, os, re

base = os.path.dirname(os.path.abspath(__file__))
profiles = json.load(io.open(os.path.join(base, 'species_parsed.json'), encoding='utf-8'))

META = {
    1: dict(id='perch', fullName='Речной окунь', group='predator', art='perch', status='common', planner=True,
            tagline='Первый друг зимнего рыбака и вечный спорщик: то у травы, то на глубине.',
            caution=''),
    2: dict(id='pike', fullName='Обыкновенная щука', group='predator', art='pike', status='common', planner=True,
            tagline='Хищница травяных окон и коряжников. Осенью — главная цель спиннингиста.',
            caution=''),
    3: dict(id='zander', fullName='Обыкновенный судак', group='predator', art='zander', status='common', planner=True,
            tagline='Сумеречный охотник глубин. Там, где русловая бровка, — там и судак.',
            caution=''),
    4: dict(id='bream', fullName='Лещ', group='cyprinid', art='bream', status='common', planner=True,
            tagline='Король фидера и ночной рыбалки на водохранилище.',
            caution=''),
    5: dict(id='roach', fullName='Плотва (чебак, сорога)', group='cyprinid', art='roach', status='common', planner=True,
            tagline='Чебак, сорога, вечная спутница зимней лунки и летнего поплавка.',
            caution=''),
    6: dict(id='crucian', fullName='Карась серебряный', group='cyprinid', art='crucian', status='common', planner=True,
            tagline='Тёплый пруд, окно в камыше и поплавок, дрогнувший на рассвете.',
            caution=''),
    7: dict(id='crucian_gold', fullName='Карась золотой', group='cyprinid', art='crucian', variant='gold', status='common', planner=True,
            tagline='Золотой отшельник заросших водоёмов. Вкуснее серебряного — но найти труднее.',
            caution=''),
    8: dict(id='ide', fullName='Язь', group='cyprinid', art='ide', status='common', planner=True,
            tagline='Осторожный красавец ям и устьев. Весной — на майского жука, осенью — на глубине.',
            caution=''),
    9: dict(id='chub', fullName='Голавль', group='cyprinid', art='chub', status='common', planner=True,
            tagline='Речной боец перекатов и коряг. Любит струю, тень и точный заброс.',
            caution='Голавль обычен на западном склоне — прежде всего на Чусовой и Уфе.'),
    10: dict(id='tench', fullName='Линь', group='cyprinid', art='tench', status='common', planner=True,
             tagline='Жирный, нежный, осторожный. Летний трофей в окне среди кувшинок.',
             caution=''),
    11: dict(id='burbot', fullName='Налим', group='benthic', art='burbot', status='common', planner=True,
             tagline='Ночной уральский деликатес. Просыпается, когда вода остывает.',
             caution=''),
    12: dict(id='ruffe', fullName='Обыкновенный ёрш', group='benthic', art='ruffe', status='common', planner=True,
             tagline='Маленький, колючий и невероятно ароматный. Главный герой ёршевой ухи.',
             caution=''),
    13: dict(id='catfish', fullName='Обыкновенный сом', group='predator', art='catfish', status='rare', planner=False,
             tagline='Редкий гигант тёплого Рефтинского водохранилища. Ночной, сильный, осторожный.',
             caution='Редкий вид: достоверно известна локальная популяция в Рефтинском вдхр. с особым режимом рыбхоза.'),
    14: dict(id='grayling', fullName='Хариус: сибирский и европейский', latin='Thymallus arcticus / Thymallus thymallus', group='salmonid', art='grayling', status='restricted', planner=False,
             tagline='Живой драгоценный камень чистых рек. Сибирский — можно, европейский — нельзя.',
             caution='Европейский хариус запрещён круглый год. Сибирский разрешён только там, где это установлено, с нормами и запретом 20.10–15.11.'),
    15: dict(id='taimen', fullName='Обыкновенный таймень', group='salmonid', art='taimen', status='redbook', planner=False,
             tagline='Краснокнижный хозяин уральских рек. Не добыча: только память о встрече.',
             caution='Вылов запрещён круглогодично. Не целенаправленно ловить; при случайной поимке — быстро отпустить.'),
    16: dict(id='whitefish', fullName='Сиг (чудской)', group='whitefish', art='whitefish', status='introduced', planner=True,
             tagline='Таватуйский деликатес с нежным мясом. Требует терпения, лодки и разрешённого места.',
             caution='В Таватуе сиг запрещён с 20 сентября по 20 ноября. Минимальный размер — 40 см.'),
    17: dict(id='peled', fullName='Пелядь (сырок)', group='whitefish', art='peled', status='introduced', planner=True,
             tagline='Сырок из холодных сиговых озёр. Нежный вкус, но только в разрешённых водоёмах.',
             caution='Естественных популяций в области нет: только озёра Сунгуль и Червяное и режим хозяйства. Минимум 26 см.'),
    18: dict(id='vendace', fullName='Рипус / европейская ряпушка', group='whitefish', art='vendace', status='introduced', planner=True,
             tagline='Стайная северная рыбка: рипус любит глубину, а копчёный — заслуженно ценится.',
             caution='Минимум 21 см. В Нижне-Качканарском вдхр. запрет с 15 октября по 10 декабря.'),
    19: dict(id='trout', fullName='Форель: ручьевая и радужная', latin='Salmo trutta / Oncorhynchus mykiss', group='salmonid', art='trout', status='redbook', planner=False,
             tagline='Ручьевая — под охраной, радужная — для платных прудов. Где и что разрешено — сначала правила.',
             caution='Ручьевая форель — в Красной книге РФ, вылов запрещён. Радужная — интродуцент, разводится на платных водоёмах по их правилам.'),
    20: dict(id='sterlet', fullName='Стерлядь', group='benthic', art='sterlet', status='redbook', planner=False,
             tagline='Царская уха и осетровый профиль. В природе — только отпускать.',
             caution='Вылов запрещён круглогодично. Только аквакультурная стерлядь из магазина или хозяйства — не из природы.'),
    21: dict(id='dace', fullName='Елец', group='cyprinid', art='dace', status='common', planner=True,
             tagline='Бойкий обитатель перекатов и живой индикатор чистой воды.',
             caution=''),
    22: dict(id='gudgeon', fullName='Пескарь', group='cyprinid', art='gudgeon', status='common', planner=True,
             tagline='Маленький обитатель песчаного дна. Отличный живец и герой летней удочки.',
             caution=''),
    23: dict(id='rotan', fullName='Ротан-головёшка', group='other', art='rotan', status='introduced', planner=True,
             tagline='Чужак из Амура, который прижился почти везде. Инвазивный, но азартный.',
             caution='Инвазивный вид. Не перевозите ротана в другие водоёмы и не используйте как живца там, где его не было.'),
    24: dict(id='bleak', fullName='Уклейка', group='cyprinid', art='bleak', status='common', planner=True,
             tagline='Серебристая стайка у поверхности. Уклейка на летнюю удочку — быстро и весело.',
             caution=''),
}

# Taste-map additions for species not present in D.taste table (app adds them to D.taste if needed).
TASTE_SPECIAL = {
    'crucian_gold': dict(taste='Нежнее и слаще серебряного, жирнее; костистое', fat=2, bones=2, methods='Жарка, запекание, уха, котлеты', note='Считается вкуснее серебряного карася; перед готовкой вымочить и удалить ил.'),
    'catfish': dict(taste='Белое, жирное мясо, костей почти нет; у крупных — запах ила', fat=3, bones=0, methods='Жарка, запекание, котлеты, копчение', note='Молодые особи 2–5 кг вкуснее гигантов.'),
    'taimen': dict(taste='Охраняемый вид — вкус не рассматриваем', fat=0, bones=0, methods='Не добывается', note='Изъятие из природы запрещено. При случайной поимке — быстро отпустить.'),
    'sterlet': dict(taste='Нежное мясо, мало костей (хрящевой скелет); только аквакультура', fat=2, bones=0, methods='Только аквакультура: уха, запекание', note='Ловить в природе запрещено.'),
    'trout': dict(taste='Нежное, малокостное мясо; у радужной — розовое', fat=2, bones=0, methods='Запекание, жарка, горячее копчение (для разрешённой рыбы)', note='Ручьевая форель под запретом; радужная — только платные пруды по их правилам.'),
    'dace': dict(taste='Тощее, костистое мясо; хорош вяленым и жареным', fat=0, bones=3, methods='Жарка, уха, горячее копчение', note='Вкусовые качества средние; ценится как живец.'),
    'gudgeon': dict(taste='Мелкий, костистый, но сладковатый', fat=1, bones=3, methods='Жарка, уха, живец', note='Хороший живец для хищника.'),
    'rotan': dict(taste='Плотное белое мясо, костей немного', fat=1, bones=1, methods='Жарка, уха, горячее копчение', note='Инвазивный вид: не распространяйте по водоёмам.'),
    'bleak': dict(taste='Очень костистая, нежная; хороша жареной целиком', fat=1, bones=3, methods='Жарка, уха, горячее копчение', note='Есть осторожно из-за мелких костей.'),
    'chub': dict(taste='Плотное белое мясо, вкусное; костей довольно много', fat=1, bones=2, methods='Жарка, запекание, уха, горячее копчение', note='Из головы получается хорошая уха.'),
    'tench': dict(taste='Очень нежное, жирное мясо; слизь и запах ила', fat=2, bones=1, methods='Жарка, запекание, горячее копчение', note='Тщательно очистить от слизи; удалить чёрную плёнку.'),
    'vendace': dict(taste='Нежное, жирное, слегка сладковатое мясо', fat=3, bones=0, methods='Горячее копчение, запекание, жарка', note='Мелкую рыбу готовят целиком; есть осторожно из-за мелких костей.'),
}

def split_baits_lures(s):
    s = s or ''
    m = re.search(r'(?:;|\.)?\s*(?:искусственные|Искусственные)\s*[—:-]?\s*', s)
    if m:
        natural = s[:m.start()].strip(' ;.')
        artificial = s[m.end():].strip(' ;.')
    else:
        natural, artificial = s.strip(' ;.'), ''
    # убрать "зимой —" не нужно: это полезная сезонная деталь
    return natural, artificial

def strip_markers(s):
    return (s or '').replace('**', '').strip()

def first_sentences(text, n=2, limit=360):
    text = strip_markers(text)
    parts = re.split(r'(?<=[.!?])\s+', text)
    out = ' '.join(parts[:n]).strip()
    if len(out) > limit:
        cut = out[:limit]
        k = cut.rfind('. ')
        out = (cut[:k+1] if k > 160 else cut.rstrip() + '…')
    return out

out = []
for p in profiles:
    m = META[p['num']]
    b = p['bullets']
    label_map = {k: v for k, v in b.items()}
    def get(*names):
        for nm in names:
            for k, v in label_map.items():
                if k.startswith(nm):
                    return v
        return ''
    dist = get('Распространение')
    where_summer = get('Где искать летом')
    where_winter = get('Где искать зимой')
    best_time = get('Лучшие часы')
    baits_raw = get('Наживки и приманки')
    tackle = get('Снасти и монтажи')
    tactics_summer = get('Тактика летом')
    tactics_winter = get('Тактика зимой')
    taste_text = get('Вкус и кулинария')
    handling = get('Обработка и паразитарные')
    limit = get('Ограничения')
    natural, artificial = split_baits_lures(baits_raw)
    # intro: first 1–2 facts from distribution, or summer where
    intro_src = dist if dist else where_summer
    intro = first_sentences(intro_src, 2, 330)
    family = p['meta'].get('family', '').rstrip('.').strip()
    item = {
        'id': m['id'],
        'name': p['name'].split(':')[0].strip() if p['num'] == 14 else p['name'].split(' (')[0].strip() if p['num'] == 5 else ('Карась серебряный' if p['num'] == 6 else 'Карась золотой' if p['num'] == 7 else 'Обыкновенный ёрш' if p['num'] == 12 else 'Обыкновенный сом' if p['num'] == 13 else 'Обыкновенный таймень' if p['num'] == 15 else 'Форель' if p['num'] == 19 else 'Елец' if p['num'] == 21 else 'Пескарь' if p['num'] == 22 else 'Ротан-головёшка' if p['num'] == 23 else p['name']),
        'fullName': m['fullName'],
        'latin': m.get('latin') or p['latin'],
        'family': family,
        'group': m['group'],
        'art': m['art'],
        'status': m['status'],
        'statusNote': p['meta'].get('status', ''),
        'tagline': m['tagline'],
        'intro': intro,
        'distribution': dist,
        'where': {'winter': where_winter, 'summer': where_summer},
        'bestTime': best_time,
        'baits': natural,
        'lures': artificial,
        'tackle': tackle,
        'tactics': {'winter': tactics_winter, 'summer': tactics_summer},
        'cuisineText': taste_text,
        'handling': handling,
        'limit': limit,
        'caution': m.get('caution', ''),
        'protected': m['status'] in ('redbook', 'restricted'),
        'planner': m['planner'],
        'months': p.get('months') or [],
    }
    if m.get('variant'):
        item['variant'] = m['variant']
    out.append(item)

# Special short names: override gracefully (ensure nice labels)
NAME_OVERRIDES = {
    'perch': 'Окунь', 'pike': 'Щука', 'zander': 'Судак', 'bream': 'Лещ', 'roach': 'Плотва',
    'crucian': 'Карась серебряный', 'crucian_gold': 'Карась золотой', 'ide': 'Язь', 'chub': 'Голавль',
    'tench': 'Линь', 'burbot': 'Налим', 'ruffe': 'Ёрш', 'catfish': 'Сом', 'grayling': 'Хариус',
    'taimen': 'Таймень', 'whitefish': 'Сиг', 'peled': 'Пелядь', 'vendace': 'Рипус',
    'trout': 'Форель', 'sterlet': 'Стерлядь', 'dace': 'Елец', 'gudgeon': 'Пескарь',
    'rotan': 'Ротан', 'bleak': 'Уклейка'
}
for it in out:
    it['name'] = NAME_OVERRIDES[it['id']]
    if it['id'] == 'taimen':
        it['intro'] = 'Краснокнижный вид: вылов запрещён круглогодично. Любоваться этой рыбой можно только в природе — без удочки.'
        it['where']['summer'] = 'Не объект лова. В Свердловской области обитает в горных притоках Сосьвы и Лозьвы, в чистых быстрых реках с ямами под перекатами. Целенаправленно искать и облавливать запрещено.'
        it['where']['winter'] = 'Не объект лова. Зимует в глубоких ямах; не искать и не облавливать. При случайной поимке — как можно быстрее освободить рыбу в воде.'
        it['bestTime'] = 'Не применимо: вид под запретом.'
        it['baits'] = 'Не применяются: вид запрещён. При случайной поимке не используйте крупные приманки в местах вероятного обитания тайменя.'
        it['lures'] = 'Не применяются.'
        it['tackle'] = 'Не применять. При случайной поимке: поддержать рыбу в воде, снять крючок плоскогубцами или отрезать поводок, не тащить на берег за жабры, не держать вертикально; отпустить.'
        it['tactics']['summer'] = 'Целенаправленная ловля тайменя в Свердловской области — нарушение. В карточке только предупреждение и правила выпуска.'
        it['tactics']['winter'] = 'Зимой не искать и не облавливать. При случайной поимке — минимум манипуляций и быстрый выпуск.'
        it['cuisineText'] = 'Не рассматривается: охраняемый вид, изъятие из природы запрещено.'
    if it['id'] == 'sterlet':
        it['intro'] = 'Редкий охраняемый вид, вылов в Свердловской области запрещён круглогодично. В гастрономии допустима только аквакультурная стерлядь.'
        it['where']['summer'] = 'Не объект лова. Речная придонная рыба: глубокие участки с быстрым течением, песчано-галечное дно; в области крайне редка (Тура, Тавда). Ловить запрещено.'
        it['where']['winter'] = 'Не объект лова. Зимует в глубоких ямах; не облавливать. При случайном зацепе — освободить рыбу в воде.'
        it['bestTime'] = 'Не применимо: вид под запретом. Справочно: активна ночью, нерест весной.'
        it['baits'] = 'Не применяются: вид запрещён.'
        it['lures'] = 'Не применяются.'
        it['tackle'] = 'Не применять. При случайном зацепе — не поднимать за жабры или хвост, освободить в воде.'
        it['tactics']['summer'] = 'Не целить. Избегайте донных снастей на песчано-галечных участках быстрых рек в тёмное время суток в местах возможного обитания стерляди.'
        it['tactics']['winter'] = 'Не искать и не облавливать. При случайной поимке — отпустить.'
        it['cuisineText'] = 'Справочно: ценится за нежное мясо и наваристую уху, но в природе ловить запрещено. Только аквакультурная стерлядь из магазина или хозяйства.'
    if it['id'] == 'grayling':
        it['intro'] = 'На Среднем Урале два вида: сибирский хариус (восточный склон, в основном север) и европейский (притоки Уфы и Чусовой). Европейский запрещён круглый год и внесён в Красную книгу РФ; сибирский разрешён только там, где это установлено, с нормами и осенним запретом.'
        it['where']['summer'] = it['where']['summer'].replace('европейский — в притоках Уфы и Чусовой', 'европейский — в притоках Уфы и Чусовой (ловить запрещено)')

# Дополнительная карточка: карп встречается в списках рыбы водоёмов и в рецептах,
# хотя в исследовательской выборке 24 карточек его не было.
out.append({
    'id': 'carp', 'name': 'Карп', 'fullName': 'Карп (сазан культурный)',
    'latin': 'Cyprinus carpio', 'family': 'Карповые (Cyprinidae)', 'group': 'cyprinid',
    'art': 'carp', 'status': 'introduced',
    'statusNote': 'интродуцент и объект аквакультуры; разводится в прудах и водохранилищах, встречается локально',
    'tagline': 'Плотный, сильный и осторожный. Тёплая вода, прикормленная точка и терпение.',
    'intro': 'Карп — теплолюбивый карповый вид, который разводят в прудах и водохранилищах и выпускают в некоторые водоёмы Свердловской области. Встречается локально; статус и правила ловли зависят от конкретного водоёма.',
    'distribution': 'В Свердловской области карп встречается прежде всего как объект аквакультуры и зарыбления — в отдельных прудах и водохранилищах. Он не образует повсеместных естественных популяций, поэтому перед ловлей уточняйте статус водоёма и правила хозяйства.',
    'where': {
        'winter': 'Зимой карп почти не ловится: держится в глубоких ямах и впадает в оцепенение. Целенаправленная ловля со льда возможна лишь в оттепель на глубоких участках — шансы низкие.',
        'summer': 'Тёплые заливы, илистые участки, окна среди растительности, прикормленные точки; глубина 1,5–4 м. Летом выходит на мелководье утром и вечером, в жару — к родникам и в тень.'
    },
    'bestTime': 'Рассвет и вечер; тёплая устойчивая погода, слабый ветер; после дождя. В жару — ночь и раннее утро.',
    'baits': 'Кукуруза, горох, перловка, тесто, червь, опарыш, карповые бойлы и пеллетс; прикормка с кукурузой, горохом и жмыхом.',
    'lures': 'Искусственные приманки — редко; микроджиг и «мандула» как эксперимент.',
    'tackle': 'Поплавочная удочка, фидер/пикер с кормушкой и волосяной оснасткой, карповая снасть; леска 0,20–0,30 мм, крючки №6–10, подсачек.',
    'tactics': {
        'winter': 'Нецелевой вид со льда. В оттепель — поплавок или мормышка у дна на глубоком участке; лучше ждать открытой воды.',
        'summer': 'Найдите прикормленную точку или бровку, стартовый закорм кукурузой и пеллетсом, затем ловля на кукурузу или бойл. Карп осторожен: тишина, маскировка, ослабленный фрикцион. После поклёвки — не форсировать.'
    },
    'cuisineText': 'Мясо плотное, жирное, сладковатое, костистое; хорош запечённый, жареный, в ухе и на гриле. Перед готовкой удалить тёмную плёнку.',
    'handling': 'Очистить от чешуи и слизи, удалить жабры, внутренности и тёмную плёнку; только термообработка, сырым не есть. Карповые могут быть носителями описторхиса.',
    'limit': 'В Свердловской области карп (сазан) входит в группу «сазан, карп»: минимальный размер 30 см. Вместе с судаком, щукой, налимом, лещом и язем — 5 кг в сутки; общий предел — 10 кг. Ловить только там, где разрешено; уточняйте статус водоёма и режим хозяйства.',
    'caution': 'В основном разводится в прудах и водохранилищах. Ловить только там, где разрешено; уточняйте статус водоёма.',
    'protected': False, 'planner': True,
    'months': [0, 0, 0, 1, 2, 3, 3, 3, 2, 1, 0, 0]
})

js = []
js.append('/* Улов — атлас рыб Свердловской области. 24 карточки (22 вида + 2 объединённые).')
js.append('   Источник фактуры: _rybak_research/species.md; нормы — приказ Минсельхоза № 646 (ред. 08.06.2026). */')
js.append('(function () {')
js.append("  'use strict';")
js.append('  const D = window.ULOV_DATA = window.ULOV_DATA || {};')
js.append('')
js.append('  D.tasteExtra = ' + json.dumps(TASTE_SPECIAL, ensure_ascii=False, indent=2) + ';')
js.append('')
js.append('  D.species = ' + json.dumps(out, ensure_ascii=False, indent=2) + ';')
js.append('')
js.append('  D.speciesIndex = {};')
js.append('  D.species.forEach(function (s) { D.speciesIndex[s.id] = s; });')
js.append('  D.groupLabels = { predator: "Хищники", cyprinid: "Карповые", salmonid: "Лососёвые", whitefish: "Сиговые", benthic: "Донные и придонные", other: "Прочие" };')
js.append('  D.statusLabels = { common: "Обычный вид", rare: "Редкий вид", restricted: "Ограничения", redbook: "Красная книга", introduced: "Интродуцент" };')
js.append('})();')
js.append('')

path = r'C:\Users\Acer\Documents\GitHub\dimono39.github.io\projects\ulov\js\data-species.js'
io.open(path, 'w', encoding='utf-8').write('\n'.join(js))
print('written', path, os.path.getsize(path))
for it in out:
    print(it['id'], '| months', len(it['months']), '| intro', len(it['intro']), '| w', len(it['where']['winter']), '| s', len(it['where']['summer']), '| limit', len(it['limit']))
