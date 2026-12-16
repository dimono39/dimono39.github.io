(function () {
  'use strict';

  var Kit = window.LabKit;
  var MU = 0.3;
  var BASE_PRESSURE_N = 2;
  var LOAD_N = 1;
  var MAX_LOADS = 4;
  var SLIDE_DISTANCE = 100;

  var state = {
    loads: 0,
    pulled: false,
    pulling: false,
    rows: []
  };

  var visual = {
    offset: 0,
    tween: null
  };

  var el = {
    frictionSvg: Kit.byId('frictionSvg'),
    frictionAssembly: Kit.byId('frictionAssembly'),
    frictionWeights: Kit.byId('frictionWeights'),
    frictionDesc: Kit.byId('frictionDesc'),
    frictionPressureOut: Kit.byId('frictionPressureOut'),
    frictionOut: Kit.byId('frictionOut'),
    frictionStateOut: Kit.byId('frictionStateOut'),
    loadsOut: Kit.byId('loadsOut'),
    pressureStepOut: Kit.byId('pressureStepOut'),
    minusBtn: Kit.byId('minusBtn'),
    plusBtn: Kit.byId('plusBtn'),
    pullBtn: Kit.byId('pullBtn'),
    pullHint: Kit.byId('pullHint'),
    recordBtn: Kit.byId('recordBtn'),
    recordHint: Kit.byId('recordHint'),
    resetBtn: Kit.byId('resetBtn'),
    step2Num: Kit.byId('step2Num'),
    step3Num: Kit.byId('step3Num'),
    journalBody: Kit.byId('journalBody'),
    journalBadge: Kit.byId('journalBadge'),
    resultPanel: Kit.byId('resultPanel'),
    resultValue: Kit.byId('resultValue'),
    resultCaption: Kit.byId('resultCaption'),
    conclusionText: Kit.byId('conclusionText')
  };

  function pressureN() {
    return BASE_PRESSURE_N + state.loads * LOAD_N;
  }

  function frictionN() {
    return Math.round(pressureN() * MU * 100) / 100;
  }

  function isCurrentRecorded() {
    return state.rows.some(function (row) {
      return row.loads === state.loads;
    });
  }

  function weightsMarkup() {
    var parts = [];
    for (var i = 0; i < state.loads; i += 1) {
      var y = 200 - (i + 1) * 18;
      parts.push(
        '<rect class="friction-weight" x="155" y="' + y + '" width="70" height="16" rx="5"/>'
      );
      parts.push(
        '<text class="friction-weight-label" x="190" y="' + (y + 11) +
        '" text-anchor="middle">1 Н</text>'
      );
    }
    return parts.join('');
  }

  function renderScene() {
    el.frictionWeights.innerHTML = weightsMarkup();
    el.frictionAssembly.setAttribute('transform', 'translate(' + visual.offset.toFixed(2) + ' 0)');
    el.frictionDesc.textContent = 'На бруске ' + state.loads + ' ' +
      Kit.plural(state.loads, 'груз', 'груза', 'грузов') + '. Сила нормального давления ' +
      Kit.fmt(pressureN(), 2) + ' ньютона.';
  }

  function setHint(node, text, tone) {
    node.textContent = text;
    node.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function renderJournal() {
    var rows = state.rows.slice().sort(function (a, b) { return a.loads - b.loads; });

    if (!rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="4">Пока пусто. Измерьте силу трения при разных нагрузках.</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (row, index) {
        return '<tr>' +
          '<td>' + (index + 1) + '</td>' +
          '<td>' + Kit.fmt(row.pressureN, 2) + '</td>' +
          '<td>' + Kit.fmt(row.frictionN, 2) + '</td>' +
          '<td>' + Kit.fmt(row.frictionN / row.pressureN, 2) + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из 5';
  }

  function renderResult() {
    var rows = state.rows;

    if (rows.length < 2) {
      el.resultPanel.classList.remove('is-filled');
      el.resultValue.textContent = '—';
      el.resultCaption.textContent = rows.length === 1
        ? 'Запишите ещё одно измерение с другой нагрузкой.'
        : 'Запишите минимум два измерения с разной нагрузкой.';
      el.conclusionText.textContent = 'Здесь появится вывод о зависимости силы трения от силы давления.';
      return;
    }

    var totalFriction = rows.reduce(function (sum, row) { return sum + row.frictionN; }, 0);
    var totalPressure = rows.reduce(function (sum, row) { return sum + row.pressureN; }, 0);
    var mu = totalFriction / totalPressure;

    el.resultPanel.classList.add('is-filled');
    el.resultValue.textContent = Kit.fmt(mu, 2);
    el.resultCaption.textContent = 'По ' + rows.length + ' ' +
      Kit.plural(rows.length, 'измерению', 'измерениям', 'измерениям') + ' с разной нагрузкой.';
    el.conclusionText.textContent = 'Сила трения прямо пропорциональна силе нормального давления: Fтр = μN. Коэффициент трения μ ≈ ' +
      Kit.fmt(mu, 2) + '.';
  }

  function render() {
    var currentRecorded = isCurrentRecorded();
    var pressure = pressureN();
    var friction = frictionN();

    renderScene();
    renderJournal();
    renderResult();

    el.frictionPressureOut.textContent = Kit.fmt(pressure, 2) + ' Н';
    el.frictionOut.textContent = state.pulled ? Kit.fmt(friction, 2) + ' Н' : '—';
    el.frictionStateOut.textContent = state.pulling
      ? 'скользит'
      : (state.pulled ? 'измерено' : 'покоится');
    el.frictionStateOut.parentElement.classList.toggle('is-accent', state.pulled);

    el.loadsOut.textContent = state.loads + ' ' +
      Kit.plural(state.loads, 'груз', 'груза', 'грузов');
    el.pressureStepOut.textContent = 'N = ' + Kit.fmt(pressure, 2) + ' Н';

    el.minusBtn.disabled = state.pulling || state.loads === 0;
    el.plusBtn.disabled = state.pulling || state.loads >= MAX_LOADS;

    el.pullBtn.disabled = state.pulling || state.pulled || currentRecorded;
    el.pullBtn.textContent = state.pulling
      ? 'Тянем…'
      : (currentRecorded ? 'Измерение уже есть' : (state.pulled ? 'Сила измерена' : 'Потянуть брусок'));

    el.recordBtn.disabled = !state.pulled || currentRecorded;
    el.recordBtn.textContent = currentRecorded ? 'Уже записано' : 'Записать измерение';

    el.step2Num.classList.toggle('is-done', state.pulled || currentRecorded);
    el.step3Num.classList.toggle('is-done', currentRecorded);

    if (state.pulling) {
      setHint(el.pullHint, 'Брусок скользит по поверхности…', '');
    } else if (currentRecorded) {
      setHint(el.pullHint, 'Для этой нагрузки измерение уже есть. Измените число грузов.', '');
    } else if (state.pulled) {
      setHint(el.pullHint, 'Сила трения измерена. Запишите результат.', 'is-good');
    } else {
      setHint(el.pullHint, 'Нажмите, чтобы измерить силу трения.', '');
    }

    if (currentRecorded) {
      setHint(el.recordHint, 'Измерение уже в журнале. Измените нагрузку.', '');
    } else if (state.pulled) {
      setHint(el.recordHint, 'Запишите результат в журнал.', 'is-good');
    } else {
      setHint(el.recordHint, 'Сначала измерьте силу трения.', '');
    }
  }

  function cancelTween() {
    if (visual.tween) {
      visual.tween.cancel();
      visual.tween = null;
    }
  }

  function changeLoads(delta) {
    if (state.pulling) {
      return;
    }
    state.loads = Kit.clamp(state.loads + delta, 0, MAX_LOADS);
    state.pulled = false;
    visual.offset = 0;
    render();
  }

  function pull() {
    if (state.pulling || state.pulled || isCurrentRecorded()) {
      return;
    }

    cancelTween();
    state.pulling = true;
    state.pulled = false;
    render();

    visual.tween = Kit.tween({
      from: visual.offset,
      to: SLIDE_DISTANCE,
      duration: 900,
      onUpdate: function (offset) {
        visual.offset = offset;
        renderScene();
      },
      onDone: function () {
        visual.tween = null;
        state.pulling = false;
        state.pulled = true;
        render();
        Kit.announce('Сила трения измерена: ' + Kit.fmt(frictionN(), 2) + ' ньютона.');
      }
    });
  }

  function record() {
    if (!state.pulled || isCurrentRecorded()) {
      return;
    }
    state.rows.push({
      loads: state.loads,
      pressureN: pressureN(),
      frictionN: frictionN()
    });
    render();
    Kit.announce('Измерение записано.');
  }

  function reset() {
    cancelTween();
    state.loads = 0;
    state.pulled = false;
    state.pulling = false;
    state.rows = [];
    visual.offset = 0;
    render();
    Kit.announce('Опыт сброшен.');
  }

  el.minusBtn.addEventListener('click', function () { changeLoads(-1); });
  el.plusBtn.addEventListener('click', function () { changeLoads(1); });
  el.pullBtn.addEventListener('click', pull);
  el.recordBtn.addEventListener('click', record);
  el.resetBtn.addEventListener('click', reset);

  render();
})();
