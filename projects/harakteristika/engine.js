/*!
 * Характеристика — движок документа.
 * Чистые функции без DOM: сборка текста, склонение ФИО, экспорт в DOCX.
 * Работает и в браузере (window.CharacterEngine), и в Node (module.exports).
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CharacterEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TEMPLATE_IDS = ['military', 'work', 'study', 'universal'];

  const TEMPLATES = {
    military: {
      id: 'military',
      label: 'Военкомат',
      hint: 'Для военного комиссариата',
      description: 'Успеваемость или работа, дисциплина, спорт и отношение к службе.'
    },
    work: {
      id: 'work',
      label: 'Работа',
      hint: 'С места работы',
      description: 'Профессиональные качества и достижения сотрудника.'
    },
    study: {
      id: 'study',
      label: 'Учёба',
      hint: 'Из школы или вуза',
      description: 'Успеваемость, активность и личные качества учащегося.'
    },
    universal: {
      id: 'universal',
      label: 'Универсальный',
      hint: 'По месту требования',
      description: 'Нейтральный шаблон без привязки к ведомству.'
    }
  };

  const TRAITS = [
    { key: 'responsibility', label: 'Ответственность' },
    { key: 'diligence', label: 'Исполнительность' },
    { key: 'organization', label: 'Организованность' },
    { key: 'purposefulness', label: 'Целеустремлённость' },
    { key: 'communication', label: 'Коммуникабельность' },
    { key: 'initiative', label: 'Инициативность' },
    { key: 'independence', label: 'Самостоятельность' },
    { key: 'attentiveness', label: 'Внимательность' },
    { key: 'accuracy', label: 'Аккуратность' },
    { key: 'kindness', label: 'Отзывчивость' },
    { key: 'tact', label: 'Тактичность' },
    { key: 'balance', label: 'Уравновешенность' },
    { key: 'curiosity', label: 'Любознательность' },
    { key: 'teamwork', label: 'Умение работать в команде' },
    { key: 'creativity', label: 'Креативность' }
  ];

  const PERFORMANCE_LABELS = {
    student: [
      { value: 'excellent', label: 'Отличная — учится на «отлично»' },
      { value: 'good', label: 'Хорошая — учится на «хорошо» и «отлично»' },
      { value: 'satisfactory', label: 'Удовлетворительная — базовые знания' },
      { value: 'omit', label: 'Не указывать' }
    ],
    employee: [
      { value: 'excellent', label: 'Высокая — профессионализм и ответственность' },
      { value: 'good', label: 'Положительная — добросовестное выполнение обязанностей' },
      { value: 'satisfactory', label: 'Удовлетворительная — справляется с обязанностями' },
      { value: 'omit', label: 'Не указывать' }
    ]
  };

  const MONTHS_GEN = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
  ];
  const MONTHS_NOM = [
    'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
    'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'
  ];

  const MARK_L = '\u27E6';
  const MARK_R = '\u27E7';
  const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  /* ------------------------------------------------------------------ */
  /*  Базовые утилиты                                                    */
  /* ------------------------------------------------------------------ */

  function ph(text) {
    return MARK_L + String(text) + MARK_R;
  }

  function stripPlaceholders(text) {
    return String(text == null ? '' : text).replace(/\u27E6([^\u27E7]*)\u27E7/g, '$1');
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function trimStr(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function todayISO(date) {
    const d = date instanceof Date ? date : new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function parseISODate(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!m) return null;
    const y = Number(m[1]);
    const month = Number(m[2]);
    const d = Number(m[3]);
    if (month < 1 || month > 12 || d < 1 || d > 31) return null;
    const check = new Date(Date.UTC(y, month - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== d) return null;
    return { y, m: month, d };
  }

  function parseMonth(value) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
    if (!m) return null;
    const y = Number(m[1]);
    const month = Number(m[2]);
    if (month < 1 || month > 12) return null;
    return { y, m: month };
  }

  function formatDocDate(value) {
    const p = parseISODate(value);
    if (!p) return '';
    return `«${p.d}» ${MONTHS_GEN[p.m - 1]} ${p.y} г.`;
  }

  function formatBirthDate(value) {
    const p = parseISODate(value);
    if (!p) return '';
    return `${p.d} ${MONTHS_GEN[p.m - 1]} ${p.y} года рождения`;
  }

  function periodPhrase(state) {
    const from = parseMonth(state.periodFrom);
    const to = parseMonth(state.periodTo);
    if (state.present) {
      return from ? `с ${MONTHS_GEN[from.m - 1]} ${from.y} года по настоящее время` : '';
    }
    if (from && to) return `с ${MONTHS_GEN[from.m - 1]} ${from.y} года по ${MONTHS_NOM[to.m - 1]} ${to.y} года`;
    if (from) return `с ${MONTHS_GEN[from.m - 1]} ${from.y} года`;
    if (to) return `по ${MONTHS_NOM[to.m - 1]} ${to.y} года`;
    return '';
  }

  function splitLines(value) {
    return String(value == null ? '' : value)
      .split(/\r?\n/)
      .map(line => line.replace(/[ \t]+$/g, '').trim())
      .filter(Boolean);
  }

  function ensureSentence(value) {
    let t = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    if (!t) return '';
    t = t.replace(/[;,:]+$/g, '').trim();
    if (!t) return '';
    if (!/[.!?…]["»”']?$/.test(t)) t += '.';
    return t;
  }

  function joinWithAnd(items) {
    if (!items.length) return '';
    if (items.length === 1) return items[0];
    if (items.length === 2) return items[0] + ' и ' + items[1];
    return items.slice(0, -1).join(', ') + ' и ' + items[items.length - 1];
  }

  function lowerFirst(value) {
    const t = String(value || '');
    if (!t) return t;
    return t.charAt(0).toLowerCase() + t.slice(1);
  }

  /* ------------------------------------------------------------------ */
  /*  Склонение ФИО в родительный падеж                                  */
  /* ------------------------------------------------------------------ */

  const MALE_NAME_EXCEPTIONS = {
    'лев': 'льва',
    'павел': 'павла',
    'пётр': 'петра',
    'петр': 'петра',
    'яков': 'якова'
  };

  const MALE_SURNAME_EXCEPTIONS = {
    'цой': 'цоя',
    'кравец': 'кравца',
    'муромец': 'муромца',
    'лев': 'льва'
  };

  function applyCase(source, result) {
    if (!source) return result;
    if (source === source.toUpperCase() && source !== source.toLowerCase()) return result.toUpperCase();
    if (source.charAt(0) === source.charAt(0).toUpperCase()) {
      return result.charAt(0).toUpperCase() + result.slice(1);
    }
    return result;
  }

  function declineSurname(part, gender) {
    if (!part) return part;
    if (part.indexOf('-') !== -1) {
      return part.split('-').map(p => declineSurname(p, gender)).join('-');
    }
    const l = part.toLowerCase();
    if (/(ых|их|аго|яго|ово|ево|ёво)$/.test(l)) return part;

    if (gender === 'f') {
      if (/(ская|цкая)$/.test(l)) return part.slice(0, -2) + 'ой';
      if (/ая$/.test(l)) return part.slice(0, -2) + 'ой';
      if (/яя$/.test(l)) return part.slice(0, -2) + 'ей';
      if (/а$/.test(l)) return part.slice(0, -1) + 'ой';
      if (/я$/.test(l)) return part.slice(0, -1) + 'и';
      if (/ь$/.test(l)) return part.slice(0, -1) + 'и';
      return part;
    }

    if (Object.prototype.hasOwnProperty.call(MALE_SURNAME_EXCEPTIONS, l)) {
      return applyCase(part, MALE_SURNAME_EXCEPTIONS[l]);
    }
    if (/(ский|цкий|кий|гий|хий)$/.test(l)) return part.slice(0, -2) + 'ого';
    if (/ой$/.test(l)) return part.slice(0, -2) + 'ого';
    if (/ый$/.test(l)) return part.slice(0, -2) + 'ого';
    if (/ий$/.test(l)) return part.slice(0, -2) + 'его';
    if (/(ов|ев|ёв|ин|ын)$/.test(l)) return part + 'а';
    if (/й$/.test(l)) return part.slice(0, -1) + 'я';
    if (/ь$/.test(l)) return part.slice(0, -1) + 'я';
    if (/яц$/.test(l)) return part.slice(0, -2) + 'йца';
    if (/я$/.test(l)) return part.slice(0, -1) + 'и';
    if (/а$/.test(l)) {
      const stem = l.slice(0, -1);
      return part.slice(0, -1) + (/[гкхжшщч]$/.test(stem) ? 'и' : 'ы');
    }
    if (/[бвгджзклмнпрстфхцчшщ]$/.test(l)) return part + 'а';
    return part;
  }

  function declineGivenName(part, gender) {
    if (!part) return part;
    if (part.indexOf('-') !== -1) {
      return part.split('-').map(p => declineGivenName(p, gender)).join('-');
    }
    const l = part.toLowerCase();

    if (gender === 'f') {
      if (/а$/.test(l)) {
        const stem = l.slice(0, -1);
        return part.slice(0, -1) + (/[гкхжшщч]$/.test(stem) ? 'и' : 'ы');
      }
      if (/я$/.test(l)) return part.slice(0, -1) + 'и';
      if (/ь$/.test(l)) return part.slice(0, -1) + 'и';
      return part;
    }

    if (Object.prototype.hasOwnProperty.call(MALE_NAME_EXCEPTIONS, l)) {
      return applyCase(part, MALE_NAME_EXCEPTIONS[l]);
    }
    if (/ий$/.test(l)) return part.slice(0, -2) + 'ия';
    if (/й$/.test(l)) return part.slice(0, -1) + 'я';
    if (/ь$/.test(l)) return part.slice(0, -1) + 'я';
    if (/я$/.test(l)) return part.slice(0, -1) + 'и';
    if (/а$/.test(l)) {
      const stem = l.slice(0, -1);
      return part.slice(0, -1) + (/[гкхжшщч]$/.test(stem) ? 'и' : 'ы');
    }
    if (/[оеуюэи]$/.test(l)) return part;
    if (/[бвгджзклмнпрстфхцчшщ]$/.test(l)) return part + 'а';
    return part;
  }

  function declinePatronymic(part, gender) {
    if (!part) return part;
    const l = part.toLowerCase();
    if (gender === 'f') {
      if (/на$/.test(l)) return part.slice(0, -1) + 'ы';
      if (/ая$/.test(l)) return part.slice(0, -2) + 'ой';
      return part;
    }
    if (/ич$/.test(l)) return part + 'а';
    if (/[бвгджзклмнпрстфхцчшщ]$/.test(l)) return part + 'а';
    return part;
  }

  function declineFullName(fullName, gender) {
    const src = String(fullName || '').trim().replace(/\s+/g, ' ');
    if (!src) return '';
    const g = gender === 'f' ? 'f' : 'm';
    const parts = src.split(' ');
    // Если вместо имени/отчества стоят инициалы, склоняем только фамилию:
    // «Иванов И.И.» → «Иванова И.И.», «И.И. Иванов» → «И.И. Иванова».
    if (src.indexOf('.') !== -1) {
      if (parts.length >= 2 && parts[0].indexOf('.') === -1) {
        return declineSurname(parts[0], g) + ' ' + parts.slice(1).join(' ');
      }
      if (parts.length >= 2) {
        const last = parts.length - 1;
        if (parts[last].indexOf('.') === -1) {
          return parts.slice(0, last).join(' ') + ' ' + declineSurname(parts[last], g);
        }
      }
      return src;
    }
    if (parts.length === 1) return declineSurname(parts[0], g);
    if (parts.length === 2) {
      return declineSurname(parts[0], g) + ' ' + declineGivenName(parts[1], g);
    }
    const surname = parts[0];
    const name = parts[1];
    const patronymic = parts.slice(2).join(' ');
    return [
      declineSurname(surname, g),
      declineGivenName(name, g),
      declinePatronymic(patronymic, g)
    ].join(' ');
  }

  /**
   * «Иванов Иван Иванович» → «И.И. Иванов»
   * Уже сокращённые варианты («И.И. Иванов», «Иванов И.И.») остаются как есть.
   */
  function shortenFio(fullName) {
    const src = String(fullName || '').trim().replace(/\s+/g, ' ');
    if (!src) return '';
    if (src.indexOf('.') !== -1) return src;
    const parts = src.split(' ');
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) {
      const [first, second] = parts;
      if (second.length > 1) return `${second.charAt(0)}. ${first}`;
      return `${first} ${second}`;
    }
    const [surname, name, ...rest] = parts;
    const patronymic = rest.join(' ');
    return `${name.charAt(0)}.${patronymic.charAt(0)}. ${surname}`;
  }

  /* ------------------------------------------------------------------ */
  /*  Сборка содержания документа                                        */
  /* ------------------------------------------------------------------ */

  function addLabeledParagraph(paragraphs, label, value) {
    const lines = splitLines(value);
    if (!lines.length) return;
    lines.forEach((line, index) => {
      const s = ensureSentence(line);
      paragraphs.push(index === 0 ? `${label}: ${s}` : s);
    });
  }

  function addExtraParagraphs(paragraphs, value) {
    splitLines(value).forEach(line => {
      const s = ensureSentence(line);
      if (s) paragraphs.push(s);
    });
  }

  function buildDocument(state) {
    const s = state || {};
    const role = s.role === 'employee' ? 'employee' : 'student';
    const isStudent = role === 'student';
    const male = s.gender !== 'f';
    const g = (m, f) => (male ? m : f);
    const template = TEMPLATE_IDS.indexOf(s.template) !== -1 ? s.template : 'military';

    const paragraphs = [];
    const org = trimStr(s.org);
    const position = trimStr(s.position);
    const period = periodPhrase(s);
    const past = !s.present;

    /* 1. Кто и где учится / работает ------------------------------------ */
    if (isStudent) {
      const orgText = org || ph('название учебного заведения');
      const posText = position || ph('класс, курс или группа');
      const verb = s.present ? 'Обучается' : g('Обучался', 'Обучалась');
      paragraphs.push(
        `${verb} в ${orgText}, ${posText}${period ? ', ' + period : ''}.`
      );
    } else {
      const orgText = org || ph('название организации');
      const posText = position || ph('должность');
      const verb = s.present ? 'Работает' : g('Работал', 'Работала');
      paragraphs.push(
        `${verb} в ${orgText} в должности «${posText}»${period ? ', ' + period : ''}.`
      );
    }

    /* 2. Успеваемость / оценка работы ----------------------------------- */
    if (s.performance === 'excellent') {
      if (isStudent) {
        paragraphs.push(past
          ? `За время обучения ${g('учился', 'училась')} отлично, ${g('показывал', 'показывала')} глубокие и прочные знания по всем учебным предметам.`
          : 'За время обучения учится отлично, показывает глубокие и прочные знания по всем учебным предметам.');
      } else {
        const intro = `За время работы ${g('зарекомендовал', 'зарекомендовала')} себя как ${g('грамотный, ответственный и исполнительный сотрудник', 'грамотная, ответственная и исполнительная сотрудница')}.`;
        paragraphs.push(intro + (past
          ? ` Должностные обязанности ${g('выполнял', 'выполняла')} в полном объёме и в установленные сроки.`
          : ' Должностные обязанности выполняет в полном объёме и в установленные сроки.'));
      }
    } else if (s.performance === 'good') {
      if (isStudent) {
        paragraphs.push(past
          ? `За время обучения ${g('учился', 'училась')} хорошо, ${g('показывал', 'показывала')} прочные знания по большинству учебных предметов.`
          : 'За время обучения учится хорошо, показывает прочные знания по большинству учебных предметов.');
      } else {
        const intro = `За время работы ${g('зарекомендовал', 'зарекомендовала')} себя как ${g('добросовестный, ответственный сотрудник', 'добросовестная, ответственная сотрудница')}.`;
        paragraphs.push(intro + (past
          ? ` Должностные обязанности ${g('выполнял', 'выполняла')} в полном объёме.`
          : ' Должностные обязанности выполняет в полном объёме.'));
      }
    } else if (s.performance === 'satisfactory') {
      if (isStudent) {
        paragraphs.push(past
          ? `За время обучения ${g('учился', 'училась')} удовлетворительно, ${g('показывал', 'показывала')} базовые знания по учебным предметам.`
          : 'За время обучения учится удовлетворительно, показывает базовые знания по учебным предметам.');
      } else {
        const intro = `За время работы ${g('зарекомендовал', 'зарекомендовала')} себя как ${g('исполнительный сотрудник', 'исполнительная сотрудница')}.`;
        paragraphs.push(intro + (past
          ? ` С поставленными задачами ${g('справлялся', 'справлялась')}.`
          : ' С поставленными задачами справляется.'));
      }
    }

    /* 3. Достижения ------------------------------------------------------ */
    if (trimStr(s.achievements)) {
      addLabeledParagraph(
        paragraphs,
        isStudent ? 'Достижения и увлечения' : 'Профессиональные достижения',
        s.achievements
      );
    }

    /* 4. Дисциплина ------------------------------------------------------ */
    if (s.discipline === 'good') {
      if (past) {
        paragraphs.push(isStudent
          ? `К дисциплине ${g('относился', 'относилась')} ответственно, правил внутреннего распорядка не ${g('нарушал', 'нарушала')}.`
          : `Трудовую дисциплину ${g('соблюдал', 'соблюдала')}, нарушений не ${g('имел', 'имела')}.`);
      } else {
        paragraphs.push(isStudent
          ? 'К дисциплине относится ответственно, правил внутреннего распорядка не нарушает.'
          : 'Трудовую дисциплину соблюдает, нарушений не имеет.');
      }
    } else if (s.discipline === 'minor') {
      if (past) {
        paragraphs.push(isStudent
          ? `В целом ${g('соблюдал', 'соблюдала')} правила внутреннего распорядка; имели место отдельные замечания, на которые ${g('реагировал', 'реагировала')} должным образом.`
          : `В целом трудовую дисциплину ${g('соблюдал', 'соблюдала')}; имели место отдельные замечания, на которые ${g('реагировал', 'реагировала')} должным образом.`);
      } else {
        paragraphs.push(isStudent
          ? 'В целом соблюдает правила внутреннего распорядка; имели место отдельные замечания, на которые реагирует должным образом.'
          : 'В целом трудовую дисциплину соблюдает; имели место отдельные замечания, на которые реагирует должным образом.');
      }
    }

    /* 5. Коллектив ------------------------------------------------------- */
    if (s.team === 'respected') {
      if (past) {
        paragraphs.push(isStudent
          ? `В коллективе ${g('пользовался', 'пользовалась')} уважением, ${g('поддерживал', 'поддерживала')} доброжелательные отношения с другими обучающимися и педагогами.`
          : `В коллективе ${g('пользовался', 'пользовалась')} уважением, ${g('поддерживал', 'поддерживала')} доброжелательные отношения с коллегами и руководством.`);
      } else {
        paragraphs.push(isStudent
          ? 'В коллективе пользуется уважением, поддерживает доброжелательные отношения с другими обучающимися и педагогами.'
          : 'В коллективе пользуется уважением, поддерживает доброжелательные отношения с коллегами и руководством.');
      }
    } else if (s.team === 'even') {
      paragraphs.push(past
        ? `В коллективе ${g('поддерживал', 'поддерживала')} ровные, доброжелательные отношения.`
        : 'В коллективе поддерживает ровные, доброжелательные отношения.');
    } else if (s.team === 'solitary') {
      paragraphs.push(past
        ? `В коллективе ${g('держался', 'держалась')} обособленно, ${g('поддерживал', 'поддерживала')} деловые отношения.`
        : 'В коллективе держится обособленно, поддерживает деловые отношения.');
    }

    /* 6. Общественная активность ---------------------------------------- */
    if (s.activity === 'active') {
      paragraphs.push(isStudent
        ? (past
          ? `${g('Принимал', 'Принимала')} активное участие в общественной жизни учебного заведения, ${g('участвовал', 'участвовала')} в мероприятиях и конкурсах.`
          : 'Принимает активное участие в общественной жизни учебного заведения, участвует в мероприятиях и конкурсах.')
        : (past
          ? `${g('Принимал', 'Принимала')} активное участие в жизни коллектива и организации, ${g('участвовал', 'участвовала')} в мероприятиях.`
          : 'Принимает активное участие в жизни коллектива и организации, участвует в мероприятиях.'));
    } else if (s.activity === 'sometimes') {
      paragraphs.push(isStudent
        ? (past
          ? `${g('Участвовал', 'Участвовала')} в общественной жизни учебного заведения по мере возможности.`
          : 'Участвует в общественной жизни учебного заведения по мере возможности.')
        : (past
          ? `${g('Участвовал', 'Участвовала')} в жизни коллектива по мере возможности.`
          : 'Участвует в жизни коллектива по мере возможности.'));
    } else if (s.activity === 'episodic') {
      paragraphs.push(isStudent
        ? (past
          ? `В общественной жизни учебного заведения ${g('участвовал', 'участвовала')} эпизодически.`
          : 'В общественной жизни учебного заведения участвует эпизодически.')
        : (past
          ? `В общественной жизни коллектива ${g('участвовал', 'участвовала')} эпизодически.`
          : 'В общественной жизни коллектива участвует эпизодически.'));
    }

    /* 7. Личные качества ------------------------------------------------ */
    const selectedTraits = [];
    if (Array.isArray(s.traits)) {
      TRAITS.forEach(trait => {
        if (s.traits.indexOf(trait.key) !== -1) selectedTraits.push(lowerFirst(trait.label));
      });
    }
    if (selectedTraits.length) {
      const joined = joinWithAnd(selectedTraits);
      const traitVerb = past ? g('Обладал', 'Обладала') : 'Обладает';
      paragraphs.push(selectedTraits.length === 1
        ? `${traitVerb} таким качеством, как ${joined}.`
        : `${traitVerb} такими качествами, как ${joined}.`);
    }

    /* 8. Блок для военкомата -------------------------------------------- */
    if (template === 'military') {
      if (s.health === 'none') {
        if (past) {
          paragraphs.push(isStudent
            ? `Пропусков занятий по состоянию здоровья не ${g('имел', 'имела')}.`
            : `Пропусков по состоянию здоровья не ${g('имел', 'имела')}.`);
        } else {
          paragraphs.push(isStudent
            ? 'Пропусков занятий по состоянию здоровья не имеет.'
            : 'Пропусков по состоянию здоровья не имеет.');
        }
      } else if (s.health === 'minor') {
        const absences = isStudent
          ? 'отдельные пропуски занятий по состоянию здоровья, подтверждённые документами'
          : 'отдельные пропуски по состоянию здоровья, подтверждённые документами';
        paragraphs.push(past ? `${g('Имел', 'Имела')} ${absences}.` : `Имеет ${absences}.`);
      }

      if (s.sports === 'good') {
        paragraphs.push(past
          ? `Физическая подготовка была хорошей: регулярно ${g('занимался', 'занималась')} спортом.`
          : 'Физическая подготовка хорошая: регулярно занимается спортом.');
      } else if (s.sports === 'satisfactory') {
        paragraphs.push(past
          ? `Физическая подготовка была удовлетворительной: ${g('занимался', 'занималась')} физкультурой и ${g('участвовал', 'участвовала')} в спортивных мероприятиях.`
          : 'Физическая подготовка удовлетворительная: занимается физкультурой и участвует в спортивных мероприятиях.');
      } else if (s.sports === 'basic') {
        paragraphs.push(past
          ? (isStudent
            ? `Физическая подготовка была базовой: ${g('занимался', 'занималась')} физкультурой в рамках учебной программы.`
            : 'Физическая подготовка была базовой.')
          : (isStudent
            ? 'Физическая подготовка базовая: занимается физкультурой в рамках учебной программы.'
            : 'Физическая подготовка базовая.'));
      }

      if (trimStr(s.sportsInfo)) {
        addLabeledParagraph(paragraphs, 'Спорт', s.sportsInfo);
      }

      if (s.militaryAttitude === 'positive') {
        paragraphs.push(past
          ? `К военной службе ${g('относился', 'относилась')} положительно, ${g('осознавал', 'осознавала')} гражданский долг и ${g('был', 'была')} ${g('готов', 'готова')} к её прохождению.`
          : `К военной службе относится положительно, осознаёт гражданский долг и ${g('готов', 'готова')} к её прохождению.`);
      } else if (s.militaryAttitude === 'interested') {
        paragraphs.push(past
          ? `К военной службе ${g('относился', 'относилась')} с интересом, ${g('интересовался', 'интересовалась')} военным делом и историей Вооружённых Сил Российской Федерации.`
          : 'К военной службе относится с интересом, интересуется военным делом и историей Вооружённых Сил Российской Федерации.');
      } else if (s.militaryAttitude === 'neutral') {
        paragraphs.push(past
          ? `К военной службе ${g('относился', 'относилась')} нейтрально, решение о её прохождении пока не сформировано.`
          : 'К военной службе относится нейтрально, решение о её прохождении пока не сформировано.');
      }
    }

    /* 9. Дополнительные сведения ---------------------------------------- */
    addExtraParagraphs(paragraphs, s.extra);

    /* 10. Типовые фразы -------------------------------------------------- */
    if (s.noBadHabits) {
      paragraphs.push(past
        ? `Вредных привычек не ${g('имел', 'имела')}.`
        : 'Вредных привычек не имеет.');
    }
    if (s.noRecord && template === 'military') {
      paragraphs.push(`К уголовной и административной ответственности ${g('не привлекался', 'не привлекалась')}.`);
    }
    if (s.noPdn && isStudent) {
      paragraphs.push(past
        ? `На учёте в комиссии по делам несовершеннолетних не ${g('состоял', 'состояла')}.`
        : 'На учёте в комиссии по делам несовершеннолетних не состоит.');
    }

    /* 11. Заключение ----------------------------------------------------- */
    if (s.includeClosing !== false) {
      const addresseeRaw = trimStr(s.addressee) || 'По месту требования';
      const toMilitary = template === 'military' && /военн|военкомат|комиссар/i.test(addresseeRaw);
      paragraphs.push(`Характеристика выдана для предъявления ${toMilitary ? 'в военный комиссариат' : 'по месту требования'}.`);
    }

    /* Шапка, заголовок, подпись ------------------------------------------ */
    const addresseeRaw = trimStr(s.addressee) || 'По месту требования';
    const addressee = addresseeRaw.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    if (!addressee.length) addressee.push('По месту требования');

    const fullName = trimStr(s.fullName);
    const nameGen = trimStr(s.nameGenitive) || declineFullName(fullName, s.gender);
    const birth = formatBirthDate(s.birthDate);
    const nameForTitle = nameGen || ph('ФИО в родительном падеже');
    const subtitle = `на ${nameForTitle}${birth ? ', ' + birth : ''}`;

    const signature = {
      position: trimStr(s.signerPosition),
      signer: shortenFio(s.signerName),
      date: formatDocDate(s.docDate || todayISO()),
      stamp: !!s.stamp
    };

    return {
      template,
      addressee,
      title: 'ХАРАКТЕРИСТИКА',
      subtitle,
      paragraphs,
      signature
    };
  }

  /* ------------------------------------------------------------------ */
  /*  Текстовое представление (для копирования)                          */
  /* ------------------------------------------------------------------ */

  function docToPlainText(doc) {
    if (!doc) return '';
    const lines = [];
    doc.addressee.forEach(line => lines.push(stripPlaceholders(line)));
    lines.push('');
    lines.push(doc.title);
    lines.push('');
    if (doc.subtitle) lines.push(stripPlaceholders(doc.subtitle));
    lines.push('');
    doc.paragraphs.forEach(p => {
      lines.push(stripPlaceholders(p));
      lines.push('');
    });
    const sig = doc.signature || {};
    if (sig.position) lines.push(sig.position);
    lines.push(`________________ / ${sig.signer || '________________'} /`);
    if (sig.stamp) lines.push('М.П.');
    if (sig.date) lines.push(sig.date);
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  /* ------------------------------------------------------------------ */
  /*  DOCX (Office Open XML, минимальный валидный пакет)                 */
  /* ------------------------------------------------------------------ */

  function xmlEscape(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function rPrXml(opts) {
    const o = opts || {};
    const size = o.size || 24;
    let out = '<w:rPr>';
    out += '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>';
    if (o.bold) out += '<w:b/><w:bCs/>';
    if (o.letterSpacing) out += `<w:spacing w:val="${o.letterSpacing}"/>`;
    out += `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`;
    out += '<w:lang w:val="ru-RU" w:eastAsia="ru-RU"/>';
    out += '</w:rPr>';
    return out;
  }

  function pXml(text, opts) {
    const o = Object.assign({
      jc: 'both',
      before: 0,
      after: 0,
      line: 240,
      firstLine: 0,
      bold: false,
      size: 24,
      letterSpacing: 0,
      keepNext: false,
      keepLines: false
    }, opts || {});
    let pPr = '<w:pPr>';
    if (o.keepNext) pPr += '<w:keepNext/>';
    if (o.keepLines) pPr += '<w:keepLines/>';
    pPr += `<w:spacing w:before="${o.before}" w:after="${o.after}" w:line="${o.line}" w:lineRule="auto"/>`;
    if (o.firstLine) pPr += `<w:ind w:firstLine="${o.firstLine}"/>`;
    pPr += `<w:jc w:val="${o.jc}"/>`;
    pPr += `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="${o.size}"/><w:szCs w:val="${o.size}"/></w:rPr>`;
    pPr += '</w:pPr>';
    if (!text) return `<w:p>${pPr}</w:p>`;
    const run = `<w:r>${rPrXml(o)}<w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`;
    return `<w:p>${pPr}${run}</w:p>`;
  }

  function signatureTableXml(doc) {
    const sig = doc.signature || {};
    const pos = stripPlaceholders(sig.position || '');
    const signer = stripPlaceholders(sig.signer || '');
    const signLine = `________________ / ${signer || '________________'} /`;
    const dateText = stripPlaceholders(sig.date || '');
    const stamp = sig.stamp ? 'М.П.' : '';
    const leftW = 5750;
    const rightW = 4172;

    const cell = (width, inner) =>
      `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/><w:vAlign w:val="top"/></w:tcPr>${inner}</w:tc>`;

    const row1 = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
      cell(leftW, pXml(pos, { jc: 'left', before: 587, after: 0, line: 312, size: 22, keepLines: true })) +
      cell(rightW, pXml(signLine, { jc: 'right', before: 587, after: 0, line: 312, size: 22, keepLines: true })) +
      '</w:tr>';
    const row2 = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
      cell(leftW, pXml(stamp, { jc: 'left', before: 102, after: 0, line: 312, size: 22, keepLines: true })) +
      cell(rightW, pXml(dateText, { jc: 'right', before: 102, after: 0, line: 312, size: 22, keepLines: true })) +
      '</w:tr>';

    return '<w:tbl>' +
      '<w:tblPr>' +
      '<w:tblW w:w="9922" w:type="dxa"/>' +
      '<w:tblBorders>' +
      '<w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/>' +
      '<w:insideH w:val="nil"/><w:insideV w:val="nil"/>' +
      '</w:tblBorders>' +
      '<w:tblLayout w:type="fixed"/>' +
      '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar>' +
      '</w:tblPr>' +
      `<w:tblGrid><w:gridCol w:w="${leftW}"/><w:gridCol w:w="${rightW}"/></w:tblGrid>` +
      row1 + row2 +
      '</w:tbl>' +
      pXml('', { jc: 'left', before: 0, after: 0, line: 120, size: 2 });
  }

  function documentXml(doc) {
    let body = '';

    doc.addressee.forEach(line => {
      body += pXml(stripPlaceholders(line), {
        jc: 'right', before: 0, after: 0, line: 302, size: 22, keepLines: true
      });
    });

    body += pXml(doc.title, {
      jc: 'center', before: 624, after: 125, line: 288, size: 32, bold: true, letterSpacing: 34, keepNext: true, keepLines: true
    });
    body += pXml(doc.subtitle, {
      jc: 'center', before: 0, after: 397, line: 326, size: 24, keepNext: true, keepLines: true
    });

    doc.paragraphs.forEach(text => {
      body += pXml(stripPlaceholders(text), {
        jc: 'both', before: 0, after: 150, line: 341, firstLine: 709, size: 24
      });
    });

    body += signatureTableXml(doc);

    body += '<w:sectPr>' +
      '<w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>' +
      '<w:cols w:space="708"/>' +
      '<w:docGrid w:linePitch="360"/>' +
      '</w:sectPr>';

    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<w:body>' + body + '</w:body></w:document>';
  }

  function contentTypesXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      '</Types>';
  }

  function rootRelsXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      '</Relationships>';
  }

  function documentRelsXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';
  }

  function stylesXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:docDefaults>' +
      '<w:rPrDefault><w:rPr>' +
      '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>' +
      '<w:sz w:val="24"/><w:szCs w:val="24"/>' +
      '<w:lang w:val="ru-RU" w:eastAsia="ru-RU" w:bidi="ar-SA"/>' +
      '</w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
      '</w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      '</w:styles>';
  }

  function coreXml(now) {
    const iso = now.toISOString().replace(/\.\d{3}Z$/, 'Z');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
      'xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>Характеристика</dc:title>' +
      '<dc:creator>Конструктор характеристик</dc:creator>' +
      '<cp:lastModifiedBy>Конструктор характеристик</cp:lastModifiedBy>' +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created>` +
      `<dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified>` +
      '</cp:coreProperties>';
  }

  function appXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" ' +
      'xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
      '<Application>Конструктор характеристик</Application>' +
      '</Properties>';
  }

  /* ---- ZIP (stored, без сжатия) -------------------------------------- */

  const CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function dosDateTime(date) {
    const d = date || new Date();
    const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
    const day = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time, date: day };
  }

  function zipStore(files, date) {
    const enc = new TextEncoder();
    const dt = dosDateTime(date || new Date());
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    files.forEach(file => {
      const nameBytes = enc.encode(file.name);
      const dataBytes = typeof file.data === 'string' ? enc.encode(file.data) : file.data;
      const crc = crc32(dataBytes);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dt.time, true);
      lv.setUint16(12, dt.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      localParts.push(local, dataBytes);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dt.time, true);
      cv.setUint16(14, dt.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      centralParts.push(central);
      offset += local.length + dataBytes.length;
    });

    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob(localParts.concat(centralParts, [end]), { type: DOCX_MIME });
  }

  function buildDocxBlob(doc) {
    const now = new Date();
    const files = [
      { name: '[Content_Types].xml', data: contentTypesXml() },
      { name: '_rels/.rels', data: rootRelsXml() },
      { name: 'word/document.xml', data: documentXml(doc) },
      { name: 'word/_rels/document.xml.rels', data: documentRelsXml() },
      { name: 'word/styles.xml', data: stylesXml() },
      { name: 'docProps/core.xml', data: coreXml(now) },
      { name: 'docProps/app.xml', data: appXml() }
    ];
    return zipStore(files, now);
  }

  return {
    TEMPLATE_IDS,
    TEMPLATES,
    TRAITS,
    PERFORMANCE_LABELS,
    todayISO,
    parseISODate,
    formatDocDate,
    formatBirthDate,
    periodPhrase,
    declineFullName,
    shortenFio,
    buildDocument,
    docToPlainText,
    buildDocxBlob,
    stripPlaceholders,
    escapeHtml
  };
});
