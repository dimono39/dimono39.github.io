/*!
 * Характеристика — интерфейс конструктора.
 * Зависит от engine.js (window.CharacterEngine).
 */
(function () {
  'use strict';

  const E = window.CharacterEngine;
  if (!E) {
    console.error('CharacterEngine не загружен — проверьте engine.js');
    return;
  }

  const STORAGE_KEY = 'harakteristika:draft:v1';
  const MSG = {
    nameRequired: 'Сначала заполните обязательные поля'
  };

  const dom = {};
  let state = null;
  let saveTimer = null;
  let pendingClearSnapshot = null;

  let toastShowTimer = null;
  let toastHideTimer = null;
  let toastActionHandler = null;

  let previousTitle = null;

  /* ------------------------------------------------------------------ */
  /*  Данные и состояние                                                 */
  /* ------------------------------------------------------------------ */

  function normalizeRole(template, role) {
    if (template === 'work') return 'employee';
    if (template === 'study') return 'student';
    return role === 'employee' ? 'employee' : 'student';
  }

  function emptyState(template, role) {
    const t = E.TEMPLATE_IDS.indexOf(template) !== -1 ? template : 'military';
    const r = normalizeRole(t, role);
    return {
      template: t,
      role: r,
      addressee: 'По месту требования',
      fullName: '',
      nameGenitive: '',
      nameManual: false,
      gender: 'm',
      genderManual: false,
      birthDate: '',
      org: '',
      position: '',
      periodFrom: '',
      periodTo: '',
      present: true,
      performance: 'omit',
      achievements: '',
      discipline: 'omit',
      team: 'omit',
      activity: 'omit',
      traits: [],
      extra: '',
      noBadHabits: false,
      noRecord: false,
      noPdn: false,
      health: 'omit',
      sports: 'omit',
      sportsInfo: '',
      militaryAttitude: 'omit',
      signerPosition: '',
      signerName: '',
      docDate: E.todayISO(),
      stamp: true,
      includeClosing: true,
      isDemo: false
    };
  }

  const DEMO_STUDENT = {
    addressee: 'По месту требования',
    fullName: 'Смирнов Алексей Дмитриевич',
    gender: 'm',
    birthDate: '2009-04-17',
    org: 'МБОУ «Рудновская основная общеобразовательная школа»',
    position: '9 класс',
    periodFrom: '2020-09',
    present: true,
    performance: 'good',
    achievements: 'призёр муниципального этапа Всероссийской олимпиады школьников по математике; увлекается робототехникой и шахматами',
    discipline: 'good',
    team: 'respected',
    activity: 'active',
    traits: ['responsibility', 'diligence', 'organization', 'purposefulness', 'teamwork', 'curiosity'],
    extra: 'Воспитывается в полной семье, отношения с родителями доброжелательные. Участвует в школьных инженерных проектах.',
    health: 'none',
    sports: 'good',
    sportsInfo: 'посещает секцию самбо, имеет II юношеский разряд',
    militaryAttitude: 'positive',
    noBadHabits: true,
    noRecord: true,
    noPdn: true,
    signerPosition: 'Директор МБОУ «Рудновская ООШ»',
    signerName: 'Иванов Иван Иванович',
    stamp: true,
    includeClosing: true
  };

  const DEMO_STUDY = {
    addressee: 'По месту требования',
    fullName: 'Соколова Анна Ильинична',
    gender: 'f',
    birthDate: '2010-11-03',
    org: 'МАОУ «Средняя общеобразовательная школа № 5»',
    position: '11 класс',
    periodFrom: '2019-09',
    present: true,
    performance: 'excellent',
    achievements: 'победитель школьного этапа Всероссийской олимпиады школьников по литературе и русскому языку; увлекается театральной студией и журналистикой',
    discipline: 'good',
    team: 'respected',
    activity: 'active',
    traits: ['responsibility', 'diligence', 'organization', 'communication', 'creativity', 'curiosity'],
    extra: 'Воспитывается в полной семье, отношения с родителями доверительные. Является старостой класса.',
    noBadHabits: true,
    noPdn: true,
    signerPosition: 'Директор МАОУ «СОШ № 5»',
    signerName: 'Сидорова Елена Викторовна',
    stamp: true,
    includeClosing: true
  };

  const DEMO_WORK = {
    addressee: 'По месту требования',
    fullName: 'Кузнецова Мария Андреевна',
    gender: 'f',
    birthDate: '1994-08-23',
    org: 'МБУ ДО «Детская школа искусств»',
    position: 'преподаватель фортепиано',
    periodFrom: '2021-09',
    present: true,
    performance: 'excellent',
    achievements: '14 лауреатов региональных и всероссийских конкурсов среди учеников; авторская программа по фортепиано для младших классов',
    discipline: 'good',
    team: 'respected',
    activity: 'active',
    traits: ['responsibility', 'communication', 'initiative', 'tact', 'organization', 'creativity'],
    extra: 'Проводит открытые уроки и методические семинары для молодых педагогов, участвует в работе аттестационной комиссии.',
    noBadHabits: true,
    signerPosition: 'Директор МБУ ДО «Детская школа искусств»',
    signerName: 'Петрова Ольга Сергеевна',
    stamp: true,
    includeClosing: true
  };

  const DEMO_MILITARY_EMPLOYEE_EXTRA = {
    health: 'none',
    sports: 'good',
    sportsInfo: 'занимается лёгкой атлетикой, участвует в городских соревнованиях',
    militaryAttitude: 'positive',
    noRecord: true,
    noBadHabits: true
  };

  function buildDemo(base, template, role) {
    const t = template;
    const r = normalizeRole(t, role);
    const s = emptyState(t, r);
    Object.assign(s, base, {
      template: t,
      role: r,
      addressee: base.addressee || 'По месту требования',
      docDate: E.todayISO(),
      isDemo: true
    });
    s.traits = (base.traits || s.traits).slice();
    s.nameGenitive = E.declineFullName(s.fullName, s.gender);
    return s;
  }

  function getDemoState(template, role) {
    const r = normalizeRole(template, role);
    if (template === 'military') {
      if (r === 'employee') {
        return buildDemo(Object.assign({}, DEMO_WORK, DEMO_MILITARY_EMPLOYEE_EXTRA), template, r);
      }
      return buildDemo(DEMO_STUDENT, template, r);
    }
    if (template === 'work') return buildDemo(DEMO_WORK, template, r);
    if (template === 'study') return buildDemo(DEMO_STUDY, template, r);
    // Универсальный: нейтральная версия учебного или рабочего шаблона.
    if (r === 'employee') return buildDemo(DEMO_WORK, template, r);
    return buildDemo(DEMO_STUDY, template, r);
  }

  function cloneState(src) {
    return JSON.parse(JSON.stringify(src));
  }

  function loadStateFromStorage() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

      const template = E.TEMPLATE_IDS.indexOf(data.template) !== -1 ? data.template : 'military';
      const role = normalizeRole(template, data.role);
      const out = emptyState(template, role);

      Object.keys(out).forEach(key => {
        if (!Object.prototype.hasOwnProperty.call(data, key)) return;
        const baseValue = out[key];
        const incoming = data[key];
        if (typeof baseValue === 'string') {
          if (typeof incoming === 'string') out[key] = incoming;
        } else if (typeof baseValue === 'boolean') {
          out[key] = !!incoming;
        } else if (Array.isArray(baseValue)) {
          if (Array.isArray(incoming)) out[key] = incoming.slice();
        }
      });

      out.template = template;
      out.role = role;

      const allowed = {
        gender: ['m', 'f'],
        performance: ['excellent', 'good', 'satisfactory', 'omit'],
        discipline: ['good', 'minor', 'omit'],
        team: ['respected', 'even', 'solitary', 'omit'],
        activity: ['active', 'sometimes', 'episodic', 'omit'],
        health: ['none', 'minor', 'omit'],
        sports: ['good', 'satisfactory', 'basic', 'omit'],
        militaryAttitude: ['positive', 'interested', 'neutral', 'omit']
      };
      Object.keys(allowed).forEach(key => {
        if (allowed[key].indexOf(out[key]) === -1) out[key] = emptyState(template, role)[key];
      });

      out.traits = (Array.isArray(out.traits) ? out.traits : [])
        .filter((key, index, arr) => E.TRAITS.some(t => t.key === key) && arr.indexOf(key) === index);

      if (!out.addressee.trim()) out.addressee = 'По месту требования';
      if (!out.docDate) out.docDate = E.todayISO();

      return out;
    } catch (err) {
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Кэш элементов                                                      */
  /* ------------------------------------------------------------------ */

  function cacheDom() {
    [
      'siteHeader', 'saveState', 'saveLabel', 'demoBtn', 'clearBtn',
      'tabForm', 'tabPreview', 'formPane', 'previewPane',
      'roleWrap', 'addresseePresets', 'addressee', 'fullName', 'nameGenitive',
      'nameGenState', 'nameAutoBtn', 'periodError', 'pastHint', 'demoBar',
      'birthDate', 'org', 'position', 'periodFrom', 'periodTo', 'present',
      'performance', 'discipline', 'team', 'activity', 'achievements', 'achievementsLabel',
      'achievementsHint', 'traitsWrap', 'extra', 'noBadHabits', 'noRecord',
      'noRecordWrap', 'noPdn', 'noPdnWrap', 'militaryPanel', 'health', 'sports',
      'sportsInfo', 'militaryAttitude', 'signerPosition', 'signerName', 'docDate',
      'todayBtn', 'stamp', 'includeClosing', 'docxBtn', 'printBtn', 'copyBtn',
      'demoBadge', 'pageEstimate', 'validationBar', 'missingFields', 'previewScroll',
      'paperWrap', 'paper', 'docPreview', 'toast', 'toastText', 'toastAction',
      'clearDialog', 'cancelClear', 'confirmClear', 'placeHeading', 'placeNote',
      'orgLabel', 'positionLabel', 'positionHint', 'performanceLabel',
      'zoomBtn', 'zoomLabel'
    ].forEach(id => {
      dom[id] = document.getElementById(id);
    });

    dom.workspace = document.querySelector('.workspace');
    dom.templateRadios = Array.prototype.slice.call(document.querySelectorAll('input[name="template"]'));
    dom.roleRadios = Array.prototype.slice.call(document.querySelectorAll('input[name="role"]'));
    dom.genderRadios = Array.prototype.slice.call(document.querySelectorAll('input[name="gender"]'));
    dom.traitsButtons = [];
  }

  /* ------------------------------------------------------------------ */
  /*  Автосохранение                                                     */
  /* ------------------------------------------------------------------ */

  function setSaveState(kind) {
    if (!dom.saveState) return;
    dom.saveState.classList.toggle('is-saving', kind === 'saving');
    dom.saveState.classList.toggle('is-error', kind === 'error');
    dom.saveLabel.textContent = kind === 'error'
      ? 'Автосохранение недоступно'
      : (kind === 'saving' ? 'Сохранение…' : 'Черновик сохранён');
  }

  function saveNow() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
    }
  }

  function scheduleSave() {
    setSaveState('saving');
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 300);
  }

  function onUserEdit() {
    if (state.isDemo) {
      state.isDemo = false;
      updateDemoBadge();
    }
    updatePeriodWarning();
    renderPreview();
    scheduleSave();
  }

  /* ------------------------------------------------------------------ */
  /*  Отрисовка формы                                                    */
  /* ------------------------------------------------------------------ */

  function buildTraits() {
    dom.traitsWrap.innerHTML = '';
    E.TRAITS.forEach(trait => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.trait = trait.key;
      btn.textContent = trait.label;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => {
        const index = state.traits.indexOf(trait.key);
        if (index === -1) state.traits.push(trait.key);
        else state.traits.splice(index, 1);
        const active = index === -1;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
        onUserEdit();
      });
      dom.traitsWrap.appendChild(btn);
    });
    dom.traitsButtons = Array.prototype.slice.call(dom.traitsWrap.querySelectorAll('.chip'));
  }

  function syncTraitButtons() {
    dom.traitsButtons.forEach(btn => {
      const active = state.traits.indexOf(btn.dataset.trait) !== -1;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function syncRadioVisuals() {
    dom.templateRadios.forEach(input => {
      const checked = input.value === state.template;
      input.checked = checked;
      const card = input.closest('.template-card');
      if (card) card.classList.toggle('is-active', checked);
    });
    dom.roleRadios.forEach(input => {
      const checked = input.value === state.role;
      input.checked = checked;
      const option = input.closest('.seg-option');
      if (option) option.classList.toggle('is-active', checked);
    });
    dom.genderRadios.forEach(input => {
      const checked = input.value === state.gender;
      input.checked = checked;
      const option = input.closest('.seg-option');
      if (option) option.classList.toggle('is-active', checked);
    });
  }

  function syncGenderControl() {
    dom.genderRadios.forEach(input => {
      const checked = input.value === state.gender;
      input.checked = checked;
      const option = input.closest('.seg-option');
      if (option) option.classList.toggle('is-active', checked);
    });
  }

  function detectGenderByPatronymic(fullName) {
    const parts = String(fullName || '').trim().split(/\s+/);
    if (parts.length < 3) return null;
    const patronymic = parts[parts.length - 1].toLowerCase();
    if (/(овна|евна|ёвна|ична|инична)$/.test(patronymic)) return 'f';
    if (/(ович|евич|ёвич|ич)$/.test(patronymic)) return 'm';
    return null;
  }

  function updateNameGenUi() {
    const manual = !!state.nameManual;
    if (dom.nameGenState) dom.nameGenState.hidden = manual;
    if (dom.nameAutoBtn) dom.nameAutoBtn.hidden = !manual;
  }

  function hasPeriodIssue() {
    if (state.present) return false;
    const from = state.periodFrom;
    const to = state.periodTo;
    return /^\d{4}-\d{2}$/.test(from) && /^\d{4}-\d{2}$/.test(to) && from > to;
  }

  function updatePeriodWarning() {
    if (!dom.periodError) return;
    const issue = hasPeriodIssue();
    dom.periodError.hidden = !issue;
    if (dom.pastHint) dom.pastHint.hidden = state.present;
    if (dom.periodTo) dom.periodTo.setAttribute('aria-invalid', issue ? 'true' : 'false');
  }

  function fillPerformanceOptions() {
    const roleKey = state.role === 'employee' ? 'employee' : 'student';
    const list = E.PERFORMANCE_LABELS[roleKey];
    dom.performance.innerHTML = list.map(item =>
      `<option value="${E.escapeHtml(item.value)}">${E.escapeHtml(item.label)}</option>`
    ).join('');
    if (!list.some(item => item.value === state.performance)) state.performance = 'omit';
    dom.performance.value = state.performance;
  }

  function updateDynamicLabels() {
    const student = state.role !== 'employee';
    dom.placeHeading.textContent = student ? 'Место учёбы' : 'Место работы';
    dom.placeNote.textContent = student
      ? 'Укажите учебное заведение, класс или курс и период обучения.'
      : 'Укажите организацию, должность и период работы.';
    dom.orgLabel.textContent = student ? 'Учебное заведение' : 'Организация';
    dom.org.placeholder = student
      ? 'МБОУ «Рудновская основная общеобразовательная школа»'
      : 'МБУ ДО «Детская школа искусств»';
    dom.positionLabel.textContent = student ? 'Класс, курс или группа' : 'Должность';
    dom.position.placeholder = student ? '9 класс' : 'преподаватель фортепиано';
    dom.positionHint.textContent = student
      ? 'Например: «9 класс», «2 курс» или «группа Т-21».'
      : 'Например: «учитель математики», «инженер-программист».';
    dom.performanceLabel.textContent = student ? 'Успеваемость' : 'Оценка работы';
    dom.achievementsLabel.innerHTML = (student ? 'Достижения и увлечения' : 'Профессиональные достижения') +
      ' <span class="optional">необязательно</span>';
    dom.achievements.placeholder = student
      ? 'призёр муниципального этапа олимпиады по математике; увлекается робототехникой и шахматами'
      : 'подготовка лауреатов конкурсов; авторская программа; внедрение нового регламента';
    dom.achievementsHint.textContent = student
      ? 'Олимпиады, конкурсы, секции, проекты — через запятую или точку с запятой.'
      : 'Награды, проекты, результаты работы — через запятую или точку с запятой.';
  }

  function getAddresseePresets(template) {
    const list = [{ label: 'По месту требования', value: 'По месту требования' }];
    if (template === 'military') {
      list.push({
        label: 'В военный комиссариат',
        value: 'В военный комиссариат\n________________________ района\n________________________ области'
      });
    } else if (template === 'work') {
      list.push({ label: 'В отдел кадров', value: 'В отдел кадров\n________________________' });
    } else if (template === 'study') {
      list.push({ label: 'В учебную часть', value: 'В учебную часть\n________________________' });
    } else {
      list.push({ label: 'В организацию', value: 'В организацию\n________________________' });
    }
    return list;
  }

  function updateAddresseePresets() {
    dom.addresseePresets.innerHTML = '';
    const current = (state.addressee || '').trim();
    getAddresseePresets(state.template).forEach(preset => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset';
      btn.textContent = preset.label;
      btn.dataset.value = preset.value;
      const active = current === preset.value.trim();
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.addEventListener('click', () => {
        state.addressee = preset.value;
        dom.addressee.value = preset.value;
        updateAddresseePresets();
        dom.addressee.focus();
        onUserEdit();
      });
      dom.addresseePresets.appendChild(btn);
    });
  }

  function renumberSections() {
    const panels = Array.prototype.slice.call(
      dom.formPane.querySelectorAll(':scope > .panel:not([hidden])')
    );
    let number = 0;
    panels.forEach(panel => {
      const step = panel.querySelector('.step');
      if (!step || step.classList.contains('step-accent')) return;
      number += 1;
      step.textContent = String(number).padStart(2, '0');
    });
  }

  function updateDemoBadge() {
    dom.demoBadge.hidden = !state.isDemo;
  }

  function syncForm() {
    syncRadioVisuals();

    dom.addressee.value = state.addressee;
    dom.fullName.value = state.fullName;
    dom.nameGenitive.value = state.nameGenitive;
    dom.birthDate.value = state.birthDate;
    dom.org.value = state.org;
    dom.position.value = state.position;
    dom.periodFrom.value = state.periodFrom;
    dom.periodTo.value = state.periodTo;
    dom.periodTo.disabled = state.present;
    dom.present.checked = state.present;
    dom.achievements.value = state.achievements;
    dom.extra.value = state.extra;
    dom.sportsInfo.value = state.sportsInfo;
    dom.signerPosition.value = state.signerPosition;
    dom.signerName.value = state.signerName;
    dom.docDate.value = state.docDate;
    dom.stamp.checked = state.stamp;
    dom.includeClosing.checked = state.includeClosing;
    dom.noBadHabits.checked = state.noBadHabits;
    dom.noRecord.checked = state.noRecord;
    dom.noPdn.checked = state.noPdn;

    fillPerformanceOptions();
    dom.discipline.value = state.discipline;
    dom.team.value = state.team;
    dom.activity.value = state.activity;
    dom.health.value = state.health;
    dom.sports.value = state.sports;
    dom.militaryAttitude.value = state.militaryAttitude;

    dom.roleWrap.hidden = !(state.template === 'military' || state.template === 'universal');
    dom.militaryPanel.hidden = state.template !== 'military';
    dom.noRecordWrap.hidden = state.template !== 'military';
    dom.noPdnWrap.hidden = state.role !== 'student';

    updateDynamicLabels();
    updateAddresseePresets();
    syncTraitButtons();
    updateNameGenUi();
    updatePeriodWarning();
    renumberSections();
    updateDemoBadge();
  }

  /* ------------------------------------------------------------------ */
  /*  Отрисовка предпросмотра                                            */
  /* ------------------------------------------------------------------ */

  function inlineDoc(text) {
    return E.escapeHtml(text).replace(/\u27E6([^\u27E7]+)\u27E7/g, '<span class="ph">$1</span>');
  }

  function renderPreview() {
    if (!state) return;
    const doc = E.buildDocument(state);
    const sig = doc.signature;

    const addresseeHtml = doc.addressee.map(line => E.escapeHtml(line)).join('<br>');
    const signerHtml = sig.signer
      ? E.escapeHtml(sig.signer)
      : '<span class="ph">И.О. Фамилия</span>';
    const signPosHtml = sig.position
      ? E.escapeHtml(sig.position)
      : '<span class="ph">Должность подписанта</span>';

    const paragraphsHtml = doc.paragraphs.map(p => `<p>${inlineDoc(p)}</p>`).join('');

    dom.docPreview.innerHTML =
      '<div class="doc-addressee">' + addresseeHtml + '</div>' +
      '<h2 class="doc-title">' + E.escapeHtml(doc.title) + '</h2>' +
      '<p class="doc-subtitle">' + inlineDoc(doc.subtitle) + '</p>' +
      '<div class="doc-body">' + paragraphsHtml + '</div>' +
      '<div class="doc-signature">' +
        '<div class="sign-row">' +
          '<div class="sign-position">' + signPosHtml + '</div>' +
          '<div class="sign-name">________________ / ' + signerHtml + ' /</div>' +
        '</div>' +
        '<div class="sign-row sign-row-meta">' +
          '<div class="sign-position">' + (sig.stamp ? 'М.П.' : '') + '</div>' +
          '<div class="sign-name">' + E.escapeHtml(sig.date) + '</div>' +
        '</div>' +
      '</div>';

    updateExportState();
    window.requestAnimationFrame(() => {
      fitPreview();
      updatePageEstimate();
    });
  }

  function fitPreview() {
    if (!dom.previewScroll || !dom.paper || !dom.paperWrap) return;
    const width = dom.previewScroll.clientWidth;
    if (!width) return;
    const styles = window.getComputedStyle(dom.previewScroll);
    const padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
    const available = Math.max(150, width - padX);
    const naturalWidth = dom.paper.offsetWidth || 794;
    const naturalHeight = dom.paper.offsetHeight || 1123;
    const zoomed = isMobileLayout() && dom.previewPane.classList.contains('is-zoomed');
    const fitScale = Math.min(1, Math.max(0.24, available / naturalWidth));
    const scale = zoomed ? 1 : fitScale;
    if (dom.zoomBtn) dom.zoomBtn.hidden = !zoomed && fitScale >= 0.985;
    dom.paperWrap.style.setProperty('--paper-scale', String(scale));
    dom.paperWrap.style.width = Math.ceil(naturalWidth * scale) + 'px';
    dom.paperWrap.style.height = Math.ceil(naturalHeight * scale) + 'px';
  }

  function pluralPages(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'страница';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'страницы';
    return 'страниц';
  }

  function updatePageEstimate() {
    if (!dom.paper || !dom.pageEstimate) return;
    // Верхнее и нижнее поля листа — по 20 мм. Считаем по высоте текстовой области:
    // так оценка учитывает, что часть последней страницы остаётся пустой.
    const pxPerMm = 96 / 25.4;
    const verticalPadding = 40 * pxPerMm;
    const usablePageHeight = (297 - 40) * pxPerMm;
    const contentHeight = Math.max(0, dom.paper.offsetHeight - verticalPadding);
    const pages = Math.max(1, Math.ceil((contentHeight - 3) / usablePageHeight));
    dom.pageEstimate.textContent = pages === 1
      ? '1 страница'
      : '≈ ' + pages + ' ' + pluralPages(pages);
  }

  function getMissingFields() {
    const missing = [];
    if (!state.fullName.trim()) missing.push({ id: 'fullName', label: 'ФИО' });
    const student = state.role !== 'employee';
    if (!state.org.trim()) missing.push({ id: 'org', label: student ? 'Учебное заведение' : 'Организация' });
    if (!state.position.trim()) missing.push({ id: 'position', label: student ? 'Класс / курс' : 'Должность' });
    return missing;
  }

  function updateExportState() {
    const missing = getMissingFields();
    const demo = !!state.isDemo;
    const disabled = demo || missing.length > 0;

    if (dom.paperWrap) dom.paperWrap.classList.toggle('is-demo', demo);
    if (dom.demoBar) dom.demoBar.hidden = !demo;

    dom.docxBtn.disabled = disabled;
    dom.printBtn.disabled = disabled;
    dom.copyBtn.disabled = disabled;

    if (demo) {
      dom.validationBar.hidden = true;
      dom.missingFields.innerHTML = '';
      const title = 'Это пример — измените данные, чтобы скачать свой документ';
      dom.docxBtn.title = title;
      dom.printBtn.title = title;
      dom.copyBtn.title = title;
    } else if (missing.length) {
      dom.validationBar.hidden = false;
      dom.missingFields.innerHTML = '';
      missing.forEach(field => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = field.label;
        btn.addEventListener('click', () => focusField(field.id));
        dom.missingFields.appendChild(btn);
      });
      const title = 'Заполните обязательные поля: ' + missing.map(m => m.label).join(', ');
      dom.docxBtn.title = title;
      dom.printBtn.title = title;
      dom.copyBtn.title = title;
    } else {
      dom.validationBar.hidden = true;
      dom.missingFields.innerHTML = '';
      dom.docxBtn.title = 'Скачать документ Word (.docx)';
      dom.printBtn.title = 'Печать или сохранение в PDF';
      dom.copyBtn.title = 'Скопировать текст документа';
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Вкладки на мобильных                                               */
  /* ------------------------------------------------------------------ */

  function isMobileLayout() {
    return window.matchMedia('(max-width: 1119px)').matches;
  }

  function setMobileTab(tab, options) {
    const opts = options || {};
    if (tab !== 'form' && tab !== 'preview') return;
    dom.workspace.dataset.tab = tab;
    const formActive = tab === 'form';
    dom.tabForm.classList.toggle('is-active', formActive);
    dom.tabPreview.classList.toggle('is-active', !formActive);
    dom.tabForm.setAttribute('aria-selected', String(formActive));
    dom.tabPreview.setAttribute('aria-selected', String(!formActive));

    if (opts.scroll && isMobileLayout()) {
      const headerH = dom.siteHeader ? dom.siteHeader.offsetHeight : 60;
      const top = dom.workspace.getBoundingClientRect().top + window.scrollY - headerH + 2;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
    if (tab === 'preview') {
      window.requestAnimationFrame(() => {
        fitPreview();
        updatePageEstimate();
      });
    }
  }

  function focusField(id) {
    setMobileTab('form');
    window.requestAnimationFrame(() => {
      const node = document.getElementById(id);
      if (!node) return;
      node.focus({ preventScroll: true });
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Тосты                                                              */
  /* ------------------------------------------------------------------ */

  function showToast(message, action) {
    if (toastShowTimer) clearTimeout(toastShowTimer);
    if (toastHideTimer) clearTimeout(toastHideTimer);
    toastShowTimer = null;
    toastHideTimer = null;

    dom.toastText.textContent = message;
    if (action && action.label && typeof action.onClick === 'function') {
      dom.toastAction.hidden = false;
      dom.toastAction.textContent = action.label;
      toastActionHandler = action.onClick;
    } else {
      dom.toastAction.hidden = true;
      dom.toastAction.textContent = '';
      toastActionHandler = null;
    }
    dom.toast.hidden = false;
    window.requestAnimationFrame(() => {
      dom.toast.classList.add('is-visible');
    });
    toastShowTimer = setTimeout(hideToast, action ? 12000 : 3400);
  }

  function pauseToastTimer() {
    if (toastShowTimer) {
      clearTimeout(toastShowTimer);
      toastShowTimer = null;
    }
  }

  function resumeToastTimer() {
    if (dom.toast.hidden || toastShowTimer || toastHideTimer) return;
    if (!dom.toast.classList.contains('is-visible')) return;
    toastShowTimer = setTimeout(hideToast, toastActionHandler ? 5000 : 2600);
  }

  function hideToast(immediate) {
    if (toastShowTimer) {
      clearTimeout(toastShowTimer);
      toastShowTimer = null;
    }
    if (toastHideTimer) {
      clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }
    dom.toast.classList.remove('is-visible');
    if (immediate) {
      dom.toast.hidden = true;
      dom.toastAction.hidden = true;
      toastActionHandler = null;
      return;
    }
    toastHideTimer = setTimeout(() => {
      dom.toast.hidden = true;
      dom.toastAction.hidden = true;
      toastActionHandler = null;
      toastHideTimer = null;
    }, 220);
  }

  /* ------------------------------------------------------------------ */
  /*  Действия с документом                                              */
  /* ------------------------------------------------------------------ */

  function canExport() {
    if (state.isDemo) {
      showToast('Это пример. Измените данные, чтобы скачать свой документ.');
      return false;
    }
    if (hasPeriodIssue()) {
      focusField('periodTo');
      showToast('Проверьте период: дата окончания раньше даты начала.');
      return false;
    }
    const missing = getMissingFields();
    if (!missing.length) return true;
    focusField(missing[0].id);
    showToast(MSG.nameRequired);
    return false;
  }

  function buildDocxFilename() {
    const clean = state.fullName.trim()
      .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '')
      .replace(/\s+/g, '_');
    const stem = clean ? 'Характеристика_' + clean : 'Характеристика';
    return stem.slice(0, 120) + '.docx';
  }

  function downloadDocx() {
    if (!canExport()) return;
    try {
      const doc = E.buildDocument(state);
      const blob = E.buildDocxBlob(doc);
      const filename = buildDocxFilename();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast('Документ Word сохранён: ' + filename);
    } catch (err) {
      console.error('DOCX export failed', err);
      showToast('Не удалось собрать DOCX. Попробуйте ещё раз.');
    }
  }

  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-9999px';
    area.style.left = '-9999px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (err) {
      ok = false;
    }
    area.remove();
    return ok;
  }

  async function copyDocumentText() {
    if (!canExport()) return;
    const text = E.docToPlainText(E.buildDocument(state));
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch (err) {
      copied = false;
    }
    if (!copied) copied = fallbackCopy(text);
    showToast(copied
      ? 'Текст документа скопирован в буфер обмена'
      : 'Не удалось скопировать. Выделите текст в предпросмотре и нажмите Ctrl+C.');
  }

  function handleBeforePrint() {
    previousTitle = document.title;
    document.title = 'Характеристика — ' + (state.fullName.trim() || 'документ');
  }

  function handleAfterPrint() {
    if (previousTitle !== null) {
      document.title = previousTitle;
      previousTitle = null;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Обработчики состояния                                              */
  /* ------------------------------------------------------------------ */

  function applyDemoState(template, role) {
    state = getDemoState(template, role);
    syncForm();
    renderPreview();
    updateDemoBadge();
  }

  function handleTemplateChange(template) {
    if (E.TEMPLATE_IDS.indexOf(template) === -1 || template === state.template) return;
    const prevRole = state.role;
    state.template = template;
    state.role = normalizeRole(template, prevRole);

    if (state.isDemo) {
      applyDemoState(state.template, state.role);
      saveNow();
      showToast('Пример обновлён: «' + E.TEMPLATES[state.template].label + '»');
    } else {
      syncForm();
      renderPreview();
      scheduleSave();
    }
  }

  function handleRoleChange(role) {
    if (state.template === 'work' || state.template === 'study') return;
    if (role !== 'student' && role !== 'employee') return;
    if (state.role === role) return;
    state.role = normalizeRole(state.template, role);

    if (state.isDemo) {
      applyDemoState(state.template, state.role);
      saveNow();
      showToast('Пример обновлён: ' + (state.role === 'student' ? 'учёба' : 'работа'));
    } else {
      syncForm();
      renderPreview();
      scheduleSave();
    }
  }

  function handleGenderChange(gender) {
    const next = gender === 'f' ? 'f' : 'm';
    if (state.gender === next) return;
    state.gender = next;
    state.genderManual = true;
    syncGenderControl();
    if (!state.nameManual) {
      state.nameGenitive = E.declineFullName(state.fullName, state.gender);
      dom.nameGenitive.value = state.nameGenitive;
    }
    onUserEdit();
  }

  function handleDemoClick() {
    const prev = cloneState(state);
    const next = getDemoState(state.template, state.role);
    if (JSON.stringify(prev) === JSON.stringify(next)) {
      showToast('Пример для этого шаблона уже загружен');
      return;
    }
    state = next;
    syncForm();
    renderPreview();
    updateDemoBadge();
    saveNow();
    showToast('Загружен пример: «' + E.TEMPLATES[state.template].label + '». Замените данные на свои.', {
      label: 'Вернуть',
      onClick: () => {
        state = prev;
        syncForm();
        renderPreview();
        updateDemoBadge();
        saveNow();
        showToast('Вернули ваши данные');
      }
    });
  }

  function openClearDialog() {
    pendingClearSnapshot = cloneState(state);
    if (dom.clearDialog && typeof dom.clearDialog.showModal === 'function') {
      dom.clearDialog.showModal();
      document.body.classList.add('is-dialog-open');
    } else if (window.confirm('Очистить форму? Введённые данные и выбранные формулировки будут удалены.')) {
      confirmClear();
    }
  }

  function confirmClear() {
    const prev = pendingClearSnapshot || cloneState(state);
    pendingClearSnapshot = null;
    if (dom.clearDialog && dom.clearDialog.open) dom.clearDialog.close();
    document.body.classList.remove('is-dialog-open');

    state = emptyState(state.template, state.role);
    syncForm();
    renderPreview();
    updateDemoBadge();
    saveNow();
    showToast('Форма очищена. Шаблон, адресат и дата сохранены.', {
      label: 'Вернуть',
      onClick: () => {
        state = prev;
        syncForm();
        renderPreview();
        updateDemoBadge();
        saveNow();
        showToast('Вернули введённые данные');
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /*  События                                                            */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    dom.templateRadios.forEach(input => {
      input.addEventListener('change', () => {
        if (input.checked) handleTemplateChange(input.value);
      });
    });

    dom.roleRadios.forEach(input => {
      input.addEventListener('change', () => {
        if (input.checked) handleRoleChange(input.value);
      });
    });

    dom.genderRadios.forEach(input => {
      input.addEventListener('change', () => {
        if (input.checked) handleGenderChange(input.value);
      });
    });

    dom.nameAutoBtn.addEventListener('click', () => {
      state.nameManual = false;
      state.nameGenitive = E.declineFullName(state.fullName, state.gender);
      dom.nameGenitive.value = state.nameGenitive;
      updateNameGenUi();
      dom.nameGenitive.focus();
      onUserEdit();
    });

    const textFields = [
      'addressee', 'fullName', 'nameGenitive', 'birthDate', 'org', 'position',
      'periodFrom', 'periodTo', 'achievements', 'extra', 'sportsInfo',
      'signerPosition', 'signerName', 'docDate'
    ];

    textFields.forEach(id => {
      const node = dom[id];
      if (!node) return;
      node.addEventListener('input', () => {
        state[id] = node.value;
        if (id === 'fullName') {
          if (!node.value.trim()) {
            state.genderManual = false;
            state.nameManual = false;
            state.nameGenitive = '';
            dom.nameGenitive.value = '';
            updateNameGenUi();
          } else {
            if (!state.genderManual) {
              const detected = detectGenderByPatronymic(node.value);
              if (detected && detected !== state.gender) {
                state.gender = detected;
                syncGenderControl();
              }
            }
            if (!state.nameManual) {
              state.nameGenitive = E.declineFullName(node.value, state.gender);
              dom.nameGenitive.value = state.nameGenitive;
            }
          }
        }
        if (id === 'nameGenitive') {
          if (!node.value.trim()) {
            state.nameManual = false;
            state.nameGenitive = E.declineFullName(state.fullName, state.gender);
            dom.nameGenitive.value = state.nameGenitive;
          } else {
            state.nameManual = true;
          }
          updateNameGenUi();
        }
        if (id === 'addressee') updateAddresseePresets();
        onUserEdit();
      });
    });

    ['performance', 'discipline', 'team', 'activity', 'health', 'sports', 'militaryAttitude'].forEach(id => {
      dom[id].addEventListener('change', () => {
        state[id] = dom[id].value;
        onUserEdit();
      });
    });

    dom.present.addEventListener('change', () => {
      state.present = dom.present.checked;
      dom.periodTo.disabled = state.present;
      onUserEdit();
    });

    ['noBadHabits', 'noRecord', 'noPdn', 'stamp', 'includeClosing'].forEach(id => {
      dom[id].addEventListener('change', () => {
        state[id] = dom[id].checked;
        onUserEdit();
      });
    });

    dom.todayBtn.addEventListener('click', () => {
      state.docDate = E.todayISO();
      dom.docDate.value = state.docDate;
      onUserEdit();
    });

    dom.tabForm.addEventListener('click', () => setMobileTab('form', { scroll: true }));
    dom.tabPreview.addEventListener('click', () => setMobileTab('preview', { scroll: true }));

    dom.zoomBtn.addEventListener('click', () => {
      const on = dom.previewPane.classList.toggle('is-zoomed');
      dom.zoomBtn.classList.toggle('is-active', on);
      dom.zoomBtn.setAttribute('aria-pressed', String(on));
      dom.zoomBtn.title = on ? 'Вернуть лист по ширине экрана' : 'Показать лист в полном размере';
      dom.zoomLabel.textContent = on ? 'Уместить' : 'Крупнее';
      window.requestAnimationFrame(() => {
        fitPreview();
        updatePageEstimate();
      });
    });

    dom.docxBtn.addEventListener('click', downloadDocx);
    dom.printBtn.addEventListener('click', () => {
      if (!canExport()) return;
      window.print();
    });
    dom.copyBtn.addEventListener('click', copyDocumentText);

    dom.demoBtn.addEventListener('click', handleDemoClick);
    dom.clearBtn.addEventListener('click', openClearDialog);
    dom.cancelClear.addEventListener('click', () => {
      pendingClearSnapshot = null;
      if (dom.clearDialog && dom.clearDialog.open) dom.clearDialog.close();
    });
    dom.confirmClear.addEventListener('click', confirmClear);

    dom.clearDialog.addEventListener('click', event => {
      if (event.target === dom.clearDialog) {
        pendingClearSnapshot = null;
        dom.clearDialog.close();
      }
    });
    dom.clearDialog.addEventListener('close', () => {
      document.body.classList.remove('is-dialog-open');
      pendingClearSnapshot = null;
    });

    dom.toastAction.addEventListener('click', () => {
      const handler = toastActionHandler;
      hideToast(true);
      if (handler) handler();
    });
    dom.toast.addEventListener('mouseenter', pauseToastTimer);
    dom.toast.addEventListener('mouseleave', resumeToastTimer);
    dom.toast.addEventListener('focusin', pauseToastTimer);
    dom.toast.addEventListener('focusout', event => {
      if (!dom.toast.contains(event.relatedTarget)) resumeToastTimer();
    });

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);

    window.addEventListener('pagehide', () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (err) { /* ничего не делаем */ }
      }
    });

    window.addEventListener('resize', () => {
      window.requestAnimationFrame(() => {
        fitPreview();
        updatePageEstimate();
      });
    });

    if ('ResizeObserver' in window && dom.previewScroll) {
      let pendingFrame = 0;
      const observer = new ResizeObserver(() => {
        if (pendingFrame) return;
        pendingFrame = window.requestAnimationFrame(() => {
          pendingFrame = 0;
          fitPreview();
        });
      });
      observer.observe(dom.previewScroll);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Запуск                                                             */
  /* ------------------------------------------------------------------ */

  function init() {
    cacheDom();
    buildTraits();
    bindEvents();

    const saved = loadStateFromStorage();
    state = saved || getDemoState('military', 'student');

    dom.workspace.dataset.tab = 'form';
    syncForm();
    renderPreview();

    if (saved) {
      setSaveState('saved');
    } else {
      saveNow();
    }

    // Удобно для отладки и автотестов: только чтение состояния.
    window.HarakteristikaApp = {
      getState: () => cloneState(state)
    };
  }

  init();
})();
