(function () {
  'use strict';

  const engine = window.StoryEngine;
  const app = document.getElementById('app');
  if (!engine) {
    app.innerHTML = '<div class="container" style="padding:80px 0"><h1>Не удалось загрузить сюжеты</h1><p>Обновите страницу — похоже, файл stories.js не загрузился.</p></div>';
    return;
  }
  const STORIES = engine.STORIES;
  const CATEGORIES = engine.CATEGORIES;
  const STORAGE_KEY = 'shutkograf:v1';
  const MAX_HISTORY = 8;
  const toastEl = document.getElementById('toast');
  const statusEl = document.getElementById('sr-status');
  const ageToggle = document.getElementById('age-toggle');
  const ageDialog = document.getElementById('adult-dialog');
  const ageConfirm = document.getElementById('age-confirm');
  const ageCancel = document.getElementById('age-cancel');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const UI_ICONS = {
    arrowRight: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    arrowLeft: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
    arrowUpRight: '<path d="M7 17 17 7M8 7h9v9"/>',
    arrowDown: '<path d="M12 4v15M6 13l6 6 6-6"/>',
    sparkles: '<path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9L11 3Z"/><path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z"/>',
    shuffle: '<path d="M3 7h3c4 0 8 10 12 10h3M3 17h3c4 0 8-10 12-10h3"/><path d="M18 4l3 3-3 3M18 14l3 3-3 3"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
    share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.6M8.2 13.2l7.6 4.6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 6.5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    home: '<path d="M3 11.5 12 4l9 7.5M5.5 10v9h13v-9"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>'
  };

  const STORY_ICONS = {
    moroz:
      '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<rect x="15" y="29" width="66" height="46" rx="4"/>' +
      '<path d="M17 33l47 32 15-10"/>' +
      '<circle cx="48" cy="55" r="12"/>' +
      '<path d="M48 47v16M41 51l14 8M55 51l-14 8"/>' +
      '<path d="M77 12l2.5 7.5L87 22l-7.5 2.5L77 32l-2.5-7.5L67 22l7.5-2.5z" fill="currentColor" stroke="none"/>' +
      '<path d="M15 75c0 4 3 7 7 7M81 75c0 4-3 7-7 7" opacity=".45"/>' +
      '</svg>',
    cat:
      '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M23 35 20 14l18 12c6-3 14-3 20 0l18-12-3 21c6 8 8 17 5 27-4 15-17 23-30 23S23 77 18 62c-3-10-1-19 5-27Z"/>' +
      '<path d="M34 48c2.5-3 6-3 8.5 0M53.5 48c2.5-3 6-3 8.5 0"/>' +
      '<path d="M45 56h6l-3 3.5z" fill="currentColor" stroke="none"/>' +
      '<path d="M48 60c0 4-5 5-8 2M48 60c0 4 5 5 8 2"/>' +
      '<path d="M20 56 8 54M20 63H8M76 56l12-2M76 63h12"/>' +
      '<path d="M36 24l6 5M60 24l-6 5" opacity=".5"/>' +
      '</svg>',
    boss:
      '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M22 13h33l14 14v40a5 5 0 0 1-5 5H22a5 5 0 0 1-5-5V18a5 5 0 0 1 5-5Z"/>' +
      '<path d="M55 13v14h14"/>' +
      '<path d="M29 38h22M29 47h15M29 56h9"/>' +
      '<path d="M58 51l14-14 8 8-27 27-12 4 4-12 13-13Z"/>' +
      '<path d="M67 42l8 8M41 76l8 8"/>' +
      '<path d="M81 25l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="currentColor" stroke="none"/>' +
      '</svg>',
    notice:
      '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<g transform="rotate(-3 48 48)">' +
      '<path d="M28 11h40a5 5 0 0 1 5 5v66a3 3 0 0 1-3 3H26a3 3 0 0 1-3-3V16a5 5 0 0 1 5-5Z"/>' +
      '<path d="M35 27h26M35 36h15"/>' +
      '<path d="M48 46v14"/>' +
      '<circle cx="48" cy="70" r="2" fill="currentColor" stroke="none"/>' +
      '</g>' +
      '<path d="M11 30l6 2M8 48h7M11 64l6-2M85 30l-6 2M88 48h-7M85 64l-6-2"/>' +
      '<path d="M20 12l14 5M76 12l-14 5" opacity=".45"/>' +
      '</svg>',
    vacation:
      '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<circle cx="61" cy="30" r="10"/>' +
      '<path d="M61 11v5M61 44v5M42 30h5M75 30h5M47.5 16.5l3.5 3.5M71 38l3.5 3.5M74.5 16.5 71 20M47.5 43.5 51 40"/>' +
      '<path d="M12 65c8-7 16-7 24 0s16 7 24 0 16-7 24 0"/>' +
      '<path d="M12 78c8-7 16-7 24 0s16 7 24 0 16-7 24 0"/>' +
      '<path d="M17 54c4-5 11-5 15 0" opacity=".55"/>' +
      '</svg>',
    toast:
      '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<g transform="rotate(-9 48 48)">' +
      '<path d="M20 18h17l-3 25c-1 6-9 6-10 0z"/>' +
      '<path d="M29 49v24M21 74h16"/>' +
      '</g>' +
      '<g transform="rotate(9 48 48)">' +
      '<path d="M76 18H59l3 25c1 6 9 6 10 0z"/>' +
      '<path d="M67 49v24M59 74h16"/>' +
      '</g>' +
      '<path d="M44 13l1.8 4.7L50 19.5l-4.2 1.8L44 26l-1.8-4.7L38 19.5l4.2-1.8z" fill="currentColor" stroke="none"/>' +
      '<circle cx="55" cy="10" r="1.8" fill="currentColor" stroke="none"/>' +
      '<circle cx="33" cy="10" r="1.5" fill="currentColor" stroke="none"/>' +
      '<circle cx="22" cy="16" r="1.4" fill="currentColor" stroke="none" opacity=".6"/>' +
      '</svg>',
    hood:
      '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M48 11c-15 0-25 12-25 28v29c0 8 4 13 12 15l6 2h14l6-2c8-2 12-7 12-15V39c0-16-10-28-25-28Z"/>' +
      '<path d="M36 46c0-8 5-14 12-14s12 6 12 14v5c0 8-5 14-12 14s-12-6-12-14z"/>' +
      '<path d="M41 48c2-2 4-2 6 0M49 48c2-2 4-2 6 0"/>' +
      '<path d="M46 55c1.5 1.5 2.5 1.5 4 0"/>' +
      '<path d="M25 78c7 6 15 8 23 8s16-2 23-8"/>' +
      '<path d="M75 20l2.5 6.5L84 29l-6.5 2.5L75 38l-2.5-6.5L66 29l6.5-2.5z" fill="currentColor" stroke="none"/>' +
      '</svg>',
    poem:
      '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M76 12c-21 4-39 18-47 40l-5 17 17-5c22-7 35-24 39-44"/>' +
      '<path d="M27 73 64 27"/>' +
      '<path d="M45 49c5 2 9 2 14 2M40 59c4 2 8 3 13 2M35 68c3 1 6 2 9 1"/>' +
      '<path d="M75 49l2.2 5.8L83 57l-5.8 2.2L75 65l-2.2-5.8L67 57l5.8-2.2z" fill="currentColor" stroke="none"/>' +
      '<circle cx="79" cy="16" r="2" fill="currentColor" stroke="none"/>' +
      '</svg>',
    circus:
      '<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M48 8v11M48 10c4 2 8 2 12 0v6c-4 2-8 2-12 0"/>' +
      '<path d="M48 18 12 42h72z"/>' +
      '<path d="M12 42c6 8 13 8 18 0 6 8 12 8 18 0 6 8 12 8 18 0 6 8 13 8 18 0"/>' +
      '<path d="M23 47v29h50V47"/>' +
      '<path d="M39 76V60c0-12 18-12 18 0v16M31 42 28 76M65 42l3 34M48 18v24"/>' +
      '<path d="M80 21l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="currentColor" stroke="none"/>' +
      '</svg>'
  };

  const session = {
    view: { name: 'none' },
    storyId: null,
    step: 0,
    answers: {},
    activeResult: null,
    filter: 'all'
  };
  let store = loadStore();
  let toastTimers = [];

  // ---------- Утилиты ----------

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function uiIcon(name, className) {
    const body = UI_ICONS[name] || '';
    return '<svg class="ui-icon' + (className ? ' ' + className : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  function storyIcon(name) {
    return STORY_ICONS[name] || '';
  }

  function wordForm(n, forms) {
    return engine.plural(n, forms);
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function jumpTo(top) {
    const root = document.documentElement;
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, Math.max(0, top));
    root.style.scrollBehavior = previous;
  }

  function formatDate(timestamp, withTime) {
    const date = new Date(Number(timestamp) || Date.now());
    if (Number.isNaN(date.getTime())) return '';
    const options = withTime
      ? { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'long', year: 'numeric' };
    try {
      return new Intl.DateTimeFormat('ru-RU', options).format(date).replace(' г.', '');
    } catch (error) {
      return date.toLocaleDateString('ru-RU');
    }
  }

  function scrollToAnchor(id, behavior) {
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - 88);
    if (behavior === 'smooth' && !reduceMotion) window.scrollTo({ top: top, behavior: 'smooth' });
    else jumpTo(top);
  }

  // ---------- Хранилище ----------

  function cleanAnswers(story, raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    story.questions.forEach(function (question) {
      const value = raw[question.id];
      if (value == null) return;
      out[question.id] = String(value).replace(/\s+/g, ' ').trim().slice(0, 260);
    });
    return out;
  }

  function loadStore() {
    const empty = { drafts: {}, history: [], settings: { adult: false } };
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return empty;
      const data = JSON.parse(raw);
      const drafts = {};
      if (data && data.drafts && typeof data.drafts === 'object') {
        STORIES.forEach(function (story) {
          const draft = data.drafts[story.id];
          if (!draft || typeof draft !== 'object') return;
          drafts[story.id] = {
            answers: cleanAnswers(story, draft.answers),
            step: clamp(parseInt(draft.step, 10) || 0, 0, story.questions.length - 1),
            updatedAt: Number(draft.updatedAt) || Date.now()
          };
        });
      }
      const history = [];
      if (data && Array.isArray(data.history)) {
        data.history.forEach(function (rawItem) {
          if (history.length >= MAX_HISTORY || !rawItem || typeof rawItem !== 'object') return;
          const story = engine.getStory(rawItem.storyId);
          if (!story || typeof rawItem.id !== 'string' || !rawItem.id.trim()) return;
          history.push({
            id: rawItem.id.slice(0, 48),
            storyId: story.id,
            answers: cleanAnswers(story, rawItem.answers),
            variant: ((parseInt(rawItem.variant, 10) || 0) % engine.variantsCount + engine.variantsCount) % engine.variantsCount,
            adult: rawItem.adult === true,
            createdAt: Number(rawItem.createdAt) || Date.now()
          });
        });
      }
      return { drafts: drafts, history: history, settings: { adult: !!(data && data.settings && data.settings.adult === true) } };
    } catch (error) {
      return empty;
    }
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
      return true;
    } catch (error) {
      return false;
    }
  }

  function getDraft(story) {
    const saved = store.drafts[story.id];
    const answers = {};
    story.questions.forEach(function (question) {
      answers[question.id] = saved && saved.answers ? (saved.answers[question.id] || '') : '';
    });
    return {
      answers: answers,
      step: saved ? clamp(Number(saved.step) || 0, 0, story.questions.length - 1) : 0
    };
  }

  function saveCurrentDraft(story) {
    store.drafts[story.id] = {
      answers: cleanAnswers(story, session.answers),
      step: clamp(session.step, 0, story.questions.length - 1),
      updatedAt: Date.now()
    };
    return persist();
  }

  function findHistoryItem(storyId, resultId) {
    return store.history.find(function (item) {
      return item.id === resultId && item.storyId === storyId;
    }) || null;
  }

  function isAdult() {
    return !!(store.settings && store.settings.adult);
  }

  function syncAgeToggle() {
    const adult = isAdult();
    document.body.classList.toggle('adult-mode', adult);
    if (!ageToggle) return;
    ageToggle.setAttribute('aria-pressed', adult ? 'true' : 'false');
    const description = adult ? 'Выключить взрослый режим 18+' : 'Включить взрослый режим 18+';
    ageToggle.setAttribute('aria-label', description);
    ageToggle.title = description;
    const label = ageToggle.querySelector('.age-toggle__label');
    if (label) label.textContent = adult ? '18+ включён' : 'взрослый режим';
  }

  function openAgeDialog() {
    if (!ageDialog || typeof ageDialog.showModal !== 'function') {
      if (window.confirm('Включить режим 18+? В вопросах и текстах появятся алкоголь, постельные намёки и крепкие словечки. Подтвердите, что вам есть 18 лет.')) {
        setAdultMode(true);
      }
      return;
    }
    ageDialog.returnValue = '';
    if (!ageDialog.open) ageDialog.showModal();
  }

  function syncAdultFromItem(item) {
    const adult = !!(item && item.adult);
    if (!store.settings) store.settings = { adult: false };
    if (store.settings.adult !== adult) {
      store.settings.adult = adult;
      persist();
    }
    syncAgeToggle();
  }

  function setAdultMode(next) {
    next = !!next;
    if (!store.settings) store.settings = { adult: false };
    if (isAdult() === next) {
      syncAgeToggle();
      return;
    }
    store.settings.adult = next;
    persist();
    syncAgeToggle();
    const message = next
      ? 'Режим 18+ включён: вопросы и тексты стали острее.'
      : 'Режим 18+ выключен: снова добрый юмор.';
    const y = window.scrollY;
    if (session.view.name === 'home') {
      renderHome();
      jumpTo(y);
    } else if (session.view.name === 'create') {
      renderCreate();
      jumpTo(y);
    } else if (session.view.name === 'ready' && session.activeResult) {
      const item = session.activeResult;
      const story = engine.getStory(item.storyId);
      if (story) {
        item.adult = next;
        const storedItem = store.history.find(function (entry) { return entry.id === item.id; });
        if (storedItem) storedItem.adult = next;
        persist();
        renderReady(story, item);
        jumpTo(y);
      }
    }
    showToast(message);
  }

  // ---------- Проверка ответов ----------

  function validateAnswer(question, rawValue) {
    if (question.type === 'choice') {
      const value = String(rawValue == null ? '' : rawValue);
      return question.options.some(function (option) { return option.value === value; })
        ? ''
        : 'Выберите один из вариантов — без оценок тут не обойтись.';
    }
    const value = String(rawValue == null ? '' : rawValue).replace(/\s+/g, ' ').trim();
    if (!value) {
      return question.type === 'number'
        ? 'Введите число от ' + question.min + ' до ' + question.max + '.'
        : 'Здесь пока пусто. Напишите хоть что-нибудь — правильных ответов всё равно нет.';
    }
    if (question.type === 'number') {
      if (!/^\d+$/.test(value)) {
        return 'Введите целое число от ' + question.min + ' до ' + question.max + '.';
      }
      const number = Number(value);
      if (number < question.min || number > question.max) {
        return 'Число должно быть от ' + question.min + ' до ' + question.max + '.';
      }
      return '';
    }
    if (!engine.clean(value)) {
      return 'Добавьте к ответу хотя бы одно слово или цифру.';
    }
    if (question.maxLength && value.length > question.maxLength) {
      return 'Слишком длинно. Уложитесь в ' + question.maxLength + ' знаков — остальное читатель додумает.';
    }
    return '';
  }

  function normalizeAnswer(question, value) {
    const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    if (question.type === 'number') return String(Number(text));
    return text;
  }

  function missingStep(story, answers, questions) {
    const list = questions || story.questions;
    for (let i = 0; i < list.length; i += 1) {
      if (validateAnswer(list[i], answers[list[i].id])) return i;
    }
    return -1;
  }

  // ---------- Уведомления ----------

  function showToast(message) {
    toastTimers.forEach(function (timer) { window.clearTimeout(timer); });
    toastTimers = [];
    toastEl.textContent = message;
    toastEl.hidden = false;
    // Даём браузеру отрисовать элемент до включения перехода.
    window.requestAnimationFrame(function () {
      toastEl.classList.add('is-visible');
    });
    toastTimers.push(window.setTimeout(function () {
      toastEl.classList.remove('is-visible');
      toastTimers.push(window.setTimeout(function () {
        toastEl.hidden = true;
      }, reduceMotion ? 0 : 240));
    }, 3000));
  }

  // ---------- Главная ----------

  function heroArtHTML() {
    return '' +
      '<div class="hero-art">' +
        '<div class="hero-art__backdrop" aria-hidden="true"></div>' +
        '<span class="hero-art__star hero-art__star--one" aria-hidden="true">✦</span>' +
        '<span class="hero-art__star hero-art__star--two" aria-hidden="true">✦</span>' +
        '<span class="hero-art__star hero-art__star--three" aria-hidden="true">✧</span>' +
        '<article class="paper-preview" aria-hidden="true">' +
          '<div class="paper-preview__top"><span>Письмо № 001</span><span>Великий Устюг</span></div>' +
          '<div class="paper-preview__stamp"><span>ПОЧТА<br>ДЕДА МОРОЗА</span>' +
            '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">' +
              '<path d="M20 4v32M6 12l28 16M34 12 6 28M20 9l4 7M20 9l-4 7M20 31l4-7M20 31l-4-7M9 17l7-3M31 17l-7-3M9 23l7 3M31 23l-7 3"/>' +
            '</svg>' +
          '</div>' +
          '<p class="paper-preview__hello">Здравствуй,<br>Дедушка Мороз!</p>' +
          '<p>В этом году я особенно горжусь тем, что <mark>научился печь хлеб</mark>.</p>' +
          '<p>Главный пункт заказа: <mark>мир во всём мире и запас тёплых носков</mark>.</p>' +
          '<div class="paper-preview__sign"><span>С уважением и верой в чудеса,</span><strong>Саша</strong></div>' +
        '</article>' +
        '<div class="hero-note" aria-hidden="true">' +
          '<span class="hero-note__label">Объяснительная</span>' +
          '<strong>«Будильник объявил забастовку»</strong>' +
          '<span class="hero-note__ok">' + uiIcon('check') + ' причина уважительная</span>' +
        '</div>' +
        '<div class="hero-seal" aria-hidden="true">' +
          '<svg viewBox="0 0 120 120" aria-hidden="true">' +
            '<defs><path id="seal-circle" d="M60,60 m-43,0 a43,43 0 1,1 86,0 a43,43 0 1,1 -86,0"/></defs>' +
            '<text><textPath href="#seal-circle" startOffset="0">ШУТКОГРАФ • ИСТОРИИ ИЗ ВАШИХ СЛОВ • </textPath></text>' +
            '<path d="M60 42l4.5 13 13 4.5-13 4.5L60 77l-4.5-13-13-4.5 13-4.5z" fill="currentColor"/>' +
          '</svg>' +
        '</div>' +
      '</div>';
  }

  function storyCardHTML(story, index) {
    const questionCount = story.questions.length;
    const adult = isAdult();
    const hidden = session.filter !== 'all' && session.filter !== story.category;
    return '' +
      '<article class="story-card tone-' + story.tone + '" data-category="' + esc(story.category) + '"' + (hidden ? ' hidden' : '') + '>' +
        '<a class="story-card__link" href="#/create/' + encodeURIComponent(story.id) + '" aria-label="Начать историю: ' + esc(story.title) + (adult ? ' (режим 18+)' : '') + '">' +
          '<div class="story-card__top"><span class="story-card__no">' + pad2(index + 1) + '</span><span class="story-card__cat">' + esc(story.categoryLabel) + (adult ? ' · 18+' : '') + '</span></div>' +
          '<div class="story-card__icon">' + storyIcon(story.icon) + '</div>' +
          '<div class="story-card__content">' +
            (story.badge ? '<span class="story-card__badge">' + esc(story.badge) + '</span>' : '') +
            '<h3>' + esc(story.title) + '</h3>' +
            '<p>' + esc(story.teaser) + '</p>' +
          '</div>' +
          '<div class="story-card__foot">' +
            '<span>' + questionCount + ' ' + wordForm(questionCount, ['вопрос', 'вопроса', 'вопросов']) + ' · ' + esc(story.time) + '</span>' +
            '<span class="story-card__go">Начать ' + uiIcon('arrowUpRight') + '</span>' +
          '</div>' +
        '</a>' +
      '</article>';
  }

  function recentHTML() {
    if (!store.history.length) return '';
    const cards = store.history.map(function (item) {
      const story = engine.getStory(item.storyId);
      if (!story) return '';
      let excerpt = '';
      try {
        const result = engine.generate(item.storyId, item.answers, item.variant, !!item.adult);
        excerpt = result.paragraphs && result.paragraphs[0] ? result.paragraphs[0] : '';
      } catch (error) {
        excerpt = story.teaser;
      }
      if (excerpt.length > 112) excerpt = excerpt.slice(0, 110).replace(/\s+\S*$/, '') + '…';
      return '' +
        '<button class="recent-card tone-' + story.tone + '" type="button" data-open-result="' + esc(item.id) + '">' +
          '<span class="recent-card__icon">' + storyIcon(story.icon) + '</span>' +
          '<span class="recent-card__body">' +
            '<span class="recent-card__title">' + esc(story.title) + (item.adult ? ' <span class="age-chip">18+</span>' : '') + '</span>' +
            '<span class="recent-card__excerpt">' + esc(excerpt) + '</span>' +
            '<span class="recent-card__date">' + esc(formatDate(item.createdAt, true)) + '</span>' +
          '</span>' +
          uiIcon('arrowUpRight') +
        '</button>';
    }).join('');
    return '' +
      '<section class="recent" id="recent" aria-labelledby="recent-title">' +
        '<div class="container">' +
          '<div class="recent__panel">' +
            '<div class="recent__head">' +
              '<div>' +
                '<p class="eyebrow"><span class="eyebrow__mark" aria-hidden="true"></span>Ваша мастерская</p>' +
                '<h2 id="recent-title">Недавние истории</h2>' +
              '</div>' +
              '<button class="text-btn text-btn--danger" type="button" data-clear-history>' + uiIcon('trash') + ' Очистить</button>' +
            '</div>' +
            '<div class="recent__list">' + cards + '</div>' +
          '</div>' +
        '</div>' +
      '</section>';
  }

  function homeHTML() {
    const adult = isAdult();
    const filters = CATEGORIES.map(function (category) {
      const active = session.filter === category.id;
      return '<button class="filter" type="button" data-filter="' + esc(category.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(category.label) + '</button>';
    }).join('');
    const cards = STORIES.map(storyCardHTML).join('');
    const shown = session.filter === 'all'
      ? STORIES.length
      : STORIES.filter(function (story) { return story.category === session.filter; }).length;
    const tickerItems = STORIES.map(function (story) { return '<span>' + esc(story.title) + '</span><i>✦</i>'; }).join('');
    const heroLead = 'Ответьте на несколько простых вопросов — «Шуткограф» превратит их в письмо Деду Морозу, объяснительную для начальника, сказку или стишок. ' +
      (adult ? 'Смешно, с перчинкой и без нейросетей.' : 'Смешно, по-доброму и без нейросетей.');
    const adultNote = adult
      ? '<div class="adult-note"><span class="adult-note__badge">18+</span><p><strong>Взрослый режим включён.</strong> Вопросы и тексты стали острее: алкоголь, постельные намёки, крепкие словечки и семейные тайны. Переключить можно в любой момент.</p></div>'
      : '';
    return '' +
      '<section class="hero" aria-labelledby="hero-title">' +
        '<div class="container hero__grid">' +
          '<div class="hero__copy">' +
            '<p class="eyebrow hero__eyebrow"><span class="eyebrow__mark" aria-hidden="true"></span>Генератор шуточных историй' + (adult ? ' · 18+' : '') + '</p>' +
            '<h1 class="hero__title" id="hero-title">' +
              '<span>Пара ответов —</span>' +
              '<span>и <span class="scribble">история<svg viewBox="0 0 260 22" preserveAspectRatio="none" aria-hidden="true"><path d="M5 14C53 4 116 3 170 9c28 3 56 2 85-2"/><path d="M35 19c47-4 96-4 143-1"/></svg></span></span>' +
              '<span>готова.</span>' +
            '</h1>' +
            '<p class="hero__lead">' + heroLead + '</p>' +
            '<div class="hero__actions">' +
              '<a class="btn btn--primary btn--lg" href="#stories">Выбрать историю ' + uiIcon('arrowDown') + '</a>' +
              '<button class="btn btn--quiet btn--lg btn--lucky" type="button" data-lucky title="Собрать случайную историю из готовых ответов">' + uiIcon('sparkles') + ' Мне повезёт</button>' +
            '</div>' +
            '<ul class="hero__facts" aria-label="Коротко о генераторе">' +
              '<li><strong>9</strong><span>сюжетов на выбор</span></li>' +
              '<li><strong>6–8</strong><span>вопросов в каждом</span></li>' +
              '<li><strong>0 ₽</strong><span>и ни одной регистрации</span></li>' +
            '</ul>' +
          '</div>' +
          heroArtHTML() +
        '</div>' +
      '</section>' +

      '<div class="ticker-wrap" aria-hidden="true"><div class="ticker"><div class="ticker__track"><div class="ticker__group">' + tickerItems + '</div><div class="ticker__group">' + tickerItems + '</div></div></div></div>' +

      '<section class="how" id="how" aria-labelledby="how-title">' +
        '<div class="container">' +
          '<div class="how__head">' +
            '<div>' +
              '<p class="eyebrow"><span class="eyebrow__mark" aria-hidden="true"></span>Как это работает</p>' +
              '<h2 id="how-title">Три шага — <em>и текст готов.</em></h2>' +
            '</div>' +
            '<p class="how__aside">Никаких правильных ответов и сложных настроек. Чем неожиданнее деталь — тем вкуснее история.</p>' +
          '</div>' +
          '<ol class="how__steps">' +
            '<li class="how__step"><span class="how__num">01</span><div><h3>Выбираете сюжет</h3><p>Письмо Деду Морозу, объяснительная, Красная Шапочка, стишок — найдите повод, который ближе именно вам.</p></div></li>' +
            '<li class="how__step"><span class="how__num">02</span><div><h3>Отвечаете на вопросы</h3><p>Шесть-восемь коротких вопросов. Можно отвечать серьёзно, а можно довериться кнопке «Мне повезёт».</p></div></li>' +
            '<li class="how__step"><span class="how__num">03</span><div><h3>Забираете историю</h3><p>Готовый текст можно скопировать, скачать или отправить друзьям. А ещё — переиграть и получить другой вариант.</p></div></li>' +
          '</ol>' +
          '<p class="how__privacy">' + uiIcon('lock') + ' Всё происходит прямо в вашем браузере: ответы и готовые тексты никуда не отправляются.</p>' +
        '</div>' +
      '</section>' +

      '<section class="stories" id="stories" aria-labelledby="stories-title">' +
        '<div class="container">' +
          '<div class="stories__head">' +
            '<div>' +
              '<p class="eyebrow"><span class="eyebrow__mark" aria-hidden="true"></span>Выбирайте повод</p>' +
              '<h2 id="stories-title">Какая история <em>сегодня?</em></h2>' +
            '</div>' +
            '<p class="stories__intro">' + (adult ? 'Взрослый режим включён: вопросы и тексты с перчинкой. Выберите настроение и начинайте.' : 'Все сюжеты уже внутри сайта — без ожидания ответа и подписки. Выберите настроение и начинайте.') + '</p>' +
          '</div>' +
          adultNote +
          '<div class="stories__bar">' +
            '<div class="filters" id="filters" role="group" aria-label="Фильтр историй по поводу">' + filters + '</div>' +
            '<span class="stories__count" id="stories-count" aria-live="polite">' + (session.filter === 'all' ? 'Все ' + STORIES.length + ' историй' : 'Показано ' + shown + ' из ' + STORIES.length) + '</span>' +
          '</div>' +
          '<div class="stories__grid" id="story-grid">' + cards + '</div>' +
        '</div>' +
      '</section>' +
      recentHTML();
  }

  function renderHome(options) {
    options = options || {};
    const scrollY = window.scrollY;
    syncAgeToggle();
    session.view = { name: 'home' };
    session.storyId = null;
    session.activeResult = null;
    document.title = 'Шуткограф — генератор шуточных писем и историй';
    app.innerHTML = homeHTML();
    if (options.preserveScroll) jumpTo(scrollY);
  }

  function setFilter(filterId) {
    if (!CATEGORIES.some(function (category) { return category.id === filterId; })) return;
    session.filter = filterId;
    document.querySelectorAll('[data-filter]').forEach(function (button) {
      button.setAttribute('aria-pressed', button.dataset.filter === filterId ? 'true' : 'false');
    });
    let shown = 0;
    document.querySelectorAll('.story-card').forEach(function (card) {
      const matches = filterId === 'all' || card.dataset.category === filterId;
      card.hidden = !matches;
      if (matches) shown += 1;
    });
    const counter = document.getElementById('stories-count');
    if (counter) {
      counter.textContent = filterId === 'all'
        ? 'Все ' + STORIES.length + ' историй'
        : 'Показано ' + shown + ' из ' + STORIES.length;
    }
  }

  // ---------- Мастер вопросов ----------

  function renderField(question, value) {
    const safeValue = esc(value || '');
    if (question.type === 'choice') {
      const options = question.options.map(function (option, index) {
        const id = 'choice-' + question.id + '-' + index;
        const checked = String(value) === String(option.value) ? ' checked' : '';
        return '' +
          '<label class="choice" for="' + id + '">' +
            '<input type="radio" id="' + id + '" name="answer" value="' + esc(option.value) + '"' + checked + '>' +
            '<span class="choice__box">' +
              '<span class="choice__stars" aria-hidden="true">' + esc(option.label) + '</span>' +
              '<span class="choice__note">' + esc(option.note) + '</span>' +
            '</span>' +
          '</label>';
      }).join('');
      return '<div class="choice-grid" role="radiogroup" aria-labelledby="question-label">' + options + '</div>';
    }
    if (question.type === 'number') {
      return '<input class="text-input text-input--number" id="answer" name="answer" type="number" inputmode="numeric" pattern="[0-9]*" min="' + question.min + '" max="' + question.max + '" value="' + safeValue + '" placeholder="' + esc(question.placeholder || '') + '" aria-describedby="answer-hint answer-error" autocomplete="off" required>';
    }
    return '<input class="text-input" id="answer" name="answer" type="text" value="' + safeValue + '" placeholder="' + esc(question.placeholder || '') + '" maxlength="' + (question.maxLength || 90) + '" aria-describedby="answer-hint answer-error" autocomplete="off" autocapitalize="sentences" required>';
  }

  function stepLinksHTML(questions, currentStep) {
    return questions.map(function (question, index) {
      const answer = session.answers[question.id];
      const done = !validateAnswer(question, answer) && String(answer == null ? '' : answer).trim() !== '';
      const current = index === currentStep;
      const canOpen = index <= currentStep || done;
      const dot = done && !current ? uiIcon('check') : String(index + 1);
      return '' +
        '<li>' +
          '<button class="step-link' + (current ? ' is-current' : '') + (done ? ' is-done' : '') + '" type="button" data-step="' + index + '"' + (canOpen ? '' : ' disabled') + (current ? ' aria-current="step"' : '') + '>' +
            '<span class="step-link__dot">' + dot + '</span>' +
            '<span>' + esc(question.short) + '</span>' +
          '</button>' +
        '</li>';
    }).join('');
  }

  function wizardHTML(story, questions) {
    const adult = isAdult();
    const total = questions.length;
    const step = clamp(session.step, 0, total - 1);
    const question = questions[step];
    const answer = session.answers[question.id] || '';
    const titleTag = question.type === 'choice' ? 'h2' : 'label';
    const titleAttrs = question.type === 'choice' ? ' id="question-label"' : ' for="answer" id="question-label"';
    const isLast = step === total - 1;
    return '' +
      '<section class="wizard tone-' + story.tone + '" aria-labelledby="wizard-title">' +
        '<div class="container">' +
          '<div class="wizard__bar">' +
            '<a class="back-link" href="#/">' + uiIcon('arrowLeft') + ' Все истории</a>' +
            '<span class="wizard__hintbar">' + uiIcon('sparkles') + (adult ? ' Взрослый режим: без мата, но с перчинкой' : ' Здесь нет неправильных ответов') + '</span>' +
          '</div>' +
          '<div class="wizard__grid">' +
            '<div class="wizard-side">' +
              '<div class="wizard-side__art">' +
                '<span class="wizard-side__icon">' + storyIcon(story.icon) + '</span>' +
                '<span class="wizard-side__stamp">' + esc(story.tagline) + '</span>' +
              '</div>' +
              '<p class="eyebrow">' + esc((adult ? '18+ · ' : '') + story.categoryLabel) + ' · ' + esc(story.time) + '</p>' +
              '<h1 id="wizard-title">' + esc(story.title) + '</h1>' +
              '<p class="wizard-side__tagline">' + esc(story.teaser) + '</p>' +
              '<ol class="step-list" id="step-list" aria-label="Вопросы истории">' + stepLinksHTML(questions, step) + '</ol>' +
              '<button class="wizard-side__sample" type="button" data-start-example>' + uiIcon('sparkles') + ' Собрать пример целиком</button>' +
            '</div>' +
            '<div class="wizard-main" id="wizard-main">' +
              '<div class="wizard-progress">' +
                '<span>Шаг <strong>' + (step + 1) + '</strong> из ' + total + '</span>' +
                '<div class="wizard-progress__track" role="progressbar" aria-label="Пройдено вопросов" aria-valuemin="1" aria-valuemax="' + total + '" aria-valuenow="' + (step + 1) + '"><span style="width:' + Math.round(((step + 1) / total) * 100) + '%"></span></div>' +
              '</div>' +
              '<form class="question-card" id="question-form" novalidate>' +
                '<span class="question-card__ghost" aria-hidden="true">' + pad2(step + 1) + '</span>' +
                '<p class="question-card__kicker">Вопрос ' + (step + 1) + ' <span>/ ' + total + '</span></p>' +
                '<' + titleTag + ' class="question-card__title"' + titleAttrs + '>' + esc(question.title) + '</' + titleTag + '>' +
                '<p class="question-card__hint" id="answer-hint">' + esc(question.hint) + '</p>' +
                '<div class="question-card__field">' + renderField(question, answer) + '</div>' +
                '<button class="sample-link" type="button" data-fill-sample>' + uiIcon('sparkles') + ' Мне повезёт — подставить пример</button>' +
                '<p class="field-error" id="answer-error" role="alert"></p>' +
                '<div class="question-card__actions">' +
                  (step > 0 ? '<button class="btn btn--quiet" type="button" data-prev>' + uiIcon('arrowLeft') + ' Назад</button>' : '') +
                  '<button class="btn btn--primary" type="submit">' + (isLast ? 'Сотворить историю ' + uiIcon('sparkles') : 'Дальше ' + uiIcon('arrowRight')) + '</button>' +
                '</div>' +
              '</form>' +
            '</div>' +
          '</div>' +
          '<p class="wizard-footnote">' + uiIcon('lock') + (adult ? ' Черновик сохраняется в браузере. Взрослый режим можно выключить в шапке.' : ' Черновик сохраняется только в этом браузере. Ничего не отправляется на сервер.') + '</p>' +
        '</div>' +
      '</section>';
  }

  function renderCreate(options) {
    options = options || {};
    const story = engine.getStory(session.storyId);
    if (!story) return;
    syncAgeToggle();
    const questions = engine.getQuestions(story, isAdult());
    session.step = clamp(session.step, 0, questions.length - 1);
    document.title = '«' + story.title + '»' + (isAdult() ? ' (18+)' : '') + ' — Шуткограф';
    app.innerHTML = wizardHTML(story, questions);
    document.body.dataset.view = 'create';
    mountWizard(story, options);
  }

  function mountWizard(story, options) {
    const questions = engine.getQuestions(story, isAdult());
    const form = document.getElementById('question-form');
    const prev = form.querySelector('[data-prev]');
    const fill = form.querySelector('[data-fill-sample]');
    const errorEl = document.getElementById('answer-error');
    const field = form.querySelector('[name="answer"]');
    const question = questions[session.step];
    const stepLink = form.closest('.wizard').querySelector('.step-link.is-current');

    function currentValue() {
      if (question.type === 'choice') {
        const checked = form.querySelector('input[name="answer"]:checked');
        return checked ? checked.value : '';
      }
      return field ? field.value : '';
    }

    function updateDraft(value) {
      session.answers[question.id] = value;
      saveCurrentDraft(story);
      const done = validateAnswer(question, value) === '' && String(value).trim() !== '';
      if (stepLink) {
        stepLink.classList.toggle('is-done', done);
        const dot = stepLink.querySelector('.step-link__dot');
        if (dot) dot.innerHTML = String(session.step + 1);
        // Текущий шаг всегда показывает свой номер, остальные — галочку после заполнения.
      }
      if (errorEl && errorEl.textContent) {
        errorEl.textContent = '';
      }
      const group = form.querySelector('.choice-grid');
      if (group) group.removeAttribute('aria-invalid');
      if (question.type !== 'choice' && field) field.removeAttribute('aria-invalid');
    }

    function showError(message) {
      if (errorEl) errorEl.textContent = message;
      if (question.type === 'choice') {
        const group = form.querySelector('.choice-grid');
        if (group) group.setAttribute('aria-invalid', 'true');
      } else if (field) {
        field.setAttribute('aria-invalid', 'true');
        field.focus({ preventScroll: true });
      }
    }

    function focusFirstField() {
      if (question.type === 'choice') {
        const chosen = form.querySelector('input[name="answer"]:checked') || form.querySelector('input[name="answer"]');
        if (chosen) chosen.focus({ preventScroll: true });
      } else if (field) {
        field.focus({ preventScroll: true });
      }
    }

    function scrollWizardIntoView() {
      if (options.scrollToQuestion) {
        const main = document.getElementById('wizard-main');
        if (main) {
          const top = main.getBoundingClientRect().top + window.scrollY - 86;
          jumpTo(top);
        }
      }
    }

    form.addEventListener('input', function (event) {
      if (event.target && event.target.name === 'answer') updateDraft(event.target.value);
    });

    form.addEventListener('change', function (event) {
      if (event.target && event.target.name === 'answer') updateDraft(event.target.value);
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const value = currentValue();
      const problem = validateAnswer(question, value);
      if (problem) {
        showError(problem);
        if (question.type !== 'choice' && field) field.focus({ preventScroll: true });
        return;
      }
      session.answers[question.id] = normalizeAnswer(question, value);
      if (session.step < questions.length - 1) {
        session.step += 1;
        saveCurrentDraft(story);
        renderCreate({ scrollToQuestion: true, focusField: true });
        return;
      }
      const normalized = {};
      questions.forEach(function (item) {
        normalized[item.id] = normalizeAnswer(item, session.answers[item.id]);
      });
      const result = createStoryResult(story, normalized);
      if (!result.ok) {
        session.step = result.step;
        renderCreate({ scrollToQuestion: true, focusField: true });
      }
    });

    if (prev) {
      prev.addEventListener('click', function () {
        session.step = Math.max(0, session.step - 1);
        saveCurrentDraft(story);
        renderCreate({ scrollToQuestion: true, focusField: true });
      });
    }

    if (fill) {
      fill.addEventListener('click', function () {
        let sample = question.sample;
        if (question.type === 'choice') {
          const allOptions = question.options;
          sample = allOptions.some(function (option) { return option.value === sample; })
            ? sample
            : allOptions[Math.floor(Math.random() * allOptions.length)].value;
          const radio = form.querySelector('input[name="answer"][value="' + sample + '"]');
          if (radio) radio.checked = true;
        } else if (field) {
          field.value = sample || '';
        }
        updateDraft(sample || '');
        if (errorEl) errorEl.textContent = '';
        if (field) field.removeAttribute('aria-invalid');
        const group = form.querySelector('.choice-grid');
        if (group) group.removeAttribute('aria-invalid');
        if (!options.focusField) focusFirstField();
      });
    }

    const stepList = document.getElementById('step-list');
    if (stepList) {
      stepList.addEventListener('click', function (event) {
        const button = event.target.closest('[data-step]');
        if (!button || button.disabled) return;
        const nextStep = Number(button.dataset.step);
        if (!Number.isInteger(nextStep) || nextStep < 0 || nextStep >= questions.length) return;
        session.step = nextStep;
        saveCurrentDraft(story);
        renderCreate({ scrollToQuestion: true, focusField: true });
      });
    }

    scrollWizardIntoView();
    if (options.focusField) {
      window.requestAnimationFrame(focusFirstField);
    } else if (!reduceMotion) {
      // При первом открытии шага оставляем фокус там, куда его поставил браузер.
    }
  }

  // ---------- Создание результата ----------

  function createStoryResult(story, answers) {
    const adult = isAdult();
    const questions = engine.getQuestions(story, adult);
    const problemStep = missingStep(story, answers, questions);
    if (problemStep >= 0) return { ok: false, step: problemStep };
    const normalized = {};
    questions.forEach(function (question) {
      normalized[question.id] = normalizeAnswer(question, answers[question.id]);
    });
    const variant = Math.floor(Math.random() * engine.variantsCount);
    const item = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      storyId: story.id,
      answers: normalized,
      variant: variant,
      adult: adult,
      createdAt: Date.now()
    };
    store.drafts[story.id] = { answers: normalized, step: 0, updatedAt: Date.now() };
    store.history = [item].concat(store.history.filter(function (old) { return old.id !== item.id; })).slice(0, MAX_HISTORY);
    persist();
    session.activeResult = item;
    session.answers = normalized;
    const destination = '#/ready/' + encodeURIComponent(story.id) + '/' + encodeURIComponent(item.id);
    if (window.location.hash === destination) {
      renderReady(story, item);
      jumpTo(0);
    } else {
      window.location.hash = destination;
    }
    return { ok: true, item: item };
  }

  function sampleAnswers(story) {
    const answers = {};
    engine.getQuestions(story, isAdult()).forEach(function (question) {
      let sample = question.sample;
      if (question.type === 'choice' && !question.options.some(function (option) { return option.value === sample; })) {
        sample = question.options[0].value;
      }
      answers[question.id] = String(sample == null ? '' : sample);
    });
    return answers;
  }

  function startWithSamples(storyId) {
    const story = engine.getStory(storyId);
    if (!story) return;
    const answers = sampleAnswers(story);
    const problemStep = missingStep(story, answers, engine.getQuestions(story, isAdult()));
    if (problemStep >= 0) return;
    createStoryResult(story, answers);
  }

  // ---------- Результат ----------

  function resultSheetHTML(story, result, item) {
    const paragraphs = (result.paragraphs || []).map(function (paragraph) {
      return '<p>' + esc(paragraph) + '</p>';
    }).join('');
    const stamp = story.stamp || ['СОЧИНЕНО', 'С ЮМОРОМ'];
    return '' +
      '<article class="result-sheet tone-' + story.tone + '" id="result-sheet" aria-label="Готовая история «' + esc(story.title) + '»">' +
        '<div class="result-sheet__watermark">' + storyIcon(story.icon) + '</div>' +
        '<header class="result-sheet__top"><span>Шуткограф · архив историй</span><span>№ ' + esc(String(item.id).slice(-4).toUpperCase()) + '</span></header>' +
        '<div class="result-sheet__meta"><span>' + esc(story.categoryLabel) + (item.adult ? ' <b class="age-chip">18+</b>' : '') + '</span><time datetime="' + esc(new Date(item.createdAt).toISOString()) + '">' + esc(formatDate(item.createdAt, false)) + '</time></div>' +
        '<h2 class="result-sheet__title">' + esc(result.title) + '</h2>' +
        (result.subtitle ? '<p class="result-sheet__subtitle">' + esc(result.subtitle) + '</p>' : '') +
        '<div class="result-sheet__flourish" aria-hidden="true">' + uiIcon('sparkles') + '</div>' +
        (result.greeting ? '<p class="result-letter__greeting">' + esc(result.greeting) + '</p>' : '') +
        '<div class="result-letter">' + paragraphs + '</div>' +
        (result.signature ? '<div class="result-letter__signature">' + esc(result.signature).replace(/\n/g, '<br>') + '</div>' : '') +
        (result.ps ? '<p class="result-letter__ps">' + esc(result.ps) + '</p>' : '') +
        '<div class="result-sheet__stamp" aria-hidden="true"><span>' + esc(stamp[0]) + '</span><strong>' + esc(stamp[1]) + '</strong></div>' +
      '</article>';
  }

  function nextStoriesHTML(currentStory, adult) {
    const others = STORIES.filter(function (story) { return story.id !== currentStory.id; });
    const start = STORIES.indexOf(currentStory) % others.length;
    const picks = [others[start], others[(start + 1) % others.length], others[(start + 2) % others.length]];
    return picks.map(function (story) {
      return '' +
        '<a class="next-card tone-' + story.tone + '" href="#/create/' + encodeURIComponent(story.id) + '" aria-label="Открыть историю: ' + esc(story.title) + (adult ? ' (режим 18+)' : '') + '">' +
          '<span class="next-card__icon">' + storyIcon(story.icon) + '</span>' +
          '<span class="next-card__text"><span class="next-card__cat">' + esc(story.categoryLabel) + (adult ? ' · 18+' : '') + '</span><span class="next-card__title">' + esc(story.title) + '</span></span>' +
          uiIcon('arrowUpRight') +
        '</a>';
    }).join('');
  }

  function resultHTML(story, result, item) {
    const adult = !!item.adult;
    return '' +
      '<section class="result-screen tone-' + story.tone + '" aria-labelledby="result-heading">' +
        '<div class="container">' +
          '<div class="result-head">' +
            '<p class="eyebrow"><span class="eyebrow__mark" aria-hidden="true"></span>' + (adult ? '18+ · взрослая история готова' : 'История готова') + '</p>' +
            '<h1 id="result-heading" tabindex="-1">Готово! <em>Можно смеяться.</em></h1>' +
            '<p class="result-head__lead">' + (adult ? 'Текст получился из ваших ответов и щепотки взрослого вдохновения. Если улыбнулись хотя бы раз — считайте, всё удалось.' : 'Текст получился из ваших ответов и щепотки вдохновения. Если улыбнулись хотя бы раз — считайте, всё удалось.') + '</p>' +
          '</div>' +
          '<div class="result-layout">' +
            resultSheetHTML(story, result, item) +
            '<div class="result-tools" role="group" aria-label="Что сделать с историей">' +
              '<p class="result-tools__eyebrow">' + (adult ? 'Взрослая версия — 18+' : 'Забрать с собой') + '</p>' +
              '<button class="btn btn--primary btn--full" type="button" id="copy-story">' + uiIcon('copy') + ' Скопировать текст</button>' +
              '<button class="btn btn--outline btn--full" type="button" id="reroll-story">' + uiIcon('shuffle') + ' Другой вариант</button>' +
              '<button class="btn btn--outline btn--full" type="button" id="download-story">' + uiIcon('download') + ' Скачать .txt</button>' +
              '<button class="btn btn--outline btn--full" type="button" id="share-story">' + uiIcon('share') + ' Поделиться</button>' +
              '<button class="btn btn--quiet btn--full result-tools__edit" type="button" id="edit-answers">' + uiIcon('edit') + ' Изменить ответы</button>' +
              '<p class="result-tools__note">' + uiIcon('lock') + '<span>История и черновик хранятся только в вашем браузере. Отправляйте текст только тем, кому доверяете.</span></p>' +
            '</div>' +
          '</div>' +
          '<div class="result-next">' +
            '<div class="result-next__head">' +
              '<div><p class="eyebrow"><span class="eyebrow__mark" aria-hidden="true"></span>Ещё один повод улыбнуться</p><h2>А теперь — <em>ещё одну?</em></h2></div>' +
              '<a class="back-link" href="#stories">Все истории ' + uiIcon('arrowUpRight') + '</a>' +
            '</div>' +
            '<div class="result-next__grid">' + nextStoriesHTML(story, adult) + '</div>' +
          '</div>' +
        '</div>' +
      '</section>';
  }

  function renderReady(story, item, options) {
    options = options || {};
    syncAdultFromItem(item);
    session.view = { name: 'ready' };
    session.storyId = story.id;
    session.activeResult = item;
    session.answers = Object.assign({}, item.answers);
    session.step = 0;
    const result = engine.generate(story.id, item.answers, item.variant, !!item.adult);
    document.title = '«' + story.title + '»' + (item.adult ? ' (18+)' : '') + ' — готово! | Шуткограф';
    app.innerHTML = resultHTML(story, result, item);
    document.body.dataset.view = 'ready';
    mountResult(story, item, result);
    if (options.focusHeading) {
      const heading = document.getElementById('result-heading');
      if (heading) heading.focus({ preventScroll: true });
    }
  }

  async function copyPlainText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {
        // Ниже — запасной способ для браузеров без разрешения на буфер обмена.
      }
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch (error) {
      copied = false;
    }
    area.remove();
    return copied;
  }

  function downloadTextFile(filename, text) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function mountResult(story, item, result) {
    const adult = !!item.adult;
    const text = engine.formatAsText(story.title, result, adult);
    const copyButton = document.getElementById('copy-story');
    const rerollButton = document.getElementById('reroll-story');
    const downloadButton = document.getElementById('download-story');
    const shareButton = document.getElementById('share-story');
    const editButton = document.getElementById('edit-answers');

    if (copyButton) {
      copyButton.addEventListener('click', async function () {
        const copied = await copyPlainText(text);
        if (copied) showToast('Скопировано — можно отправлять!');
        else showToast('Не удалось скопировать. Выделите текст письма вручную.');
      });
    }

    if (rerollButton) {
      rerollButton.addEventListener('click', function () {
        const y = window.scrollY;
        item.variant = (item.variant + 1) % engine.variantsCount;
        const storedItem = store.history.find(function (entry) { return entry.id === item.id; });
        if (storedItem) storedItem.variant = item.variant;
        persist();
        renderReady(story, item);
        jumpTo(y);
        const freshButton = document.getElementById('reroll-story');
        if (freshButton) freshButton.focus({ preventScroll: true });
        showToast('Вот ещё один вариант — смысл тот же, слова другие.');
      });
    }

    if (downloadButton) {
      downloadButton.addEventListener('click', function () {
        downloadTextFile('shutkograf-' + (adult ? '18plus-' : '') + story.id + '.txt', text);
        showToast('Файл сохранён. Ищите его в загрузках.');
      });
    }

    if (shareButton) {
      shareButton.addEventListener('click', async function () {
        if (navigator.share) {
          try {
            await navigator.share({ title: story.title + ' — Шуткограф' + (adult ? ' · 18+' : ''), text: text });
            return;
          } catch (error) {
            if (error && error.name === 'AbortError') return;
          }
        }
        const copied = await copyPlainText(text);
        if (copied) {
          showToast('Текст скопирован — вставьте его в любимый мессенджер.');
        } else {
          showToast('Не удалось открыть «Поделиться». Скопируйте текст кнопкой выше.');
        }
      });
    }

    if (editButton) {
      editButton.addEventListener('click', function () {
        session.storyId = story.id;
        session.step = 0;
        session.answers = Object.assign({}, item.answers);
        store.drafts[story.id] = { answers: Object.assign({}, item.answers), step: 0, updatedAt: Date.now() };
        persist();
        window.location.hash = '#/create/' + encodeURIComponent(story.id);
      });
    }
  }

  // ---------- Маршрутизация ----------

  function parseRoute() {
    const hash = window.location.hash || '';
    try {
      if (hash.indexOf('#/create/') === 0) {
        const id = decodeURIComponent(hash.slice('#/create/'.length).split('?')[0]);
        return { name: 'create', storyId: id };
      }
      if (hash.indexOf('#/ready/') === 0) {
        const bits = hash.slice('#/ready/'.length).split('/');
        return { name: 'ready', storyId: decodeURIComponent(bits[0] || ''), resultId: decodeURIComponent(bits[1] || '') };
      }
      if (hash.indexOf('#/') === 0) {
        if (hash === '#/') return { name: 'home', anchor: null };
        return { name: 'unknown' };
      }
      return { name: 'home', anchor: hash && hash.length > 1 ? decodeURIComponent(hash.slice(1)) : null };
    } catch (error) {
      return { name: 'unknown' };
    }
  }

  function openHistoryItem(resultId) {
    const item = store.history.find(function (entry) { return entry.id === resultId; });
    if (!item) return;
    const story = engine.getStory(item.storyId);
    if (!story) return;
    store.drafts[story.id] = { answers: Object.assign({}, item.answers), step: 0, updatedAt: Date.now() };
    persist();
    session.activeResult = item;
    const destination = '#/ready/' + encodeURIComponent(story.id) + '/' + encodeURIComponent(item.id);
    if (window.location.hash === destination) {
      renderReady(story, item);
      jumpTo(0);
    } else {
      window.location.hash = destination;
    }
  }

  function handleRoute() {
    const route = parseRoute();

    if (route.name === 'unknown') {
      window.location.hash = '#/';
      return;
    }

    if (route.name === 'home') {
      const alreadyHome = session.view.name === 'home';
      if (!alreadyHome) {
        session.filter = 'all';
        renderHome();
        document.body.dataset.view = 'home';
        jumpTo(0);
        if (route.anchor) {
          window.requestAnimationFrame(function () { scrollToAnchor(route.anchor, 'auto'); });
        }
      } else if (route.anchor) {
        scrollToAnchor(route.anchor, 'smooth');
      }
      return;
    }

    if (route.name === 'create') {
      const story = engine.getStory(route.storyId);
      if (!story) {
        window.location.hash = '#/';
        return;
      }
      if (session.view.name !== 'create' || session.storyId !== story.id) {
        const draft = getDraft(story);
        session.view = { name: 'create' };
        session.storyId = story.id;
        session.answers = draft.answers;
        session.step = draft.step;
        session.activeResult = null;
        renderCreate();
        jumpTo(0);
      }
      return;
    }

    if (route.name === 'ready') {
      const story = engine.getStory(route.storyId);
      if (!story) {
        window.location.hash = '#/';
        return;
      }
      let item = session.activeResult && session.activeResult.id === route.resultId ? session.activeResult : findHistoryItem(story.id, route.resultId);
      if (!item) {
        showToast('Эта история не нашлась в браузере. Соберём её заново?');
        window.location.hash = '#/create/' + encodeURIComponent(story.id);
        return;
      }
      const changed = !session.view || session.view.name !== 'ready' || !session.activeResult || session.activeResult.id !== item.id;
      renderReady(story, item, { focusHeading: changed });
      if (changed) jumpTo(0);
    }
  }

  // ---------- Глобальные обработчики ----------

  document.addEventListener('click', function (event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const ageButton = target.closest('#age-toggle');
    if (ageButton) {
      if (isAdult()) setAdultMode(false);
      else openAgeDialog();
      return;
    }

    const brandLink = target.closest('a[href="#/"]');
    if (brandLink) {
      event.preventDefault();
      const route = parseRoute();
      if (route.name === 'home' && session.view.name === 'home') {
        if (window.location.hash && window.location.hash !== '#/') {
          try { window.history.replaceState(null, '', '#/'); } catch (error) { /* не критично */ }
        }
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      } else {
        window.location.hash = '#/';
      }
      return;
    }

    const filterButton = target.closest('[data-filter]');
    if (filterButton) {
      setFilter(filterButton.dataset.filter || 'all');
      return;
    }

    const clearButton = target.closest('[data-clear-history]');
    if (clearButton) {
      const sure = window.confirm('Удалить все сохранённые истории и черновики? Это действие нельзя отменить.');
      if (!sure) return;
      store = { drafts: {}, history: [], settings: { adult: isAdult() } };
      persist();
      renderHome({ preserveScroll: true });
      document.body.dataset.view = 'home';
      showToast('Мастерская очищена. Можно начать с чистого листа.');
      return;
    }

    const recentButton = target.closest('[data-open-result]');
    if (recentButton) {
      openHistoryItem(recentButton.dataset.openResult || '');
      return;
    }

    const luckyButton = target.closest('[data-lucky]');
    if (luckyButton) {
      const story = STORIES[Math.floor(Math.random() * STORIES.length)];
      startWithSamples(story.id);
      return;
    }
  });

  document.addEventListener('click', function (event) {
    const sampleAll = event.target instanceof Element ? event.target.closest('[data-start-example]') : null;
    if (!sampleAll) return;
    const story = engine.getStory(session.storyId);
    if (!story) return;
    startWithSamples(story.id);
  });

  if (ageDialog) {
    ageDialog.addEventListener('click', function (event) {
      if (event.target === ageDialog) ageDialog.close('cancel');
    });
    ageDialog.addEventListener('close', function () {
      if (ageDialog.returnValue === 'confirm') setAdultMode(true);
    });
  }

  if (ageConfirm) {
    ageConfirm.addEventListener('click', function () {
      if (ageDialog) ageDialog.close('confirm');
      else setAdultMode(true);
    });
  }

  if (ageCancel) {
    ageCancel.addEventListener('click', function () {
      if (ageDialog) ageDialog.close('cancel');
    });
  }

  window.addEventListener('hashchange', handleRoute);

  // ---------- Старт ----------

  syncAgeToggle();
  handleRoute();
  document.body.dataset.view = session.view.name;
  if (statusEl) statusEl.textContent = 'Шуткограф готов к работе.';
})();
