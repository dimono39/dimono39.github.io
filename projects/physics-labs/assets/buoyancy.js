(function () {
  'use strict';

  var Kit = window.LabKit;
  var G = 9.8;
  var BODY_VOLUME_M3 = 100 / 1000000;
  var P_AIR = 2.6;
  var START_Y = 170;
  var END_Y = 350;
  var BODY_HALF = 40;
  var INITIAL_ML = 300;
  var BODY_VOLUME_ML = 100;
  var WATER_BOTTOM_Y = 432;
  var WATER_RECT_BOTTOM = 442;
  var ML_TO_PX = 0.42;

  var LIQUIDS = {
    water: { name: 'Вода', density: 1000 },
    oil: { name: 'Масло', density: 900 },
    kerosene: { name: 'Керосин', density: 800 }
  };
  var ORDER = ['water', 'oil', 'kerosene'];

  var state = {
    liquidId: 'water',
    submersion: 0,
    recorded: {}
  };

  var el = {
    buoyancySvg: Kit.byId('buoyancySvg'),
    buoyancyString: Kit.byId('buoyancyString'),
    buoyancyBodyGroup: Kit.byId('buoyancyBodyGroup'),
    buoyancyWater: Kit.byId('buoyancyWater'),
    buoyancySurface: Kit.byId('buoyancySurface'),
    buoyancyTicks: Kit.byId('buoyancyTicks'),
    buoyancyScaleReadout: Kit.byId('buoyancyScaleReadout'),
    buoyancyDesc: Kit.byId('buoyancyDesc'),
    buoyancyAirOut: Kit.byId('buoyancyAirOut'),
    buoyancyScaleOut: Kit.byId('buoyancyScaleOut'),
    buoyancyForceOut: Kit.byId('buoyancyForceOut'),
    liquidDensityOut: Kit.byId('liquidDensityOut'),
    submersionRange: Kit.byId('submersionRange'),
    submersionOut: Kit.byId('submersionOut'),
    recordBtn: Kit.byId('recordBtn'),
    recordHint: Kit.byId('recordHint'),
    resetBtn: Kit.byId('resetBtn'),
    step3Num: Kit.byId('step3Num'),
    journalBody: Kit.byId('journalBody'),
    journalBadge: Kit.byId('journalBadge'),
    resultPanel: Kit.byId('resultPanel'),
    resultValue: Kit.byId('resultValue'),
    resultUnit: Kit.byId('resultUnit'),
    resultCaption: Kit.byId('resultCaption'),
    conclusionText: Kit.byId('conclusionText')
  };

  var liquidButtons = Kit.all('.choice-btn[data-liquid]');

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  function currentLiquid() {
    return LIQUIDS[state.liquidId];
  }

  function fullBuoyancy(liquidId) {
    return LIQUIDS[liquidId].density * G * BODY_VOLUME_M3;
  }

  function readings(liquidId, percent) {
    var full = fullBuoyancy(liquidId);
    var submersion = percent / 100;
    var currentP = round2(P_AIR - full * submersion);
    return {
      p1: P_AIR,
      p2: currentP,
      force: round2(P_AIR - currentP)
    };
  }

  function isCurrentRecorded() {
    return Boolean(state.recorded[state.liquidId]);
  }

  function buildTicks() {
    var parts = [];
    for (var ml = 0; ml <= 500; ml += 20) {
      var y = WATER_BOTTOM_Y - ml * ML_TO_PX;
      var major = ml % 100 === 0;
      parts.push(
        '<line class="beaker-tick' + (major ? ' major' : '') + '" x1="413" y1="' + y.toFixed(2) +
        '" x2="' + (major ? 395 : 403) + '" y2="' + y.toFixed(2) + '"/>'
      );
      if (major) {
        parts.push(
          '<text class="beaker-label" x="426" y="' + (y + 4).toFixed(2) + '">' + ml + '</text>'
        );
      }
    }
    parts.push('<text class="beaker-label" x="464" y="230">мл</text>');
    el.buoyancyTicks.innerHTML = parts.join('');
  }

  function renderScene() {
    var progress = state.submersion / 100;
    var centerY = START_Y + (END_Y - START_Y) * progress;
    var currentMl = INITIAL_ML + BODY_VOLUME_ML * progress;
    var surfaceY = WATER_BOTTOM_Y - currentMl * ML_TO_PX;
    var currentReading = readings(state.liquidId, state.submersion);

    el.buoyancyString.setAttribute('y2', (centerY - BODY_HALF).toFixed(2));
    el.buoyancyBodyGroup.setAttribute('transform', 'translate(300 ' + centerY.toFixed(2) + ')');
    el.buoyancyWater.setAttribute('y', surfaceY.toFixed(2));
    el.buoyancyWater.setAttribute('height', (WATER_RECT_BOTTOM - surfaceY).toFixed(2));
    el.buoyancySurface.setAttribute('cy', surfaceY.toFixed(2));
    el.buoyancyScaleReadout.textContent = Kit.fmt(currentReading.p2, 2);
    el.buoyancyDesc.textContent = 'Цилиндр погружён на ' + state.submersion +
      ' процентов. Динамометр показывает ' + Kit.fmt(currentReading.p2, 2) + ' ньютона.';
  }

  function renderJournal() {
    var rows = ORDER.filter(function (id) { return Boolean(state.recorded[id]); });

    if (!rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="4">Пока пусто. Погрузите цилиндр и запишите измерение.</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (id) {
        var record = state.recorded[id];
        return '<tr>' +
          '<td>' + LIQUIDS[id].name + '</td>' +
          '<td>' + Kit.fmt(record.p1, 2) + '</td>' +
          '<td>' + Kit.fmt(record.p2, 2) + '</td>' +
          '<td>' + Kit.fmt(record.force, 2) + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из ' + ORDER.length;
  }

  function renderResult() {
    var record = state.recorded[state.liquidId];
    var preview = !record && state.submersion === 100;
    var currentReading = readings(state.liquidId, 100);
    var force = record ? record.force : (preview ? currentReading.force : null);
    var filled = force !== null;

    el.resultPanel.classList.toggle('is-filled', filled);

    if (!filled) {
      el.resultValue.textContent = '—';
      el.resultUnit.hidden = true;
      el.resultCaption.textContent = state.submersion < 100
        ? 'Полностью погрузите тело (100 %) и запишите измерение.'
        : 'Запишите измерение в журнал.';
      el.conclusionText.textContent = 'Здесь появится вывод о выталкивающей силе.';
      return;
    }

    el.resultValue.textContent = Kit.fmt(force, 2);
    el.resultUnit.hidden = false;
    el.resultCaption.textContent = record
      ? LIQUIDS[state.liquidId].name + ' · P₁ = ' + Kit.fmt(record.p1, 2) + ' Н, P₂ = ' +
        Kit.fmt(record.p2, 2) + ' Н.'
      : 'Тело полностью погружено. Нажмите «Записать измерение».';
    el.conclusionText.textContent = record
      ? 'Выталкивающая сила в жидкости «' + LIQUIDS[state.liquidId].name + '» — ' +
        Kit.fmt(force, 2) + ' Н. Она равна весу вытесненной телом жидкости.'
      : 'Тело полностью погружено. Запишите результат, чтобы сохранить его в журнале.';
  }

  function setHint(text, tone) {
    el.recordHint.textContent = text;
    el.recordHint.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function render() {
    var liquid = currentLiquid();
    var currentReading = readings(state.liquidId, state.submersion);
    var recorded = isCurrentRecorded();

    renderScene();
    renderJournal();
    renderResult();

    el.buoyancyAirOut.textContent = Kit.fmt(currentReading.p1, 2) + ' Н';
    el.buoyancyScaleOut.textContent = Kit.fmt(currentReading.p2, 2) + ' Н';
    el.buoyancyForceOut.textContent = Kit.fmt(currentReading.force, 2) + ' Н';

    el.liquidDensityOut.textContent = liquid.density + ' кг/м³';
    el.submersionRange.value = String(state.submersion);
    el.submersionOut.textContent = state.submersion + ' %';

    liquidButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.liquid === state.liquidId));
    });

    el.recordBtn.disabled = state.submersion !== 100 || recorded;
    el.recordBtn.textContent = recorded ? 'Уже в журнале' : 'Записать измерение';
    el.step3Num.classList.toggle('is-done', recorded);

    if (recorded) {
      setHint('Результат записан. Выберите другую жидкость.', 'is-good');
    } else if (state.submersion === 100) {
      setHint('Тело полностью в жидкости. Запишите результат.', 'is-good');
    } else {
      setHint('Опустите тело полностью (100 %).', '');
    }
  }

  function selectLiquid(liquidId) {
    if (liquidId === state.liquidId) {
      return;
    }
    state.liquidId = liquidId;
    state.submersion = state.recorded[liquidId] ? 100 : 0;
    render();
    Kit.announce('Выбрана жидкость: ' + LIQUIDS[liquidId].name + '.');
  }

  function setSubmersion(value) {
    state.submersion = Kit.clamp(Number(value), 0, 100);
    render();
  }

  function record() {
    if (state.submersion !== 100 || isCurrentRecorded()) {
      return;
    }
    var reading = readings(state.liquidId, 100);
    state.recorded[state.liquidId] = reading;
    render();
    Kit.announce('Выталкивающая сила: ' + Kit.fmt(reading.force, 2) + ' ньютона.');
  }

  function reset() {
    state.liquidId = 'water';
    state.submersion = 0;
    state.recorded = {};
    render();
    Kit.announce('Опыт сброшен.');
  }

  liquidButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      selectLiquid(button.dataset.liquid);
    });
  });

  el.submersionRange.addEventListener('input', function () {
    setSubmersion(el.submersionRange.value);
  });

  el.recordBtn.addEventListener('click', record);
  el.resetBtn.addEventListener('click', reset);

  el.buoyancyBodyGroup.innerHTML =
    '<rect class="buoyancy-body" x="-28" y="-40" width="56" height="80" rx="14"/>' +
    '<rect class="buoyancy-body-shine" x="-18" y="-32" width="8" height="64" rx="4"/>';

  buildTicks();
  render();
})();
