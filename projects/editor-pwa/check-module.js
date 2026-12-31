// ============================================================
// МОДУЛЬ «ПРОВЕРКА ЕЖЕДНЕВНОГО МЕНЮ»
// Сравнивает загруженное фактическое меню с выбранным днём типового:
// приёмы пищи, разделы, наименования блюд и выход (вес).
// Дополнительно прогоняет правила контроля качества (СанПиН).
// ============================================================

const CheckModule = (function () {
    'use strict';

    const MEAL_TYPES = ['breakfast', 'breakfast2', 'lunch', 'afternoonSnack', 'dinner', 'dinner2'];
    const MEAL_NAMES = {
        breakfast: 'Завтрак',
        breakfast2: 'Второй завтрак',
        lunch: 'Обед',
        afternoonSnack: 'Полдник',
        dinner: 'Ужин',
        dinner2: 'Второй ужин'
    };

    const state = {
        items: [],           // загруженные файлы фактических меню
        activeId: null,      // выбранный файл в списке проверки
        itemsCounter: 0,
        fileName: null,
        fileDate: null,
        actualMeals: null,   // { breakfast: [{section,name,weight,...}], ... }
        templateDayKey: null,
        result: null,
        dateSource: null,
        manualSelected: false,
        calendar: null,
        calendarApplied: false
    };

    function getActiveItem() {
        if (!state.activeId) return null;
        return state.items.find(it => it.id === state.activeId) || null;
    }

    function syncStateFromItem(item) {
        if (!item) return;
        state.fileName = item.fileName;
        state.fileDate = item.fileDate;
        state.dateSource = item.dateSource;
        state.actualMeals = item.actualMeals;
        state.templateDayKey = item.templateDayKey;
        state.manualSelected = !!item.manualSelected;
        state.calendar = item.calendar;
        state.calendarApplied = !!item.calendarApplied;
        state.result = item.result;
    }

    function persistActiveItem() {
        const item = getActiveItem();
        if (!item) return;
        item.fileName = state.fileName;
        item.fileDate = state.fileDate;
        item.dateSource = state.dateSource;
        item.actualMeals = state.actualMeals;
        item.templateDayKey = state.templateDayKey;
        item.manualSelected = !!state.manualSelected;
        item.calendar = state.calendar;
        item.calendarApplied = !!state.calendarApplied;
        item.result = state.result;
    }

    // ---------- утилиты ----------
    function norm(str) {
        return String(str === undefined || str === null ? '' : str).replace(/\u00a0/g, ' ').trim();
    }

    function toNumber(value) {
        if (typeof value === 'number') return isFinite(value) ? value : 0;
        const n = parseFloat(norm(value).replace(/\s/g, '').replace(',', '.'));
        return isFinite(n) ? n : 0;
    }

    // Разбирает значение ячейки/строки в дату (Date, «ДД.ММ.ГГГГ», «ГГГГ-ММ-ДД»)
    function parseDateValue(value) {
        if (value === undefined || value === null || value === '') return null;
        if (value instanceof Date && !isNaN(value.getTime())) {
            return new Date(value.getFullYear(), value.getMonth(), value.getDate());
        }
        const s = norm(value);
        let m = s.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/);
        if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
        m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
        return null;
    }

    function formatDate(date) {
        if (!date) return '';
        const dd = String(date.getDate()).padStart(2, '0');
        const mm = String(date.getMonth() + 1).padStart(2, '0');
        return `${dd}.${mm}.${date.getFullYear()}`;
    }

    // Годовая дата из имени файла: ГГГГ-ММ-ДД-sm.xlsx
    function dateFromFileName(fileName) {
        const m = String(fileName || '').match(/(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return null;
        return new Date(+m[1], +m[2] - 1, +m[3]);
    }

    // Приводит название раздела к единому виду
    function normalizeSection(section) {
        const s = norm(section).toLowerCase().replace(/ё/g, 'е').replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!s) return '';
        const map = {
            'гор блюдо': 'гор.блюдо', 'горячее блюдо': 'гор.блюдо', 'горячее': 'гор.блюдо',
            'гор напиток': 'гор.напиток', 'горячий напиток': 'гор.напиток',
            'хлеб': 'хлеб', 'хлеб белый': 'хлеб бел.', 'хлеб бел': 'хлеб бел.',
            'хлеб черный': 'хлеб черн.', 'хлеб черн': 'хлеб черн.',
            'фрукты': 'фрукты', 'фрукт': 'фрукты', 'свежие фрукты': 'фрукты', 'фрукт свежий': 'фрукты',
            'закуска': 'закуска', 'закуски': 'закуска',
            '1 блюдо': '1 блюдо', 'первое блюдо': '1 блюдо', '1-е блюдо': '1 блюдо', 'первое': '1 блюдо',
            '2 блюдо': '2 блюдо', 'второе блюдо': '2 блюдо', '2-е блюдо': '2 блюдо', 'второе': '2 блюдо',
            '3 блюдо': '3 блюдо', 'третье блюдо': '3 блюдо', '3-е блюдо': '3 блюдо',
            'гарнир': 'гарнир',
            'напиток': 'напиток', 'напитки': 'напиток',
            'булочное': 'булочное', 'булочные изделия': 'булочное', 'выпечка': 'булочное',
            'кисломол': 'кисломол.', 'кисломолочный напиток': 'кисломол.', 'кисломолочные продукты': 'кисломол.',
            'сладкое': 'сладкое', 'кондитерские изделия': 'сладкое'
        };
        return map[s] || s;
    }

    // Приводит название приёма пищи к ключу
    function normalizeMealName(name) {
        const s = norm(name).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
        if (!s) return null;
        if (/^(завтрак\s*2|2\s*-?\s*й?\s*завтрак|второй завтрак)/.test(s)) return 'breakfast2';
        if (/^завтрак/.test(s)) return 'breakfast';
        if (/^обед/.test(s)) return 'lunch';
        if (/^полдник/.test(s)) return 'afternoonSnack';
        if (/^(ужин\s*2|2\s*-?\s*й?\s*ужин|второй ужин)/.test(s)) return 'dinner2';
        if (/^ужин/.test(s)) return 'dinner';
        return null;
    }

    // ---------- день типового меню ----------
    function getTemplateData() {
        return window.templateMenuData || window.currentTemplateData || null;
    }

    function listTemplateDays() {
        const data = getTemplateData();
        if (!data || !data.weeks) return [];
        const list = [];
        const weeks = Object.keys(data.weeks).map(Number).sort((a, b) => a - b);
        weeks.forEach(w => {
            Object.keys(data.weeks[w] || {}).map(Number).sort((a, b) => a - b).forEach(d => {
                const dayData = data.weeks[w][d] || {};
                let dishes = 0;
                MEAL_TYPES.forEach(mt => {
                    dishes += ((dayData[mt] && dayData[mt].items) || []).filter(i => norm(i.name)).length;
                });
                list.push({ week: w, day: d, key: `${w}_${d}`, number: list.length + 1, dishes: dishes });
            });
        });
        return list;
    }

    function getTemplateDay(dayKey) {
        const data = getTemplateData();
        if (!data || !data.weeks || !dayKey) return null;
        const [w, d] = String(dayKey).split('_');
        return data.weeks[w] && data.weeks[w][d] ? data.weeks[w][d] : null;
    }

    // ---------- разбор загруженного файла ----------
    function findHeaderRow(rows) {
        for (let i = 0; i < Math.min(rows.length, 15); i++) {
            const cells = (rows[i] || []).map(c => norm(c).toLowerCase());
            const hasMeal = cells.some(c => c.includes('прием') || c.includes('приём'));
            const hasDish = cells.some(c => c.includes('блюдо'));
            if (hasMeal && hasDish) return i;
        }
        for (let i = 0; i < Math.min(rows.length, 15); i++) {
            const cells = (rows[i] || []).map(c => norm(c).toLowerCase());
            if (cells.some(c => c.includes('раздел')) && cells.some(c => c.includes('блюдо'))) return i;
        }
        return -1;
    }

    function findColumn(header, variants) {
        for (const variant of variants) {
            const idx = header.findIndex(h => h.includes(variant));
            if (idx >= 0) return idx;
        }
        return -1;
    }

    function parseWorkbook(workbook) {
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        if (!sheet) return null;
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true, blankrows: false });
        if (!rows.length) return null;

        const headerIdx = findHeaderRow(rows);
        if (headerIdx < 0) return { error: 'Не найден заголовок таблицы (Прием пищи / Раздел / Блюдо / Выход)' };

        const header = (rows[headerIdx] || []).map(c => norm(c).toLowerCase());
        const cols = {
            meal: findColumn(header, ['прием', 'приём']),
            section: findColumn(header, ['раздел']),
            recipe: findColumn(header, ['рец']),
            name: findColumn(header, ['блюдо', 'наименование']),
            weight: findColumn(header, ['выход', 'вес']),
            price: findColumn(header, ['цена', 'стоим']),
            calories: findColumn(header, ['калор', 'ккал', 'энерг']),
            proteins: findColumn(header, ['белк', 'белки']),
            fats: findColumn(header, ['жир']),
            carbs: findColumn(header, ['углевод'])
        };
        if (cols.name < 0) return { error: 'В файле не найден столбец «Блюдо»' };

        const meals = {};
        MEAL_TYPES.forEach(mt => { meals[mt] = []; });
        let currentMeal = null;
        let schoolName = '';
        let fileDate = null;
        let dateSource = null;

        // ---- дата меню: ячейка J1 (или ячейка после слова «День») ----
        const headRows = rows.slice(0, Math.min(rows.length, 6));
        outer:
        for (let i = 0; i < headRows.length; i++) {
            const row = headRows[i] || [];
            for (let j = 0; j < row.length; j++) {
                const text = norm(row[j]).toLowerCase();
                if (text === 'день' || text === 'дата') {
                    for (let k = j + 1; k < Math.min(row.length, j + 4); k++) {
                        const parsed = parseDateValue(row[k]);
                        if (parsed) { fileDate = parsed; dateSource = 'J1'; break outer; }
                    }
                }
            }
        }

        // явно J1 = 10-я колонка (индекс 9)
        if (!fileDate) {
            const j1 = parseDateValue((rows[0] || [])[9]);
            if (j1) { fileDate = j1; dateSource = 'J1'; }
        }

        // шапка файла: школа
        for (let i = 0; i < headerIdx; i++) {
            const row = rows[i] || [];
            row.forEach((cell, j) => {
                const text = norm(cell);
                if (/^школ/i.test(text) && norm(row[j + 1])) schoolName = norm(row[j + 1]);
            });
        }

        for (let i = headerIdx + 1; i < rows.length; i++) {
            const row = rows[i] || [];
            const mealCell = cols.meal >= 0 ? norm(row[cols.meal]) : '';
            if (mealCell) {
                const key = normalizeMealName(mealCell);
                if (key) currentMeal = key;
            }
            const name = norm(row[cols.name]);
            if (!name || !currentMeal) continue;

            meals[currentMeal].push({
                section: normalizeSection(cols.section >= 0 ? row[cols.section] : ''),
                sectionRaw: norm(cols.section >= 0 ? row[cols.section] : ''),
                name: name,
                weight: toNumber(row[cols.weight]),
                price: toNumber(row[cols.price]),
                calories: toNumber(row[cols.calories]),
                proteins: toNumber(row[cols.proteins]),
                fats: toNumber(row[cols.fats]),
                carbs: toNumber(row[cols.carbs]),
                recipeId: norm(cols.recipe >= 0 ? row[cols.recipe] : '')
            });
        }

        const totalDishes = MEAL_TYPES.reduce((s, mt) => s + meals[mt].length, 0);
        if (!totalDishes) return { error: 'В файле не найдено ни одного блюда' };

        return { meals, schoolName, fileDate, dateSource };
    }

    // ---------- сравнение с типовым днём ----------
    function compareWithTemplate(actualMeals, templateDay) {
        const mealResults = [];
        const stats = {
            mealsExpected: 0, mealsFound: 0, mealsFullMatch: 0,
            expected: 0, actual: 0, matched: 0, weightDiff: 0, sectionDiff: 0, missing: 0, extra: 0
        };

        MEAL_TYPES.forEach(mt => {
            const expectedItems = ((templateDay[mt] && templateDay[mt].items) || []).filter(i => norm(i.name));
            const actualItems = (actualMeals[mt] || []).slice();
            stats.actual += actualItems.length;
            if (!expectedItems.length) {
                if (actualItems.length) {
                    stats.extra += actualItems.length;
                    mealResults.push({
                        meal: mt, expected: [], actual: actualItems, rows: actualItems.map(item => ({
                            expected: null, actual: item, status: 'extra', note: 'Лишнее блюдо (нет в типовом меню)'
                        })), matched: 0, total: 0, fullMatch: false
                    });
                }
                return;
            }

            stats.mealsExpected++;
            if (actualItems.length) stats.mealsFound++;

            const used = new Set();
            const rows = [];
            let matched = 0;

            expectedItems.forEach(exp => {
                const expName = norm(exp.name);
                const expSection = normalizeSection(exp.section);
                const expWeight = toNumber(exp.weight);
                stats.expected++;

                // 1) точное совпадение: раздел + наименование + вес
                let idx = actualItems.findIndex((a, i) =>
                    !used.has(i) && a.name === expName && a.section === expSection && Math.round(a.weight) === Math.round(expWeight));
                if (idx >= 0) {
                    used.add(idx);
                    matched++;
                    stats.matched++;
                    rows.push({ expected: exp, actual: actualItems[idx], status: 'ok', note: 'Совпадает' });
                    return;
                }

                // 2) совпало наименование, но отличается вес
                idx = actualItems.findIndex((a, i) => !used.has(i) && a.name === expName && a.section === expSection);
                if (idx >= 0) {
                    used.add(idx);
                    stats.weightDiff++;
                    rows.push({
                        expected: exp, actual: actualItems[idx], status: 'weight',
                        note: `Выход ${Math.round(actualItems[idx].weight)} г вместо ${Math.round(expWeight)} г`
                    });
                    return;
                }

                // 3) совпало наименование, но другой раздел
                idx = actualItems.findIndex((a, i) => !used.has(i) && a.name === expName);
                if (idx >= 0) {
                    used.add(idx);
                    stats.sectionDiff++;
                    rows.push({
                        expected: exp, actual: actualItems[idx], status: 'section',
                        note: `Раздел «${actualItems[idx].sectionRaw || '—'}» вместо «${exp.section || '—'}»`
                    });
                    return;
                }

                // 4) блюда нет
                stats.missing++;
                rows.push({ expected: exp, actual: null, status: 'missing', note: 'Блюдо отсутствует в фактическом меню' });
            });

            actualItems.forEach((item, i) => {
                if (used.has(i)) return;
                stats.extra++;
                rows.push({ expected: null, actual: item, status: 'extra', note: 'Лишнее блюдо (нет в типовом меню)' });
            });

            const fullMatch = rows.every(r => r.status === 'ok');
            if (fullMatch) stats.mealsFullMatch++;
            mealResults.push({
                meal: mt, expected: expectedItems, actual: actualItems, rows: rows,
                matched: matched, total: expectedItems.length, fullMatch: fullMatch
            });
        });

        // Соответствие = доля строк, в которых совпали раздел, наименование И выход.
        // Лишние блюда увеличивают знаменатель, поэтому 100% возможно только при
        // полном совпадении набора блюд (раздел + блюдо + выход).
        const rowsTotal = stats.expected;
        const rowsActual = stats.actual;
        const denominator = Math.max(rowsTotal, rowsActual);
        const overall = denominator > 0 ? Math.round(stats.matched / denominator * 100) : 0;
        const mealsPart = stats.mealsExpected ? Math.round(stats.mealsFullMatch / stats.mealsExpected * 100) : 100;

        return {
            mealResults, stats, overall,
            rowsPart: overall,
            mealPart: mealsPart,
            dishPart: overall,
            rowsTotal: rowsTotal,
            rowsActual: rowsActual
        };
    }

    // ---------- правила контроля качества ----------
    function buildDayStructure(meals) {
        const day = {};
        MEAL_TYPES.forEach(mt => {
            day[mt] = { items: (meals[mt] || []).map(item => ({
                section: item.section,
                name: item.name,
                weight: item.weight,
                calories: item.calories,
                proteins: item.proteins,
                fats: item.fats,
                carbs: item.carbs,
                recipeId: item.recipeId,
                price: item.price
            })) };
        });
        return { weeks: { 1: { 1: day } } };
    }

    function runRules(meals) {
        try {
            if (typeof window.runAllRules === 'function') {
                return window.runAllRules(buildDayStructure(meals)) || [];
            }
        } catch (e) {
            console.warn('Ошибка правил:', e);
        }
        return [];
    }

    // ---------- отрисовка ----------
    function bjuRatio(meals) {
        let p = 0, f = 0, c = 0;
        MEAL_TYPES.forEach(mt => (meals[mt] || []).forEach(i => { p += i.proteins; f += i.fats; c += i.carbs; }));
        if (p <= 0) return { text: '—', p, f, c, total: p + f + c };
        return {
            text: [1, Math.round(f / p * 10) / 10, Math.round(c / p * 10) / 10].join(' : '),
            p, f, c, total: p + f + c
        };
    }

    function statusChip(ok, textOk, textBad) {
        return ok
            ? `<span class="check-meal-status" style="background:#dcfce7;color:#15803d;">✅ ${textOk}</span>`
            : `<span class="check-meal-status" style="background:#fee2e2;color:#b91c1c;">❌ ${textBad}</span>`;
    }

    // Рекомендации для достижения 100% соответствия типовому меню
    function buildRecommendations(res) {
        const recs = [];
        if (!res || !res.mealResults) return recs;
        res.mealResults.forEach(m => {
            const mealTitle = MEAL_NAMES[m.meal] || m.meal;
            m.rows.forEach(r => {
                if (r.status === 'ok') return;
                const exp = r.expected;
                const act = r.actual;
                if (r.status === 'missing' && exp) {
                    recs.push({
                        meal: m.meal,
                        kind: 'add',
                        html: `Добавьте в приём «${escapeHtml(mealTitle)}» блюдо: раздел «${escapeHtml(exp.section || '—')}», наименование «${escapeHtml(exp.name)}», выход ${Math.round(exp.weight)} г.`
                    });
                } else if (r.status === 'weight' && exp && act) {
                    recs.push({
                        meal: m.meal,
                        kind: 'weight',
                        html: `Измените выход блюда «${escapeHtml(exp.name)}» в приёме «${escapeHtml(mealTitle)}»: ${Math.round(act.weight)} г → ${Math.round(exp.weight)} г.`
                    });
                } else if (r.status === 'section' && exp && act) {
                    const actWeight = Math.round(act.weight);
                    const expWeight = Math.round(exp.weight);
                    const weightNote = actWeight !== expWeight
                        ? ` Также проверьте выход: сейчас ${actWeight} г, в типовом ${expWeight} г.`
                        : '';
                    recs.push({
                        meal: m.meal,
                        kind: 'section',
                        html: `Измените раздел блюда «${escapeHtml(exp.name)}» в приёме «${escapeHtml(mealTitle)}»: «${escapeHtml(act.sectionRaw || act.section || '—')}» → «${escapeHtml(exp.section || '—')}».${weightNote}`
                    });
                } else if (r.status === 'extra' && act) {
                    recs.push({
                        meal: m.meal,
                        kind: 'remove',
                        html: `Уберите лишнее блюдо «${escapeHtml(act.name)}» из приёма «${escapeHtml(mealTitle)}» — в типовом меню его нет.`
                    });
                }
            });
        });
        return recs;
    }

    function renderRecommendations(res, violations) {
        const el = document.getElementById('checkRecommendations');
        if (!el) return;
        const recs = buildRecommendations(res);
        const ruleCount = violations ? violations.length : 0;

        if (!recs.length) {
            el.className = 'check-recommendations done';
            el.innerHTML = `
                <h4><i class="fas fa-circle-check" style="color:#15803d;"></i> Рекомендации для 100% соответствия
                    <span class="check-reco-count">100%</span></h4>
                <p class="check-reco-intro" style="margin:0;">Типовое меню совпадает полностью — менять ничего не нужно.</p>
                ${ruleCount ? `<p class="check-reco-note"><i class="fas fa-triangle-exclamation" style="color:#d97706;"></i> При этом по правилам СанПиН есть замечания: ${ruleCount}. Они приведены в блоке «Аналитика по правилам» ниже.</p>` : ''}
            `;
            return;
        }

        const icons = { add: '➕', remove: '🗑️', weight: '⚖️', section: '📂' };
        const items = recs.map(r => `
            <li class="check-reco-item">
                <span class="check-reco-icon">${icons[r.kind] || '•'}</span>
                <span>${r.html}</span>
            </li>
        `).join('');

        el.className = 'check-recommendations';
        el.innerHTML = `
            <h4><i class="fas fa-lightbulb" style="color:#d97706;"></i> Рекомендации для 100% соответствия
                <span class="check-reco-count">осталось шагов: ${recs.length}</span></h4>
            <p class="check-reco-intro">Исправьте в фактическом меню следующие пункты — после этого соответствие типовому станет 100%.</p>
            <ul class="check-reco-list">${items}</ul>
            ${ruleCount ? `<p class="check-reco-note"><i class="fas fa-triangle-exclamation" style="color:#d97706;"></i> Дополнительно есть замечания по правилам СанПиН: ${ruleCount}. Они приведены в блоке «Аналитика по правилам» ниже.</p>` : ''}
        `;
    }

    function renderResults() {
        const res = state.result;
        if (!res) return;

        const summaryEl = document.getElementById('checkSummary');
        const mealsEl = document.getElementById('checkMeals');
        const rulesEl = document.getElementById('checkRules');

        // Панель даты/календаря и вердикт «то или не то меню»
        renderDatePanel();
        renderCalendarBanner();

        const violations = runRules(state.actualMeals);
        const s = res.stats;
        const totals = bjuRatio(state.actualMeals);
        let weight = 0, kcal = 0, price = 0;
        MEAL_TYPES.forEach(mt => (state.actualMeals[mt] || []).forEach(i => {
            weight += i.weight; kcal += i.calories; price += i.price;
        }));

        const overallColor = res.overall >= 90 ? '#15803d' : res.overall >= 60 ? '#b45309' : '#b91c1c';
        const extraNote = s.extra > 0 ? ` · лишних: ${s.extra}` : '';
        summaryEl.innerHTML = `
            <div class="check-card">
                <div class="k">Соответствие типовому</div>
                <div class="v" style="color:${overallColor};">${res.overall}%</div>
                <div class="s">строки: ${s.matched} из ${Math.max(res.rowsTotal, res.rowsActual)}${extraNote}</div>
            </div>
            <div class="check-card">
                <div class="k">Приёмы пищи</div>
                <div class="v">${s.mealsFullMatch} / ${s.mealsExpected}</div>
                <div class="s">совпали полностью · найдено: ${s.mealsFound}</div>
            </div>
            <div class="check-card">
                <div class="k">Блюда (раздел + блюдо + выход)</div>
                <div class="v">${s.matched} / ${s.expected}</div>
                <div class="s">выход ≠: ${s.weightDiff} · раздел ≠: ${s.sectionDiff} · нет: ${s.missing}${extraNote}</div>
            </div>
            <div class="check-card">
                <div class="k">День по факту</div>
                <div class="v">${Math.round(kcal)} ккал</div>
                <div class="s">${Math.round(weight)} г · ${price.toFixed(2)} ₽ · БЖУ ${totals.text}</div>
            </div>
        `;
        renderRecommendations(res, violations);

        let mealsHtml = '';
        res.mealResults.forEach(m => {
            const title = MEAL_NAMES[m.meal] || m.meal;
            const status = m.total === 0
                ? '<span class="check-meal-status" style="background:#e2e8f0;color:#475569;">нет в типовом меню</span>'
                : statusChip(m.fullMatch, 'совпадает полностью', `совпало ${m.matched} из ${m.total}`);

            let rowsHtml = '';
            m.rows.forEach(r => {
                const exp = r.expected;
                const act = r.actual;
                const markClass = r.status === 'ok' ? 'ok' : r.status === 'weight' || r.status === 'section' ? 'warn' : 'bad';
                const markText = r.status === 'ok' ? '✅' : r.status === 'weight' || r.status === 'section' ? '⚠️' : '❌';
                rowsHtml += `<tr>
                    <td>${exp ? (exp.section || '—') : '—'}</td>
                    <td>${exp ? escapeHtml(exp.name) : '—'}</td>
                    <td style="text-align:right;">${exp ? Math.round(exp.weight) : '—'}</td>
                    <td>${act ? (act.sectionRaw || act.section || '—') : '—'}</td>
                    <td>${act ? escapeHtml(act.name) : '—'}</td>
                    <td style="text-align:right;">${act ? Math.round(act.weight) : '—'}</td>
                    <td><span class="check-mark ${markClass}">${markText}</span> ${escapeHtml(r.note)}</td>
                </tr>`;
            });

            mealsHtml += `<section class="check-meal">
                <header>
                    <span class="check-meal-title">${title} <span style="font-size:0.72rem;font-weight:500;color:#94a3b8;">в типовом: ${m.total} · по факту: ${m.actual.length}</span></span>
                    ${status}
                </header>
                <table class="check-meal-table">
                    <thead>
                        <tr>
                            <th>Раздел (типовое)</th><th>Блюдо (типовое)</th><th style="text-align:right;">Выход, г</th>
                            <th>Раздел (факт)</th><th>Блюдо (факт)</th><th style="text-align:right;">Выход, г</th>
                            <th>Результат</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml || '<tr><td colspan="7" style="color:#94a3b8;font-style:italic;">Нет данных</td></tr>'}</tbody>
                </table>
            </section>`;
        });
        mealsEl.innerHTML = mealsHtml;

        if (violations.length) {
            const items = violations.slice(0, 40).map(v => {
                const meal = v.meal ? (MEAL_NAMES[v.meal] || v.meal) : 'День';
                const critical = v.code === 15;
                return `<div class="check-rule-item">
                    <span class="check-mark ${critical ? 'bad' : 'warn'}">${critical ? '❌' : '⚠️'}</span>
                    <span><strong>${meal}:</strong> ${escapeHtml(v.details || '')}</span>
                </div>`;
            }).join('');
            rulesEl.innerHTML = `<div class="check-rules">
                <h4><i class="fas fa-list-check" style="color:#0284c7;"></i> Аналитика по правилам (${violations.length})</h4>
                ${items}
                ${violations.length > 40 ? `<div class="check-rule-item" style="color:#94a3b8;">…и ещё ${violations.length - 40}</div>` : ''}
            </div>`;
        } else {
            rulesEl.innerHTML = `<div class="check-rules">
                <h4><i class="fas fa-circle-check" style="color:#15803d;"></i> Аналитика по правилам</h4>
                <div class="check-rule-item"><span class="check-mark ok">✅</span> Нарушений правил не найдено</div>
            </div>`;
        }
    }

    function escapeHtml(str) {
        return String(str === undefined || str === null ? '' : str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function escapeAttr(str) {
        return escapeHtml(str).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // ---------- состояние UI ----------
    function refreshDayList(preferredKey) {
        const select = document.getElementById('checkTemplateDay');
        if (!select) return null;
        const days = listTemplateDays();
        if (!days.length) {
            select.innerHTML = '<option value="">Типовое меню не загружено</option>';
            state.templateDayKey = null;
            return null;
        }
        const wanted = preferredKey || state.templateDayKey || select.value;
        const selected = days.some(d => d.key === wanted) ? wanted : days[0].key;
        select.innerHTML = days.map(d =>
            `<option value="${d.key}" ${d.key === selected ? 'selected' : ''}>Меню ${d.number} — Неделя ${d.week}, День ${d.day} · ${d.dishes} блюд</option>`
        ).join('');
        select.value = selected;
        if (state.activeId || !state.items.length) state.templateDayKey = selected;
        return selected;
    }

    function setFileInfo(text) {
        const el = document.getElementById('checkFileInfo');
        if (!el) return;
        if (!text) { el.style.display = 'none'; el.innerHTML = ''; return; }
        el.style.display = 'block';
        el.innerHTML = text;
    }

    function showEmpty() {
        const empty = document.getElementById('checkEmpty');
        const results = document.getElementById('checkResults');
        if (empty) empty.style.display = '';
        if (results) results.style.display = 'none';
    }

    function showResults() {
        const empty = document.getElementById('checkEmpty');
        const results = document.getElementById('checkResults');
        if (empty) empty.style.display = 'none';
        if (results) results.style.display = '';
    }

    function computeItemResult(item) {
        if (!item) return;
        if (!item.actualMeals) { item.result = null; return; }
        if (!item.templateDayKey) {
            const days = listTemplateDays();
            if (days.length) item.templateDayKey = days[0].key;
        }
        const templateDay = getTemplateDay(item.templateDayKey);
        item.result = templateDay ? compareWithTemplate(item.actualMeals, templateDay) : null;
    }

    function renderActiveFileInfo() {
        const item = getActiveItem();
        if (!item) {
            setFileInfo('');
            return;
        }
        if (item.status === 'loading') {
            setFileInfo(`<i class="fas fa-spinner fa-spin"></i> <strong>${escapeHtml(item.fileName)}</strong> — читаем…`);
            return;
        }
        if (item.status === 'error') {
            setFileInfo(`<span style="color:#b91c1c;">${escapeHtml(item.error || 'Не удалось прочитать файл')}</span>`);
            return;
        }
        if (!item.actualMeals) {
            setFileInfo('');
            return;
        }
        const totalDishes = MEAL_TYPES.reduce((s, mt) => s + (item.actualMeals[mt] || []).length, 0);
        const mealsWithItems = MEAL_TYPES.filter(mt => (item.actualMeals[mt] || []).length).length;
        const dateLabel = item.fileDate ? formatDate(item.fileDate) : 'не найдена';
        const dateSourceLabel = item.dateSource === 'J1' ? 'ячейка J1' : item.dateSource === 'name' ? 'имя файла' : '—';
        setFileInfo(`<i class="fas fa-file-excel" style="color:#15803d;"></i> <strong>${escapeHtml(item.fileName)}</strong><br>
            дата меню: <strong>${dateLabel}</strong> <span style="color:#94a3b8;">(${dateSourceLabel})</span> ·
            приёмов пищи: <strong>${mealsWithItems}</strong> · блюд: <strong>${totalDishes}</strong>
            ${item.schoolName ? `<br>школа: ${escapeHtml(item.schoolName)}` : ''}`);
    }

    function getTemplateDayLabel(key) {
        if (!key) return '—';
        const d = listTemplateDays().find(x => x.key === key);
        return d ? `Меню ${d.number} (нед. ${d.week}, дн. ${d.day})` : String(key);
    }

    function renderBatchList() {
        const el = document.getElementById('checkBatchPanel');
        if (!el) return;
        if (!state.items.length) {
            el.style.display = 'none';
            el.innerHTML = '';
            return;
        }

        const ready = state.items.filter(it => it.status === 'ready');
        const scored = ready.filter(it => it.result);
        const avg = scored.length
            ? Math.round(scored.reduce((s, it) => s + it.result.overall, 0) / scored.length)
            : null;

        const itemsHtml = state.items.map(it => {
            const active = it.id === state.activeId;
            let meta = '';
            let score = '';
            if (it.status === 'loading') {
                meta = 'Чтение файла…';
                score = '<span style="color:#94a3b8;">…</span>';
            } else if (it.status === 'error') {
                meta = it.error || 'Ошибка чтения';
                score = '<span style="color:#b91c1c;">Ошибка</span>';
            } else {
                const dateLabel = it.fileDate ? formatDate(it.fileDate) : 'дата не найдена';
                const cal = it.calendar || {};
                let assigned = '';
                if (cal.status === 'ok') assigned = ` · по календарю меню #${cal.menuNumber}`;
                else if (cal.status === 'no-menu') assigned = ' · в календаре меню не назначено';
                else if (cal.status === 'no-calendar') assigned = ' · календарь не загружен';
                else if (cal.status === 'no-day' || cal.status === 'no-month') assigned = ' · даты нет в календаре';
                meta = `${dateLabel}${assigned} · сравнение: ${getTemplateDayLabel(it.templateDayKey)}`;
                if (it.result) {
                    const v = it.result.overall;
                    const color = v >= 90 ? '#15803d' : v >= 60 ? '#b45309' : '#b91c1c';
                    score = `<span style="color:${color};">${v}%</span>`;
                } else {
                    score = '<span style="color:#94a3b8;">нет данных</span>';
                }
            }
            return `<div class="check-batch-item ${active ? 'active' : ''}" data-check-id="${it.id}" role="button" tabindex="0">
                <button type="button" class="check-batch-remove" data-check-remove="${it.id}" title="Убрать файл">&times;</button>
                <div class="check-batch-name" title="${escapeAttr(it.fileName)}"><i class="fas fa-file-excel" style="color:#15803d;"></i> ${escapeHtml(it.fileName)}</div>
                <div class="check-batch-meta">${escapeHtml(meta)}</div>
                <div class="check-batch-score">${score}</div>
            </div>`;
        }).join('');

        el.style.display = 'flex';
        el.innerHTML = `
            <div class="check-batch-head">
                <span><i class="fas fa-layer-group" style="color:#0284c7;"></i> Проверено файлов: <strong>${ready.length}</strong> из <strong>${state.items.length}</strong>${avg !== null ? ` · среднее соответствие: <strong>${avg}%</strong>` : ''}</span>
                <button type="button" id="checkClearAllBtn" class="check-batch-clear">Очистить список</button>
            </div>
            <div class="check-batch-list">${itemsHtml}</div>
        `;

        el.querySelectorAll('[data-check-id]').forEach(node => {
            node.addEventListener('click', (e) => {
                if (e.target.closest('[data-check-remove]')) return;
                activateItem(node.dataset.checkId);
            });
            node.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activateItem(node.dataset.checkId); }
            });
        });
        el.querySelectorAll('[data-check-remove]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                removeItem(btn.dataset.checkRemove);
            });
        });
        const clearBtn = el.querySelector('#checkClearAllBtn');
        if (clearBtn) clearBtn.addEventListener('click', clearAllItems);
    }

    function renderActiveView() {
        renderActiveFileInfo();
        refreshDayList(state.templateDayKey);
        if (state.result) {
            showResults();
            renderResults();
        } else {
            showEmpty();
            renderDatePanel();
            renderCalendarBanner();
        }
    }

    function activateItem(id) {
        const item = state.items.find(it => it.id === id);
        if (!item) return;
        if (state.activeId && state.activeId !== id) persistActiveItem();
        state.activeId = id;
        syncStateFromItem(item);
        renderActiveView();
        renderBatchList();
    }

    function handleItemFinished(item) {
        if (!item) return;
        if (item.id === state.activeId) {
            syncStateFromItem(item);
            renderActiveView();
        }
        renderBatchList();
    }

    function removeItem(id) {
        const idx = state.items.findIndex(it => it.id === id);
        if (idx < 0) return;
        const wasActive = state.activeId === id;
        state.items.splice(idx, 1);
        if (wasActive) {
            if (state.items.length) {
                activateItem(state.items[Math.min(idx, state.items.length - 1)].id);
            } else {
                clearAllItems();
            }
        } else {
            renderBatchList();
        }
    }

    function clearAllItems() {
        state.items = [];
        state.activeId = null;
        state.fileName = null;
        state.fileDate = null;
        state.dateSource = null;
        state.actualMeals = null;
        state.templateDayKey = null;
        state.manualSelected = false;
        state.calendar = null;
        state.calendarApplied = false;
        state.result = null;
        setFileInfo('');
        showEmpty();
        refreshDayList();
        renderDatePanel();
        renderCalendarBanner();
        renderBatchList();
    }

    function recalcAllItems() {
        if (!state.items.length) return;
        const activeBefore = getActiveItem();
        if (activeBefore) syncStateFromItem(activeBefore);
        state.items.forEach(item => {
            if (item.status !== 'ready') return;
            item.calendar = resolveCalendarByDate(item.fileDate);
            if (item.fileDate && !item.manualSelected && item.calendar.status === 'ok' && item.calendar.dayKey) {
                item.templateDayKey = item.calendar.dayKey;
                item.calendarApplied = true;
            } else if (!item.manualSelected) {
                item.calendarApplied = false;
            }
            computeItemResult(item);
        });
        const active = getActiveItem();
        if (active) {
            state.activeId = active.id;
            syncStateFromItem(active);
            renderActiveView();
        } else {
            showEmpty();
        }
        renderBatchList();
    }

    function recompute() {
        renderDatePanel();
        renderActiveFileInfo();
        if (!state.actualMeals) {
            state.result = null;
            showEmpty();
            persistActiveItem();
            renderBatchList();
            return;
        }
        const templateDay = getTemplateDay(state.templateDayKey);
        if (!templateDay) {
            state.result = null;
            showEmpty();
            persistActiveItem();
            renderBatchList();
            return;
        }
        state.result = compareWithTemplate(state.actualMeals, templateDay);
        showResults();
        renderResults();
        persistActiveItem();
        renderBatchList();
    }

    // ---------- работа с файлами ----------
    function handleFile(file) {
        return handleFiles([file]);
    }

    function handleFiles(files) {
        if (!files || !files.length) return Promise.resolve([]);
        if (typeof XLSX === 'undefined') {
            setFileInfo('<span style="color:#b91c1c;">Библиотека XLSX не загружена — проверьте интернет.</span>');
            return Promise.resolve([]);
        }

        const newItems = [];
        Array.from(files).forEach(file => {
            if (!file) return;
            const item = {
                id: 'check_' + (++state.itemsCounter) + '_' + Date.now(),
                fileName: file.name,
                fileDate: null,
                dateSource: null,
                actualMeals: null,
                templateDayKey: null,
                manualSelected: false,
                calendar: null,
                calendarApplied: false,
                result: null,
                status: 'loading',
                error: null,
                schoolName: ''
            };
            state.items.push(item);
            newItems.push({ item, file });
        });
        if (!newItems.length) return Promise.resolve([]);

        activateItem(newItems[0].item.id);
        renderBatchList();
        return Promise.all(newItems.map(entry => readCheckFile(entry.item, entry.file)));
    }

    function readCheckFile(item, file) {
        return new Promise(resolve => {
            const finish = () => {
                handleItemFinished(item);
                resolve(item);
            };
            const reader = new FileReader();
            reader.onload = function (e) {
                try {
                    const workbook = XLSX.read(new Uint8Array(e.target.result), { type: 'array', cellDates: true });
                    const parsed = parseWorkbook(workbook);
                    if (!parsed || parsed.error) {
                        item.status = 'error';
                        item.error = (parsed && parsed.error) || 'Не удалось прочитать файл';
                        finish();
                        return;
                    }
                    item.actualMeals = parsed.meals;
                    item.schoolName = parsed.schoolName || '';

                    // Дата: сначала ячейка J1/«День», затем имя файла
                    if (parsed.fileDate) {
                        item.fileDate = parsed.fileDate;
                        item.dateSource = parsed.dateSource || 'J1';
                    } else {
                        const fromName = dateFromFileName(file.name);
                        item.fileDate = fromName || null;
                        item.dateSource = fromName ? 'name' : null;
                    }

                    item.status = 'ready';
                    item.error = null;
                    applyCalendarSelection(item);
                    if (!item.templateDayKey) {
                        const days = listTemplateDays();
                        if (days.length) item.templateDayKey = days[0].key;
                    }
                    computeItemResult(item);
                    finish();
                } catch (err) {
                    console.error(err);
                    item.status = 'error';
                    item.error = 'Ошибка чтения файла: ' + (err.message || err);
                    finish();
                }
            };
            reader.onerror = function () {
                item.status = 'error';
                item.error = 'Не удалось прочитать файл';
                finish();
            };
            reader.readAsArrayBuffer(file);
        });
    }

    // ---------- календарь питания: какое меню назначено на дату ----------
    const MONTH_NAMES = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

    function resolveCalendarByDate(date) {
        if (!date) return { status: 'no-date' };
        const calModule = window.CalendarModule;
        const cal = calModule && calModule.getState ? calModule.getState() : null;
        if (!cal || !cal.calendarData || !Object.keys(cal.calendarData).length) {
            return { status: 'no-calendar' };
        }

        const monthName = MONTH_NAMES[date.getMonth()];
        const monthKey = Object.keys(cal.calendarData).find(k => String(k).toLowerCase() === monthName);
        if (!monthKey) return { status: 'no-month', dateLabel: formatDate(date) };

        const entry = (cal.calendarData[monthKey] || []).find(e => Number(e.day) === date.getDate());
        if (!entry) return { status: 'no-day', dateLabel: formatDate(date), monthKey };

        const value = entry.value;
        if (value === null || value === undefined || value === '' || Number(value) === 0) {
            return { status: 'no-menu', dateLabel: formatDate(date), monthKey, day: date.getDate() };
        }

        const menuNumber = Number(value);
        const days = listTemplateDays();
        const target = days.find(d => d.number === menuNumber) || null;

        return {
            status: 'ok',
            dateLabel: formatDate(date),
            monthKey,
            day: date.getDate(),
            menuNumber: menuNumber,
            dayKey: target ? target.key : null,
            week: target ? target.week : null,
            dayInWeek: target ? target.day : null,
            exists: !!target
        };
    }

    // Подставляет день типового меню по календарю (если он есть).
    // target может быть item или state (активный файл).
    function applyCalendarSelection(target) {
        const t = target || state;
        t.calendar = resolveCalendarByDate(t.fileDate);
        if (!t.manualSelected && t.calendar.status === 'ok' && t.calendar.dayKey) {
            t.templateDayKey = t.calendar.dayKey;
            t.calendarApplied = true;
            if (t === state) {
                const select = document.getElementById('checkTemplateDay');
                if (select) select.value = t.templateDayKey;
            }
        } else {
            t.calendarApplied = false;
        }
    }

    // ---------- панель «Дата и календарь» ----------
    function renderDatePanel() {
        const el = document.getElementById('checkDatePanel');
        if (!el) return;

        if (!state.fileDate) {
            el.innerHTML = `<div class="check-date-empty">
                <i class="fas fa-calendar-xmark"></i>
                <div>Дата не найдена ни в ячейке J1, ни в имени файла.<br>
                Выберите день типового меню вручную.</div>
            </div>`;
            return;
        }

        const srcLabel = state.dateSource === 'J1' ? 'ячейка J1' : state.dateSource === 'name' ? 'из имени файла' : '';
        const cal = state.calendar || { status: 'no-calendar' };
        let calHtml = '';

        if (cal.status === 'ok') {
            const matchesManual = state.templateDayKey === cal.dayKey;
            calHtml = `
                <div class="check-cal-row ok">
                    <i class="fas fa-circle-check"></i>
                    <div>
                        <div><strong>Меню #${cal.menuNumber}</strong> — Неделя ${cal.week}, День ${cal.dayInWeek}</div>
                        <div class="check-cal-note">назначено по календарю питания${matchesManual ? ' · выбрано для сравнения' : ''}</div>
                    </div>
                </div>
                ${!matchesManual ? `<div class="check-cal-row warn">
                    <i class="fas fa-triangle-exclamation"></i>
                    <div>Для сравнения выбран другой день. <a href="#" id="checkUseCalendarDay">Взять день из календаря</a></div>
                </div>` : ''}`;
        } else if (cal.status === 'no-menu') {
            calHtml = `<div class="check-cal-row warn">
                <i class="fas fa-triangle-exclamation"></i>
                <div>По календарю на эту дату <strong>меню не назначено</strong> (выходной или пустая ячейка).</div>
            </div>`;
        } else if (cal.status === 'no-calendar') {
            calHtml = `<div class="check-cal-row info">
                <i class="fas fa-circle-info"></i>
                <div>Календарь питания не загружен — сравнение идёт с днём, выбранным вручную.</div>
            </div>`;
        } else if (cal.status === 'no-day' || cal.status === 'no-month') {
            calHtml = `<div class="check-cal-row warn">
                <i class="fas fa-triangle-exclamation"></i>
                <div>Этой даты нет в календаре питания.</div>
            </div>`;
        }

        el.innerHTML = `
            <div class="check-date-value">
                <i class="fas fa-calendar-day"></i>
                <span>${formatDate(state.fileDate)}</span>
                ${srcLabel ? `<span class="check-date-source">${srcLabel}</span>` : ''}
            </div>
            ${calHtml}
        `;

        const useCalBtn = el.querySelector('#checkUseCalendarDay');
        if (useCalBtn) {
            useCalBtn.addEventListener('click', (e) => {
                e.preventDefault();
                if (state.calendar && state.calendar.dayKey) {
                    state.templateDayKey = state.calendar.dayKey;
                    state.manualSelected = false;
                    const select = document.getElementById('checkTemplateDay');
                    if (select) select.value = state.calendar.dayKey;
                    recompute();
                }
            });
        }
    }

    // ---------- баннер-вердикт по календарю ----------
    function renderCalendarBanner() {
        const el = document.getElementById('checkCalendarBanner');
        if (!el) return;
        if (!state.fileDate) {
            el.innerHTML = '';
            return;
        }

        const cal = state.calendar || { status: 'no-calendar' };
        const percent = state.result ? state.result.overall : null;
        const compliant = percent !== null && percent >= 100;

        if (cal.status === 'ok') {
            const manualDiffers = state.templateDayKey !== cal.dayKey;
            if (manualDiffers) {
                const days = listTemplateDays();
                const manual = days.find(d => d.key === state.templateDayKey);
                el.innerHTML = `<div class="check-banner warn">
                    <i class="fas fa-triangle-exclamation"></i>
                    <div>
                        <strong>По календарю питания на ${cal.dateLabel} назначено меню #${cal.menuNumber}</strong>
                        (Неделя ${cal.week}, День ${cal.dayInWeek}), а для сравнения выбран
                        ${manual ? `Меню ${manual.number} (Неделя ${manual.week}, День ${manual.day})` : 'другой день'}.
                        Результат ниже относится к выбранному дню.
                    </div>
                </div>`;
            } else {
                const res = state.result;
                const rowsInfo = res ? ` · строки: ${res.stats.matched} из ${Math.max(res.rowsTotal, res.rowsActual)}` : '';
                el.innerHTML = `<div class="check-banner ${compliant ? 'ok' : 'bad'}">
                    <i class="fas fa-${compliant ? 'circle-check' : 'circle-xmark'}"></i>
                    <div>
                        <strong>${compliant ? 'Меню соответствует' : 'Меню не соответствует'} календарю питания</strong><br>
                        На ${cal.dateLabel} по календарю назначено меню #${cal.menuNumber}
                        (Неделя ${cal.week}, День ${cal.dayInWeek}) · соответствие типовому: <strong>${percent}%</strong>${rowsInfo}
                    </div>
                </div>`;
            }
        } else if (cal.status === 'no-menu') {
            el.innerHTML = `<div class="check-banner warn">
                <i class="fas fa-triangle-exclamation"></i>
                <div><strong>По календарю питания на ${cal.dateLabel} меню не назначено.</strong><br>
                Проверять соответствие нечему: день в календаре пустой или помечен как выходной.</div>
            </div>`;
        } else if (cal.status === 'no-calendar') {
            el.innerHTML = `<div class="check-banner info">
                <i class="fas fa-circle-info"></i>
                <div><strong>Календарь питания не загружен.</strong> Невозможно проверить, то ли меню загружено на ${cal.dateLabel || formatDate(state.fileDate)} —
                сравнение идёт с днём типового меню, выбранным вручную. Загрузите календарь на вкладке «Календарь».</div>
            </div>`;
        } else {
            el.innerHTML = `<div class="check-banner warn">
                <i class="fas fa-triangle-exclamation"></i>
                <div><strong>Даты ${formatDate(state.fileDate)} нет в календаре питания.</strong>
                Сравнение идёт с днём, выбранным вручную.</div>
            </div>`;
        }
    }

    // ---------- инициализация ----------
    function init() {
        refreshDayList();

        const input = document.getElementById('checkFileInput');
        const dropzone = document.getElementById('checkDropzone');
        const select = document.getElementById('checkTemplateDay');

        if (input) {
            input.addEventListener('change', function () {
                const files = this.files ? Array.from(this.files) : [];
                this.value = '';
                if (files.length) handleFiles(files);
            });
        }

        if (dropzone) {
            ['dragenter', 'dragover'].forEach(evt => dropzone.addEventListener(evt, e => {
                e.preventDefault();
                dropzone.classList.add('dragover');
            }));
            ['dragleave', 'drop'].forEach(evt => dropzone.addEventListener(evt, e => {
                e.preventDefault();
                dropzone.classList.remove('dragover');
            }));
            dropzone.addEventListener('drop', e => {
                const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
                if (files.length) handleFiles(files);
            });
        }

        if (select) {
            select.addEventListener('change', function () {
                state.templateDayKey = this.value;
                state.manualSelected = true;
                recompute();
            });
        }
    }

    function onTabShow() {
        if (state.items.length) {
            // Календарь могли загрузить/изменить после файлов: пересчитываем
            // все загруженные меню, не трогая ручной выбор дня типового меню.
            recalcAllItems();
        } else {
            refreshDayList();
            renderActiveFileInfo();
            renderDatePanel();
            renderCalendarBanner();
            showEmpty();
            renderBatchList();
        }
    }

    return {
        init: init,
        onTabShow: onTabShow,
        refreshDayList: refreshDayList,
        addFiles: handleFiles,
        getState: function () { return state; }
    };
})();

// Делаем модуль доступным глобально (const не попадает в window сам по себе)
window.CheckModule = CheckModule;

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { CheckModule.init(); });
} else {
    CheckModule.init();
}
