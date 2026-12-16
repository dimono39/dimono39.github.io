(function () {
  'use strict';

  var Kit = window.LabKit;
  var MASS_KG = 0.2;
  var G = 9.8;
  var LENGTH_M = 0.8;
  var FRICTION_N = 0.4;
  var PX_PER_M = 500;
  var BASE_X = 90;
  var BASE_Y = 360;
  var START_S = 80;
  var END_S = 300;

  var state = {
    height: 0.3,
    readings: {},
    pulling: false
  };

  var visual = {
    s: START_S,
    tween: null
  };

  var el = {
    efficiencySvg: Kit.byId('efficiencySvg'),
    efficiencyRamp: Kit.byId('efficiencyRamp'),
    effTopExt: Kit.byId('effTopExt'),
    effBaseExt: Kit.byId('effBaseExt'),
    effHeightLine: Kit.byId('effHeightLine'),
    effHeightLabel: Kit.byId('effHeightLabel'),
    efficiencyBlockGroup: Kit.byId('efficiencyBlockGroup'),
    efficiencyDesc: Kit.byId('efficiencyDesc'),
    effHeightOut: Kit.byId('effHeightOut'),
    effForceOut: Kit.byId('effForceOut'),
    heightRange: Kit.byId('heightRange'),
    heightOut: Kit.byId('heightOut'),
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
    resultUnit: Kit.byId('resultUnit'),
    resultCaption: Kit.byId('resultCaption'),
    conclusionText: Kit.byId('conclusionText')
  };

  function round(value, digits) {
    var factor = Math.pow(10, digits);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function currentKey() {
    return state.height.toFixed(2);
  }

  function currentReading() {
    return state.readings[currentKey()] || null;
  }

  function geometry(height) {
    var heightPx = height * PX_PER_M;
    var lengthPx = LENGTH_M * PX_PER_M;
    var runPx = Math.sqrt(lengthPx * lengthPx - heightPx * heightPx);
    return {
      heightPx: heightPx,
      lengthPx: lengthPx,
      runPx: runPx,
      xTop: BASE_X + runPx,
      yTop: BASE_Y - heightPx,
      angleDeg: Math.atan2(heightPx, runPx) * 180 / Math.PI
    };
  }

  function computeReading(height) {
    var forceExact = MASS_KG * G * height / LENGTH_M + FRICTION_N;
    var forceN = round(forceExact, 2);
    var ap = round(MASS_KG * G * height, 3);
    var az = round(forceN * LENGTH_M, 3);
    var eta = ap / az * 100;

    return {
      key: height.toFixed(2),
      height: height,
      forceN: forceN,
      ap: ap,
      az: az,
      eta: eta,
      recorded: false
    };
  }

  function blockTransform(geometryValue, s) {
    var angle = geometryValue.angleDeg * Math.PI / 180;
    var x = BASE_X + s * Math.cos(angle);
    var y = BASE_Y - s * Math.sin(angle);
    return 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ') rotate(' +
      (-geometryValue.angleDeg).toFixed(2) + ')';
  }

  function renderStage() {
    var g = geometry(state.height);
    var dimX = g.xTop + 20;
    var reading = currentReading();
    var s = state.pulling ? visual.s : (reading ? END_S : START_S);
    var hLabelY = (g.yTop + BASE_Y) / 2;

    el.efficiencyRamp.setAttribute(
      'd',
      'M ' + BASE_X + ' ' + BASE_Y + ' L ' + g.xTop.toFixed(2) + ' ' + g.yTop.toFixed(2) +
      ' L ' + g.xTop.toFixed(2) + ' ' + BASE_Y + ' Z'
    );
    el.effTopExt.setAttribute('x1', g.xTop.toFixed(2));
    el.effTopExt.setAttribute('y1', g.yTop.toFixed(2));
    el.effTopExt.setAttribute('x2', dimX.toFixed(2));
    el.effTopExt.setAttribute('y2', g.yTop.toFixed(2));
    el.effBaseExt.setAttribute('x1', g.xTop.toFixed(2));
    el.effBaseExt.setAttribute('x2', dimX.toFixed(2));
    el.effBaseExt.setAttribute('y1', BASE_Y);
    el.effBaseExt.setAttribute('y2', BASE_Y);
    el.effHeightLine.setAttribute('x1', dimX.toFixed(2));
    el.effHeightLine.setAttribute('x2', dimX.toFixed(2));
    el.effHeightLine.setAttribute('y1', BASE_Y);
    el.effHeightLine.setAttribute('y2', g.yTop.toFixed(2));
    el.effHeightLabel.setAttribute('x', (dimX + 12).toFixed(2));
    el.effHeightLabel.setAttribute('y', (hLabelY + 4).toFixed(2));
    el.effHeightLabel.textContent = 'h = ' + Kit.fmt(state.height, 2) + ' м';
    el.efficiencyBlockGroup.setAttribute('transform', blockTransform(g, s));
    el.efficiencyDesc.textContent = 'Наклонная плоскость длиной 0,8 метра и высотой ' +
      Kit.fmt(state.height, 2) + ' метра. Брусок массой 0,2 килограмма.';
  }

  function renderJournal() {
    var rows = Object.keys(state.readings)
      .map(function (key) { return state.readings[key]; })
      .filter(function (row) { return row.recorded; })
      .sort(function (a, b) { return a.height - b.height; });

    if (!rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="4">Пока пусто. Измерьте силу тяги и запишите результат.</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (row, index) {
        return '<tr>' +
          '<td>' + (index + 1) + '</td>' +
          '<td>' + Kit.fmt(row.height, 2) + '</td>' +
          '<td>' + Kit.fmt(row.forceN, 2) + '</td>' +
          '<td>' + Kit.fmt(row.eta, 1) + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из 7';
  }

  function renderResult() {
    var reading = currentReading();

    if (!reading) {
      el.resultPanel.classList.remove('is-filled');
      el.resultValue.textContent = '—';
      el.resultUnit.hidden = true;
      el.resultCaption.textContent = 'Выберите высоту, измерьте силу тяги и запишите результат.';
      el.conclusionText.textContent = 'Здесь появится вывод о КПД наклонной плоскости.';
      return;
    }

    el.resultPanel.classList.add('is-filled');
    el.resultValue.textContent = Kit.fmt(reading.eta, 1);
    el.resultUnit.hidden = false;
    el.resultCaption.textContent = 'h = ' + Kit.fmt(reading.height, 2) + ' м · Aп = ' +
      Kit.fmt(reading.ap, 3) + ' Дж, Aз = ' + Kit.fmt(reading.az, 3) + ' Дж.';
    el.conclusionText.textContent = 'КПД наклонной плоскости — ' + Kit.fmt(reading.eta, 1) +
      ' %. Часть затраченной работы идёт на преодоление трения.';
  }

  function setHint(node, text, tone) {
    node.textContent = text;
    node.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function render() {
    var reading = currentReading();
    var recorded = reading && reading.recorded;

    renderStage();
    renderJournal();
    renderResult();

    el.heightRange.value = String(state.height);
    el.heightOut.textContent = Kit.fmt(state.height, 2) + ' м';
    el.effHeightOut.textContent = Kit.fmt(state.height, 2) + ' м';
    el.effForceOut.textContent = reading ? Kit.fmt(reading.forceN, 2) + ' Н' : '—';

    el.heightRange.disabled = state.pulling;
    el.pullBtn.disabled = state.pulling || Boolean(reading);
    el.pullBtn.textContent = state.pulling
      ? 'Тянем…'
      : (reading ? 'Измерение выполнено' : 'Измерить силу тяги');

    el.recordBtn.disabled = !reading || recorded;
    el.recordBtn.textContent = recorded ? 'Уже записано' : 'Записать измерение';
    el.step2Num.classList.toggle('is-done', Boolean(reading));
    el.step3Num.classList.toggle('is-done', Boolean(recorded));

    if (state.pulling) {
      setHint(el.pullHint, 'Брусок движется равномерно по плоскости…', '');
    } else if (reading) {
      setHint(el.pullHint, 'Сила тяги измерена. Запишите результат.', 'is-good');
    } else {
      setHint(el.pullHint, 'Нажмите, чтобы поднять брусок.', '');
    }

    if (recorded) {
      setHint(el.recordHint, 'Измерение уже в журнале. Выберите другую высоту.', '');
    } else if (reading) {
      setHint(el.recordHint, 'Запишите результат в журнал.', 'is-good');
    } else {
      setHint(el.recordHint, 'Сначала измерьте силу тяги.', '');
    }
  }

  function cancelTween() {
    if (visual.tween) {
      visual.tween.cancel();
      visual.tween = null;
    }
  }

  function onHeightInput() {
    if (state.pulling) {
      return;
    }
    cancelTween();
    state.height = Number(el.heightRange.value);
    visual.s = START_S;
    render();
  }

  function pull() {
    if (state.pulling || currentReading()) {
      return;
    }

    cancelTween();
    state.pulling = true;
    visual.s = START_S;
    render();

    visual.tween = Kit.tween({
      from: START_S,
      to: END_S,
      duration: 850,
      onUpdate: function (s) {
        visual.s = s;
        renderStage();
      },
      onDone: function () {
        visual.tween = null;
        state.pulling = false;
        state.readings[currentKey()] = computeReading(state.height);
        visual.s = END_S;
        render();
        Kit.announce('Сила тяги измерена: ' + Kit.fmt(currentReading().forceN, 2) + ' ньютона.');
      }
    });
  }

  function record() {
    var reading = currentReading();
    if (!reading || reading.recorded) {
      return;
    }
    reading.recorded = true;
    render();
    Kit.announce('КПД записан в журнал.');
  }

  function reset() {
    cancelTween();
    state.height = 0.3;
    state.readings = {};
    state.pulling = false;
    visual.s = START_S;
    render();
    Kit.announce('Опыт сброшен.');
  }

  el.heightRange.addEventListener('input', onHeightInput);
  el.pullBtn.addEventListener('click', pull);
  el.recordBtn.addEventListener('click', record);
  el.resetBtn.addEventListener('click', reset);

  render();
})();
