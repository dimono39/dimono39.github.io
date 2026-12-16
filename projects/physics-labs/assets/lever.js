(function () {
  'use strict';

  var Kit = window.LabKit;
  var PIVOT_X = 300;
  var PIVOT_Y = 140;
  var ARM_STEP = 50;
  var ARM_METERS = 0.1;
  var WEIGHT_N = 1;

  var state = {
    n1: 2,
    d1: 1,
    n2: 1,
    d2: 1,
    rows: []
  };

  var el = {
    leverSvg: Kit.byId('leverSvg'),
    leverBeamGroup: Kit.byId('leverBeamGroup'),
    leverNotches: Kit.byId('leverNotches'),
    leverHooks: Kit.byId('leverHooks'),
    leverStackLeft: Kit.byId('leverStackLeft'),
    leverStackRight: Kit.byId('leverStackRight'),
    momentLeftOut: Kit.byId('momentLeftOut'),
    momentRightOut: Kit.byId('momentRightOut'),
    leverStateOut: Kit.byId('leverStateOut'),
    leftLoads: Kit.byId('leftLoads'),
    leftArm: Kit.byId('leftArm'),
    rightLoads: Kit.byId('rightLoads'),
    rightArm: Kit.byId('rightArm'),
    leftLoadsOut: Kit.byId('leftLoadsOut'),
    leftArmOut: Kit.byId('leftArmOut'),
    rightLoadsOut: Kit.byId('rightLoadsOut'),
    rightArmOut: Kit.byId('rightArmOut'),
    recordBtn: Kit.byId('recordBtn'),
    recordHint: Kit.byId('recordHint'),
    resetBtn: Kit.byId('resetBtn'),
    step3Num: Kit.byId('step3Num'),
    journalBody: Kit.byId('journalBody'),
    journalBadge: Kit.byId('journalBadge'),
    resultPanel: Kit.byId('resultPanel'),
    resultValue: Kit.byId('resultValue'),
    resultCaption: Kit.byId('resultCaption'),
    conclusionText: Kit.byId('conclusionText')
  };

  var sliders = [el.leftLoads, el.leftArm, el.rightLoads, el.rightArm];

  function currentKey() {
    return [state.n1, state.d1, state.n2, state.d2].join(':');
  }

  function momentLeft() {
    return state.n1 * WEIGHT_N * state.d1 * ARM_METERS;
  }

  function momentRight() {
    return state.n2 * WEIGHT_N * state.d2 * ARM_METERS;
  }

  function isBalanced() {
    return Math.abs(momentLeft() - momentRight()) < 1e-9;
  }

  function isCurrentRecorded() {
    var key = currentKey();
    return state.rows.some(function (row) {
      return row.key === key;
    });
  }

  function targetAngle() {
    var difference = momentRight() - momentLeft();
    return Kit.clamp(difference * 16, -12, 12);
  }

  function buildNotches() {
    var parts = [];
    for (var i = 1; i <= 4; i += 1) {
      parts.push('<line class="lever-notch" x1="' + (PIVOT_X - i * ARM_STEP) +
        '" y1="132" x2="' + (PIVOT_X - i * ARM_STEP) + '" y2="148"/>');
      parts.push('<line class="lever-notch" x1="' + (PIVOT_X + i * ARM_STEP) +
        '" y1="132" x2="' + (PIVOT_X + i * ARM_STEP) + '" y2="148"/>');
    }
    el.leverNotches.innerHTML = parts.join('');
  }

  function hooksMarkup() {
    return '<circle class="lever-hook" cx="' + (PIVOT_X - state.d1 * ARM_STEP) +
      '" cy="' + PIVOT_Y + '" r="7"/>' +
      '<circle class="lever-hook" cx="' + (PIVOT_X + state.d2 * ARM_STEP) +
      '" cy="' + PIVOT_Y + '" r="7"/>';
  }

  function stackMarkup(count) {
    var parts = ['<line class="lever-string" x1="0" y1="0" x2="0" y2="16"/>'];
    for (var i = 0; i < count; i += 1) {
      var y = 16 + i * 18;
      parts.push('<rect class="lever-weight" x="-26" y="' + y + '" width="52" height="16" rx="5"/>');
      parts.push('<text class="lever-weight-label" x="0" y="' + (y + 11) +
        '" text-anchor="middle">1 Н</text>');
    }
    return parts.join('');
  }

  function renderVisual(angle) {
    var radians = angle * Math.PI / 180;
    var cos = Math.cos(radians);
    var sin = Math.sin(radians);
    var leftX = PIVOT_X - state.d1 * ARM_STEP * cos;
    var leftY = PIVOT_Y - state.d1 * ARM_STEP * sin;
    var rightX = PIVOT_X + state.d2 * ARM_STEP * cos;
    var rightY = PIVOT_Y + state.d2 * ARM_STEP * sin;

    el.leverBeamGroup.setAttribute(
      'transform',
      'rotate(' + angle.toFixed(2) + ' ' + PIVOT_X + ' ' + PIVOT_Y + ')'
    );
    el.leverHooks.innerHTML = hooksMarkup();
    el.leverStackLeft.innerHTML = stackMarkup(state.n1);
    el.leverStackRight.innerHTML = stackMarkup(state.n2);
    el.leverStackLeft.setAttribute('transform', 'translate(' + leftX.toFixed(2) + ' ' + leftY.toFixed(2) + ')');
    el.leverStackRight.setAttribute('transform', 'translate(' + rightX.toFixed(2) + ' ' + rightY.toFixed(2) + ')');
  }

  function renderJournal() {
    if (!state.rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="5">Пока пусто. Найдите равновесие и запишите комбинацию.</td></tr>';
    } else {
      el.journalBody.innerHTML = state.rows.map(function (row, index) {
        return '<tr>' +
          '<td>' + (index + 1) + '</td>' +
          '<td>' + row.n1 + '</td>' +
          '<td>' + row.d1 + '</td>' +
          '<td>' + row.n2 + '</td>' +
          '<td>' + row.d2 + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = state.rows.length + ' ' +
      Kit.plural(state.rows.length, 'опыт', 'опыта', 'опытов');
  }

  function renderResult(balanced) {
    if (!balanced) {
      el.resultPanel.classList.remove('is-filled');
      el.resultValue.textContent = '—';
      el.resultCaption.textContent = 'Уравновесьте рычаг, изменяя грузы и плечи.';
      el.conclusionText.textContent = 'Здесь появится вывод об условии равновесия рычага.';
      return;
    }

    var moment = momentLeft();
    el.resultPanel.classList.add('is-filled');
    el.resultValue.textContent = 'M₁ = M₂';
    el.resultCaption.textContent = 'Моменты сил равны: M₁ = M₂ = ' + Kit.fmt(moment, 2) + ' Н·м.';
    el.conclusionText.textContent = 'Рычаг находится в равновесии, когда F₁l₁ = F₂l₂. Это правило моментов: во сколько раз больше плечо, во столько раз меньше нужна сила.';
  }

  function setHint(text, tone) {
    el.recordHint.textContent = text;
    el.recordHint.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function render() {
    var balanced = isBalanced();
    var recorded = isCurrentRecorded();

    renderVisual(targetAngle());
    renderJournal();
    renderResult(balanced);

    el.momentLeftOut.textContent = Kit.fmt(momentLeft(), 2) + ' Н·м';
    el.momentRightOut.textContent = Kit.fmt(momentRight(), 2) + ' Н·м';
    el.leverStateOut.textContent = balanced ? 'равновесие' : 'не уравновешено';
    el.leverStateOut.parentElement.classList.toggle('is-accent', balanced);
    el.leverSvg.classList.toggle('is-balanced', balanced);

    el.leftLoads.value = String(state.n1);
    el.leftArm.value = String(state.d1);
    el.rightLoads.value = String(state.n2);
    el.rightArm.value = String(state.d2);

    el.leftLoadsOut.textContent = state.n1 + ' шт.';
    el.leftArmOut.textContent = state.d1 + ' ед.';
    el.rightLoadsOut.textContent = state.n2 + ' шт.';
    el.rightArmOut.textContent = state.d2 + ' ед.';

    el.recordBtn.disabled = !balanced || recorded;
    el.recordBtn.textContent = recorded ? 'Уже записано' : 'Записать равновесие';
    el.step3Num.classList.toggle('is-done', recorded);

    if (recorded) {
      setHint('Эта комбинация уже в журнале.', '');
    } else if (balanced) {
      setHint('Моменты равны. Запишите комбинацию в журнал.', 'is-good');
    } else {
      setHint('Моменты пока не равны. Измените грузы или плечи.', '');
    }
  }

  function syncFromControls() {
    state.n1 = Number(el.leftLoads.value);
    state.d1 = Number(el.leftArm.value);
    state.n2 = Number(el.rightLoads.value);
    state.d2 = Number(el.rightArm.value);
    render();
  }

  function record() {
    if (!isBalanced() || isCurrentRecorded()) {
      return;
    }
    state.rows.push({
      key: currentKey(),
      n1: state.n1,
      d1: state.d1,
      n2: state.n2,
      d2: state.d2
    });
    render();
    Kit.announce('Равновесие записано.');
  }

  function reset() {
    state.n1 = 2;
    state.d1 = 1;
    state.n2 = 1;
    state.d2 = 1;
    state.rows = [];
    render();
    Kit.announce('Опыт сброшен.');
  }

  sliders.forEach(function (slider) {
    slider.addEventListener('input', syncFromControls);
  });
  el.recordBtn.addEventListener('click', record);
  el.resetBtn.addEventListener('click', reset);

  buildNotches();
  render();
})();
