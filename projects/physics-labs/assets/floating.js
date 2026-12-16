(function () {
  'use strict';

  var Kit = window.LabKit;
  var INITIAL_ML = 300;
  var BODY_VOLUME_ML = 100;
  var WATER_BOTTOM_Y = 326;
  var WATER_RECT_BOTTOM = 334;
  var ML_TO_PX = 0.5;
  var BODY_HEIGHT = 72;

  var BODIES = {
    pine: { name: 'Сосна', density: 400, kind: 'pine' },
    ice: { name: 'Лёд', density: 900, kind: 'ice' },
    aluminum: { name: 'Алюминий', density: 2700, kind: 'aluminum' }
  };
  var LIQUIDS = {
    oil: { name: 'Масло', density: 900, inWord: 'в масле', liquidClass: 'liquid-oil' },
    water: { name: 'Вода', density: 1000, inWord: 'в воде', liquidClass: 'liquid-water' },
    glycerin: { name: 'Глицерин', density: 1260, inWord: 'в глицерине', liquidClass: 'liquid-glycerin' }
  };
  var BODY_ORDER = ['pine', 'ice', 'aluminum'];
  var LIQUID_ORDER = ['oil', 'water', 'glycerin'];

  var MODE_TEXT = { sink: 'тонет', float: 'плавает', suspend: 'плавает внутри' };
  var MODE_SIGN = { sink: '>', float: '<', suspend: '=' };

  var state = {
    bodyId: 'pine',
    liquidId: 'water',
    recorded: {}
  };

  var visual = {
    centerY: 148.8,
    surfaceY: 156,
    tween: null
  };

  var el = {
    floatingSvg: Kit.byId('floatingSvg'),
    floatingWater: Kit.byId('floatingWater'),
    floatingSurface: Kit.byId('floatingSurface'),
    floatingBodyGroup: Kit.byId('floatingBodyGroup'),
    floatingBodyRect: Kit.byId('floatingBodyRect'),
    floatingTicks: Kit.byId('floatingTicks'),
    floatingDesc: Kit.byId('floatingDesc'),
    floatingBodyDensityOut: Kit.byId('floatingBodyDensityOut'),
    floatingLiquidDensityOut: Kit.byId('floatingLiquidDensityOut'),
    floatingStateOut: Kit.byId('floatingStateOut'),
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

  var bodyButtons = Kit.all('.choice-btn[data-body]');
  var liquidButtons = Kit.all('.choice-btn[data-liquid]');

  function keyFor(bodyId, liquidId) {
    return bodyId + ':' + liquidId;
  }

  function modeFor(bodyId, liquidId) {
    var body = BODIES[bodyId];
    var liquid = LIQUIDS[liquidId];
    if (body.density > liquid.density) {
      return 'sink';
    }
    if (body.density < liquid.density) {
      return 'float';
    }
    return 'suspend';
  }

  function targetValues() {
    var body = BODIES[state.bodyId];
    var liquid = LIQUIDS[state.liquidId];
    var mode = modeFor(state.bodyId, state.liquidId);
    var ratio = body.density / liquid.density;
    var displacedMl = mode === 'float' ? ratio * BODY_VOLUME_ML : BODY_VOLUME_ML;
    var surfaceY = WATER_BOTTOM_Y - (INITIAL_ML + displacedMl) * ML_TO_PX;
    var centerY;

    if (mode === 'float') {
      centerY = surfaceY + BODY_HEIGHT * (ratio - 0.5);
    } else if (mode === 'suspend') {
      centerY = (surfaceY + WATER_RECT_BOTTOM) / 2;
    } else {
      centerY = WATER_RECT_BOTTOM - BODY_HEIGHT / 2 - 4;
    }

    return { mode: mode, surfaceY: surfaceY, centerY: centerY };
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
    parts.push('<text class="beaker-label" x="464" y="84">мл</text>');
    el.floatingTicks.innerHTML = parts.join('');
  }

  function renderScene() {
    var body = BODIES[state.bodyId];
    var liquid = LIQUIDS[state.liquidId];

    el.floatingBodyRect.setAttribute('class', 'floating-body floating-' + body.kind);
    el.floatingBodyGroup.setAttribute('transform', 'translate(300 ' + visual.centerY.toFixed(2) + ')');
    el.floatingWater.setAttribute('class', 'beaker-water ' + liquid.liquidClass);
    el.floatingSurface.setAttribute('class', 'beaker-water-top ' + liquid.liquidClass);
    el.floatingWater.setAttribute('y', visual.surfaceY.toFixed(2));
    el.floatingWater.setAttribute('height', (WATER_RECT_BOTTOM - visual.surfaceY).toFixed(2));
    el.floatingSurface.setAttribute('cy', visual.surfaceY.toFixed(2));
    el.floatingDesc.textContent = BODIES[state.bodyId].name + ' ' + LIQUIDS[state.liquidId].inWord +
      ': ' + MODE_TEXT[modeFor(state.bodyId, state.liquidId)] + '.';
  }

  function renderJournal() {
    var rows = [];

    BODY_ORDER.forEach(function (bodyId) {
      LIQUID_ORDER.forEach(function (liquidId) {
        var record = state.recorded[keyFor(bodyId, liquidId)];
        if (record) {
          rows.push(record);
        }
      });
    });

    if (!rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="4">Пока пусто. Выберите тело и жидкость и запишите наблюдение.</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (row) {
        return '<tr>' +
          '<td>' + BODIES[row.bodyId].name + ' / ' + LIQUIDS[row.liquidId].name + '</td>' +
          '<td>' + BODIES[row.bodyId].density + '</td>' +
          '<td>' + LIQUIDS[row.liquidId].density + '</td>' +
          '<td>' + MODE_TEXT[row.mode] + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из 9';
  }

  function renderResult() {
    var record = state.recorded[keyFor(state.bodyId, state.liquidId)];

    if (!record) {
      el.resultPanel.classList.remove('is-filled');
      el.resultValue.textContent = '—';
      el.resultCaption.textContent = 'Запишите наблюдение, чтобы увидеть условие плавания.';
      el.conclusionText.textContent = 'Здесь появится вывод о поведении выбранного тела.';
      return;
    }

    var body = BODIES[state.bodyId];
    var liquid = LIQUIDS[state.liquidId];

    el.resultPanel.classList.add('is-filled');
    el.resultValue.textContent = 'ρт ' + MODE_SIGN[record.mode] + ' ρж';
    el.resultCaption.textContent = body.name + ' ' + liquid.inWord + ': ' + MODE_TEXT[record.mode] + '.';

    if (record.mode === 'sink') {
      el.conclusionText.textContent = 'Плотность тела (' + body.density +
        ' кг/м³) больше плотности жидкости (' + liquid.density +
        ' кг/м³), поэтому тело тонет.';
    } else if (record.mode === 'suspend') {
      el.conclusionText.textContent = 'Плотности тела и жидкости равны (' + body.density +
        ' кг/м³), поэтому тело плавает внутри жидкости.';
    } else {
      el.conclusionText.textContent = 'Плотность тела (' + body.density +
        ' кг/м³) меньше плотности жидкости (' + liquid.density +
        ' кг/м³), поэтому тело всплывает и плавает на поверхности.';
    }
  }

  function setHint(text, tone) {
    el.recordHint.textContent = text;
    el.recordHint.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function cancelTween() {
    if (visual.tween) {
      visual.tween.cancel();
      visual.tween = null;
    }
  }

  function moveToTarget(animate) {
    var target = targetValues();

    if (!animate) {
      cancelTween();
      visual.centerY = target.centerY;
      visual.surfaceY = target.surfaceY;
      renderScene();
      return;
    }

    cancelTween();
    var fromCenter = visual.centerY;
    var fromSurface = visual.surfaceY;

    visual.tween = Kit.tween({
      from: 0,
      to: 1,
      duration: 650,
      onUpdate: function (progress) {
        visual.centerY = fromCenter + (target.centerY - fromCenter) * progress;
        visual.surfaceY = fromSurface + (target.surfaceY - fromSurface) * progress;
        renderScene();
      },
      onDone: function () {
        visual.tween = null;
        visual.centerY = target.centerY;
        visual.surfaceY = target.surfaceY;
        renderScene();
      }
    });
  }

  function render(animate) {
    var body = BODIES[state.bodyId];
    var liquid = LIQUIDS[state.liquidId];
    var mode = modeFor(state.bodyId, state.liquidId);
    var currentRecorded = Boolean(state.recorded[keyFor(state.bodyId, state.liquidId)]);

    renderJournal();
    renderResult();

    el.floatingBodyDensityOut.textContent = body.density + ' кг/м³';
    el.floatingLiquidDensityOut.textContent = liquid.density + ' кг/м³';
    el.floatingStateOut.textContent = MODE_TEXT[mode];
    el.floatingStateOut.parentElement.classList.toggle('is-accent', mode !== 'sink');
    el.floatingStateOut.parentElement.classList.toggle('is-warn', mode === 'sink');

    bodyButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.body === state.bodyId));
    });
    liquidButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.liquid === state.liquidId));
    });

    el.recordBtn.disabled = currentRecorded;
    el.recordBtn.textContent = currentRecorded ? 'Уже записано' : 'Записать наблюдение';
    el.step3Num.classList.toggle('is-done', currentRecorded);

    if (currentRecorded) {
      setHint('Наблюдение уже в журнале. Выберите другую пару.', '');
    } else {
      setHint('Запишите наблюдение в журнал.', 'is-good');
    }

    moveToTarget(animate);
  }

  function selectBody(bodyId) {
    if (bodyId === state.bodyId) {
      return;
    }
    state.bodyId = bodyId;
    render(true);
    Kit.announce('Выбрано тело: ' + BODIES[bodyId].name + '.');
  }

  function selectLiquid(liquidId) {
    if (liquidId === state.liquidId) {
      return;
    }
    state.liquidId = liquidId;
    render(true);
    Kit.announce('Выбрана жидкость: ' + LIQUIDS[liquidId].name + '.');
  }

  function record() {
    var key = keyFor(state.bodyId, state.liquidId);
    if (state.recorded[key]) {
      return;
    }
    state.recorded[key] = {
      bodyId: state.bodyId,
      liquidId: state.liquidId,
      mode: modeFor(state.bodyId, state.liquidId)
    };
    render(false);
    Kit.announce('Наблюдение записано: ' + MODE_TEXT[state.recorded[key].mode] + '.');
  }

  function reset() {
    state.bodyId = 'pine';
    state.liquidId = 'water';
    state.recorded = {};
    render(false);
    Kit.announce('Опыт сброшен.');
  }

  bodyButtons.forEach(function (button) {
    button.addEventListener('click', function () { selectBody(button.dataset.body); });
  });
  liquidButtons.forEach(function (button) {
    button.addEventListener('click', function () { selectLiquid(button.dataset.liquid); });
  });

  el.recordBtn.addEventListener('click', record);
  el.resetBtn.addEventListener('click', reset);

  buildTicks();
  render(false);
})();
