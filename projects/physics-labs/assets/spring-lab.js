(function () {
  'use strict';

  var Model = window.SpringLabModel;
  if (!Model) {
    return;
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var REDUCE_MOTION = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var SCENE = {
    springX: 175,
    springTopY: 80,
    pxPerMm: 1.35,
    initialLengthMm: Model.INITIAL_LENGTH_MM,
    initialY: 80 + Model.INITIAL_LENGTH_MM * 1.35,
    weightWidth: 64,
    weightHeight: 18,
    weightGap: 4,
    springCoils: 14,
    springAmplitude: 16,
    rulerX: 445
  };

  var CHART = {
    width: 560,
    height: 360,
    left: 58,
    right: 18,
    top: 22,
    bottom: 54,
    xMax: 180,
    yMax: 5
  };
  CHART.plotWidth = CHART.width - CHART.left - CHART.right;
  CHART.plotHeight = CHART.height - CHART.top - CHART.bottom;
  CHART.plotBottomY = CHART.height - CHART.bottom;

  var el = {
    springPath: document.getElementById('springPath'),
    springHook: document.getElementById('springHook'),
    weightsGroup: document.getElementById('weightsGroup'),
    extLine: document.getElementById('extLine'),
    extLabel: document.getElementById('extLabel'),
    rulerTicks: document.getElementById('rulerTicks'),
    rulerMarker: document.getElementById('rulerMarker'),
    sceneDesc: document.getElementById('sceneDesc'),
    forceOut: document.getElementById('forceOut'),
    lengthOut: document.getElementById('lengthOut'),
    stretchOut: document.getElementById('stretchOut'),
    minusBtn: document.getElementById('minusBtn'),
    plusBtn: document.getElementById('plusBtn'),
    loadWord: document.getElementById('loadWord'),
    loadMass: document.getElementById('loadMass'),
    recordBtn: document.getElementById('recordBtn'),
    recordHint: document.getElementById('recordHint'),
    analyzeBtn: document.getElementById('analyzeBtn'),
    analyzeHint: document.getElementById('analyzeHint'),
    resetBtn: document.getElementById('resetBtn'),
    step4Num: document.getElementById('step4Num'),
    journalBody: document.getElementById('journalBody'),
    journalBadge: document.getElementById('journalBadge'),
    chartSvg: document.getElementById('chartSvg'),
    chartGrid: document.getElementById('chartGrid'),
    chartAxes: document.getElementById('chartAxes'),
    chartLabels: document.getElementById('chartLabels'),
    chartFit: document.getElementById('chartFit'),
    chartPoints: document.getElementById('chartPoints'),
    chartDesc: document.getElementById('chartDesc'),
    chartHint: document.getElementById('chartHint'),
    resultPanel: document.getElementById('resultPanel'),
    resultValue: document.getElementById('resultValue'),
    resultUnit: document.getElementById('resultUnit'),
    resultCaption: document.getElementById('resultCaption'),
    conclusionText: document.getElementById('conclusionText'),
    liveStatus: document.getElementById('liveStatus')
  };

  var springOptions = Array.prototype.slice.call(document.querySelectorAll('.spring-option'));
  var loadDiscs = Array.prototype.slice.call(document.querySelectorAll('.load-disc'));

  var state = {
    springId: 'A',
    loads: 0,
    rows: [],
    resultShown: false,
    flashRow: null
  };

  var visual = {
    extensionMm: 0,
    rafId: 0
  };

  var flashTimer = 0;
  var announceTimer = 0;

  /* ── Форматирование ─────────────────────────────────────────────────────── */

  function number(value, digits) {
    return Number(value).toFixed(digits).replace('.', ',');
  }

  function formatForce(forceN) {
    return number(forceN, 2) + ' Н';
  }

  function formatLength(lengthMm) {
    return Math.round(lengthMm) + ' мм';
  }

  function formatStiffness(value) {
    return number(value, 1);
  }

  function plural(count, one, few, many) {
    var mod10 = count % 10;
    var mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) {
      return one;
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return few;
    }
    return many;
  }

  /* ── Модель и состояние ─────────────────────────────────────────────────── */

  function currentReading() {
    return Model.measure(state.springId, state.loads);
  }

  function sortedRows() {
    return state.rows.slice().sort(function (a, b) {
      return a.count - b.count;
    });
  }

  function isCurrentLoadRecorded() {
    return state.rows.some(function (row) {
      return row.count === state.loads;
    });
  }

  function canRecordCurrent() {
    return state.loads > 0 && !isCurrentLoadRecorded();
  }

  function canCalculate() {
    return sortedRows().length >= 2;
  }

  /* ── Сцена ──────────────────────────────────────────────────────────────── */

  function springPathD(topY, bottomY) {
    var zigTop = topY + 10;
    var zigBottom = bottomY - 10;
    var step = (zigBottom - zigTop) / SCENE.springCoils;
    var parts = [
      'M ' + SCENE.springX + ' ' + topY.toFixed(2),
      'L ' + SCENE.springX + ' ' + zigTop.toFixed(2)
    ];

    for (var i = 0; i < SCENE.springCoils; i += 1) {
      var start = zigTop + step * i;
      var firstSide = i % 2 === 0 ? -1 : 1;
      var firstY = start + step * 0.28;
      var secondY = start + step * 0.72;
      var endY = start + step;

      parts.push('L ' + (SCENE.springX + firstSide * SCENE.springAmplitude).toFixed(2) + ' ' + firstY.toFixed(2));
      parts.push('L ' + (SCENE.springX - firstSide * SCENE.springAmplitude).toFixed(2) + ' ' + secondY.toFixed(2));
      parts.push('L ' + SCENE.springX + ' ' + endY.toFixed(2));
    }

    parts.push('L ' + SCENE.springX + ' ' + bottomY.toFixed(2));
    return parts.join(' ');
  }

  function buildRulerTicks() {
    var html = [];
    var maxMm = 300;

    for (var mm = 0; mm <= maxMm; mm += 1) {
      var y = SCENE.springTopY + mm * SCENE.pxPerMm;
      var tickClass = 'ruler-tick';
      var tickLength = 4;

      if (mm % 50 === 0) {
        tickClass += ' major';
        tickLength = 17;
      } else if (mm % 10 === 0) {
        tickClass += ' mid';
        tickLength = 11;
      } else if (mm % 5 === 0) {
        tickLength = 7;
      } else {
        tickClass += ' fine';
      }

      html.push(
        '<line class="' + tickClass + '" x1="' + (SCENE.rulerX - tickLength) +
        '" y1="' + y.toFixed(2) + '" x2="' + SCENE.rulerX + '" y2="' + y.toFixed(2) + '"/>'
      );

      if (mm % 50 === 0) {
        html.push(
          '<text class="ruler-label" x="490" y="' + (y + 3.5).toFixed(2) + '">' + mm + '</text>'
        );
      }
    }

    el.rulerTicks.innerHTML = html.join('');
  }

  function weightsMarkup(bottomY) {
    if (state.loads === 0) {
      return '';
    }

    var html = [];
    var startY = bottomY + 5;

    for (var i = 0; i < state.loads; i += 1) {
      var top = startY + i * (SCENE.weightHeight + SCENE.weightGap);
      var left = SCENE.springX - SCENE.weightWidth / 2;

      html.push(
        '<rect class="weight-shadow" x="' + (left + 2).toFixed(2) + '" y="' + (top + 2).toFixed(2) +
        '" width="' + SCENE.weightWidth + '" height="' + SCENE.weightHeight + '" rx="6"/>'
      );
      html.push(
        '<rect class="weight-body" x="' + left.toFixed(2) + '" y="' + top.toFixed(2) +
        '" width="' + SCENE.weightWidth + '" height="' + SCENE.weightHeight + '" rx="6"/>'
      );
      html.push(
        '<rect class="weight-top" x="' + (left + 7).toFixed(2) + '" y="' + (top + 2.8).toFixed(2) +
        '" width="' + (SCENE.weightWidth - 14) + '" height="2.2" rx="1.1"/>'
      );
      html.push(
        '<text class="weight-label" x="' + SCENE.springX + '" y="' + (top + 12.6).toFixed(2) +
        '" text-anchor="middle">102 г</text>'
      );
    }

    return html.join('');
  }

  function renderScene() {
    var extensionMm = visual.extensionMm;
    var lengthMm = SCENE.initialLengthMm + extensionMm;
    var bottomY = SCENE.springTopY + lengthMm * SCENE.pxPerMm;
    var extensionPx = bottomY - SCENE.initialY;

    el.springPath.setAttribute('d', springPathD(SCENE.springTopY, bottomY));
    el.springHook.setAttribute('cy', bottomY.toFixed(2));
    el.weightsGroup.innerHTML = weightsMarkup(bottomY);

    if (extensionPx > 2) {
      el.extLine.style.display = '';
      el.extLine.setAttribute('y1', SCENE.initialY.toFixed(2));
      el.extLine.setAttribute('y2', bottomY.toFixed(2));
      el.extLabel.textContent = 'Δl = ' + Math.round(extensionMm) + ' мм';
      el.extLabel.setAttribute('y', (SCENE.initialY + extensionPx / 2 - 8).toFixed(2));
    } else {
      el.extLine.style.display = 'none';
      el.extLabel.textContent = 'Δl = 0 мм';
      el.extLabel.setAttribute('y', (SCENE.initialY - 10).toFixed(2));
    }

    el.rulerMarker.setAttribute('points',
      SCENE.rulerX + ',' + (bottomY - 4).toFixed(2) + ' ' +
      (SCENE.rulerX - 14) + ',' + bottomY.toFixed(2) + ' ' +
      SCENE.rulerX + ',' + (bottomY + 4).toFixed(2)
    );

    el.sceneDesc.textContent = 'Пружина растянута на ' + Math.round(extensionMm) +
      ' мм, грузов: ' + state.loads + '.';
  }

  function animateSceneTo(targetExtensionMm) {
    window.cancelAnimationFrame(visual.rafId);
    visual.rafId = 0;

    var start = visual.extensionMm;
    var delta = targetExtensionMm - start;

    if (REDUCE_MOTION || Math.abs(delta) < 0.01) {
      visual.extensionMm = targetExtensionMm;
      renderScene();
      return;
    }

    var startedAt = performance.now();
    var duration = 320;

    function frame(now) {
      var progress = Math.min(1, (now - startedAt) / duration);
      var eased = 1 - Math.pow(1 - progress, 3);
      visual.extensionMm = start + delta * eased;
      renderScene();

      if (progress < 1) {
        visual.rafId = window.requestAnimationFrame(frame);
      } else {
        visual.rafId = 0;
        visual.extensionMm = targetExtensionMm;
        renderScene();
      }
    }

    visual.rafId = window.requestAnimationFrame(frame);
  }

  function setSceneInstant(extensionMm) {
    window.cancelAnimationFrame(visual.rafId);
    visual.rafId = 0;
    visual.extensionMm = extensionMm;
    renderScene();
  }

  /* ── График ─────────────────────────────────────────────────────────────── */

  function xScale(elongationMm) {
    return CHART.left + (elongationMm / CHART.xMax) * CHART.plotWidth;
  }

  function yScale(forceN) {
    return CHART.plotBottomY - (forceN / CHART.yMax) * CHART.plotHeight;
  }

  function buildChart() {
    var grid = [];
    var axes = [];
    var labels = [];

    for (var xv = 0; xv <= CHART.xMax; xv += 30) {
      var x = xScale(xv);
      grid.push(
        '<line class="chart-grid-line" x1="' + x.toFixed(2) + '" y1="' + CHART.top +
        '" x2="' + x.toFixed(2) + '" y2="' + CHART.plotBottomY + '"/>'
      );
      labels.push(
        '<text class="chart-tick-label" x="' + x.toFixed(2) + '" y="' + (CHART.plotBottomY + 20) +
        '" text-anchor="middle">' + xv + '</text>'
      );
    }

    for (var yv = 0; yv <= CHART.yMax; yv += 1) {
      var y = yScale(yv);
      grid.push(
        '<line class="chart-grid-line" x1="' + CHART.left + '" y1="' + y.toFixed(2) +
        '" x2="' + (CHART.left + CHART.plotWidth) + '" y2="' + y.toFixed(2) + '"/>'
      );
      labels.push(
        '<text class="chart-tick-label" x="' + (CHART.left - 10) + '" y="' + (y + 3.5).toFixed(2) +
        '" text-anchor="end">' + yv + '</text>'
      );
    }

    axes.push(
      '<line class="chart-axis" x1="' + CHART.left + '" y1="' + CHART.plotBottomY +
      '" x2="' + (CHART.left + CHART.plotWidth) + '" y2="' + CHART.plotBottomY + '"/>'
    );
    axes.push(
      '<line class="chart-axis" x1="' + CHART.left + '" y1="' + CHART.plotBottomY +
      '" x2="' + CHART.left + '" y2="' + CHART.top + '"/>'
    );

    labels.push(
      '<text class="chart-axis-title" x="' + (CHART.left + CHART.plotWidth / 2) +
      '" y="' + (CHART.height - 7) + '" text-anchor="middle">Удлинение Δl, мм</text>'
    );
    labels.push(
      '<text class="chart-axis-title" x="18" y="' + (CHART.top + CHART.plotHeight / 2) +
      '" text-anchor="middle" transform="rotate(-90 18 ' + (CHART.top + CHART.plotHeight / 2) +
      ')">Сила F, Н</text>'
    );

    el.chartGrid.innerHTML = grid.join('');
    el.chartAxes.innerHTML = axes.join('');
    el.chartLabels.innerHTML = labels.join('');
  }

  function renderChart() {
    var rows = sortedRows();
    var points = rows.map(function (row) {
      var x = xScale(row.elongationMm);
      var y = yScale(row.forceN);
      return '<g class="chart-point-group">' +
        '<title>Δl = ' + formatLength(row.elongationMm) + ', F = ' + formatForce(row.forceN) + '</title>' +
        '<circle class="chart-point-halo" cx="' + x.toFixed(2) + '" cy="' + y.toFixed(2) + '" r="10"/>' +
        '<circle class="chart-point" cx="' + x.toFixed(2) + '" cy="' + y.toFixed(2) + '" r="5.5"/>' +
        '</g>';
    });

    el.chartPoints.innerHTML = points.join('');

    var oldLabel = el.chartSvg.querySelector('#chartFitLabel');
    if (oldLabel) {
      oldLabel.remove();
    }

    var stiffness = state.resultShown ? Model.calculateStiffness(rows) : null;
    if (stiffness && rows.length >= 2) {
      var xAtTop = (CHART.yMax * 1000) / stiffness;
      var lineEndX;
      var lineEndY;

      if (xAtTop <= CHART.xMax) {
        lineEndX = xAtTop;
        lineEndY = CHART.yMax;
      } else {
        lineEndX = CHART.xMax;
        lineEndY = stiffness * CHART.xMax / 1000;
      }

      el.chartFit.setAttribute(
        'd',
        'M ' + xScale(0).toFixed(2) + ' ' + yScale(0).toFixed(2) +
        ' L ' + xScale(lineEndX).toFixed(2) + ' ' + yScale(lineEndY).toFixed(2)
      );

      var label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('id', 'chartFitLabel');
      label.setAttribute('class', 'chart-fit-label');
      label.setAttribute('x', CHART.left + 12);
      label.setAttribute('y', CHART.top + 18);
      label.textContent = 'k ≈ ' + formatStiffness(stiffness) + ' Н/м';
      el.chartSvg.appendChild(label);
    } else {
      el.chartFit.setAttribute('d', '');
    }

    if (rows.length === 0) {
      el.chartDesc.textContent = 'Оси графика: удлинение в миллиметрах и сила упругости в ньютонах. Точек пока нет.';
      el.chartHint.textContent = 'Запишите измерения — точки появятся на графике. После расчёта через начало координат пройдёт прямая.';
    } else if (!state.resultShown) {
      el.chartDesc.textContent = 'На графике ' + rows.length + ' ' +
        plural(rows.length, 'точка', 'точки', 'точек') + '.';
      el.chartHint.textContent = rows.length < 2
        ? 'Добавьте ещё одно измерение — и можно будет провести прямую.'
        : 'Нажмите «Рассчитать жёсткость»: прямая пройдёт через начало координат и точки графика.';
    } else {
      el.chartDesc.textContent = 'На графике ' + rows.length + ' ' +
        plural(rows.length, 'точка', 'точки', 'точек') +
        '. Через начало координат проведена прямая F = kΔl.';
      el.chartHint.textContent = 'Прямая проведена через начало координат. Её наклон равен жёсткости пружины.';
    }
  }

  /* ── Журнал, показания и результат ──────────────────────────────────────── */

  function renderJournal() {
    var rows = sortedRows();

    if (rows.length === 0) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="4">Пока пусто. Нагрузите пружину и нажмите «Записать измерение».</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (row, index) {
        var rowClass = state.flashRow === row.count ? ' class="is-new"' : '';
        return '<tr' + rowClass + '>' +
          '<td>' + (index + 1) + '</td>' +
          '<td>' + number(row.forceN, 2) + '</td>' +
          '<td>' + row.lengthMm + '</td>' +
          '<td>' + row.elongationMm + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из ' + Model.MAX_LOADS;
  }

  function setHint(node, text, tone) {
    node.textContent = text;
    node.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function renderControls(reading) {
    el.forceOut.textContent = formatForce(reading.forceN);
    el.lengthOut.textContent = formatLength(reading.lengthMm);
    el.stretchOut.textContent = formatLength(reading.elongationMm);

    el.loadWord.textContent = state.loads + ' ' +
      plural(state.loads, 'груз', 'груза', 'грузов');
    el.loadMass.textContent = reading.massG + ' г · ' + formatForce(reading.forceN);

    el.minusBtn.disabled = state.loads === 0;
    el.plusBtn.disabled = state.loads >= Model.MAX_LOADS;

    loadDiscs.forEach(function (disc, index) {
      disc.classList.toggle('is-on', index < state.loads);
    });

    springOptions.forEach(function (option) {
      option.setAttribute('aria-pressed', String(option.dataset.spring === state.springId));
    });

    var recorded = isCurrentLoadRecorded();
    el.recordBtn.disabled = !canRecordCurrent();

    if (state.loads === 0) {
      el.recordBtn.textContent = 'Записать измерение';
      setHint(el.recordHint, 'Добавьте груз, чтобы снять показание.', '');
    } else if (recorded) {
      el.recordBtn.textContent = 'Уже записано';
      setHint(el.recordHint, 'Для этой нагрузки измерение уже есть. Измените число грузов.', '');
    } else {
      el.recordBtn.textContent = 'Записать измерение';
      setHint(el.recordHint, 'Нажмите — измерение попадёт в журнал.', 'is-good');
    }

    if (state.resultShown) {
      el.analyzeBtn.disabled = true;
      el.analyzeBtn.textContent = 'Жёсткость рассчитана';
      setHint(el.analyzeHint, 'Результат обновляется при добавлении новых измерений.', 'is-good');
    } else if (canCalculate()) {
      el.analyzeBtn.disabled = false;
      el.analyzeBtn.textContent = 'Рассчитать жёсткость';
      setHint(el.analyzeHint, 'Нажмите, чтобы провести прямую и найти k.', 'is-good');
    } else {
      el.analyzeBtn.disabled = true;
      el.analyzeBtn.textContent = 'Рассчитать жёсткость';
      setHint(el.analyzeHint, 'Доступно после двух измерений.', '');
    }

    el.step4Num.classList.toggle('is-done', state.resultShown);
  }

  function renderResult() {
    var rows = sortedRows();
    var stiffness = state.resultShown ? Model.calculateStiffness(rows) : null;
    var filled = state.resultShown && stiffness !== null;

    el.resultPanel.classList.toggle('is-filled', filled);

    if (!filled) {
      el.resultValue.textContent = '—';
      el.resultUnit.hidden = true;

      if (rows.length === 0) {
        el.resultCaption.textContent = 'Запишите минимум два измерения и нажмите «Рассчитать жёсткость».';
      } else if (rows.length === 1) {
        el.resultCaption.textContent = 'Добавьте ещё одно измерение, чтобы рассчитать жёсткость.';
      } else {
        el.resultCaption.textContent = 'Нажмите «Рассчитать жёсткость», чтобы провести прямую через начало координат.';
      }

      el.conclusionText.textContent = 'Здесь появится вывод о связи силы упругости и удлинения пружины.';
      return;
    }

    el.resultValue.textContent = '≈ ' + formatStiffness(stiffness);
    el.resultUnit.hidden = false;
    el.resultCaption.textContent = 'Образец ' + state.springId + ' · ' + rows.length + ' ' +
      plural(rows.length, 'точка', 'точки', 'точек') + ' на графике.';
    el.conclusionText.textContent = 'С увеличением силы упругости удлинение растёт пропорционально — это согласуется с законом Гука F = kΔl. Для образца ' +
      state.springId + ' жёсткость k ≈ ' + formatStiffness(stiffness) + ' Н/м.';
  }

  /* ── Общее обновление ───────────────────────────────────────────────────── */

  function refresh(sceneMode) {
    var reading = currentReading();

    renderControls(reading);
    renderJournal();
    renderChart();
    renderResult();

    if (sceneMode === 'animate') {
      animateSceneTo(reading.elongationMm);
    } else if (sceneMode === 'instant') {
      setSceneInstant(reading.elongationMm);
    }
  }

  function announce(message) {
    window.clearTimeout(announceTimer);
    el.liveStatus.textContent = '';
    announceTimer = window.setTimeout(function () {
      el.liveStatus.textContent = message;
    }, 30);
  }

  /* ── Действия пользователя ──────────────────────────────────────────────── */

  function changeSpring(nextSpringId) {
    if (nextSpringId === state.springId) {
      return;
    }

    state.springId = nextSpringId;
    state.loads = 0;
    state.rows = [];
    state.resultShown = false;
    state.flashRow = null;

    refresh('instant');
    announce('Выбран образец ' + nextSpringId + '. Журнал измерений очищен.');
  }

  function changeLoads(nextLoads) {
    var clamped = Math.max(0, Math.min(Model.MAX_LOADS, nextLoads));
    if (clamped === state.loads) {
      return;
    }

    state.loads = clamped;
    refresh('animate');
    announce('Грузов: ' + state.loads + '.');
  }

  function recordMeasurement() {
    if (!canRecordCurrent()) {
      return;
    }

    var reading = currentReading();
    state.rows.push(reading);
    state.flashRow = reading.count;

    refresh('none');
    announce('Измерение записано: сила ' + formatForce(reading.forceN) +
      ', длина ' + formatLength(reading.lengthMm) +
      ', удлинение ' + formatLength(reading.elongationMm) + '.');

    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(function () {
      if (state.flashRow === reading.count) {
        state.flashRow = null;
        renderJournal();
      }
    }, 900);
  }

  function calculate() {
    if (state.resultShown || !canCalculate()) {
      return;
    }

    state.resultShown = true;
    refresh('none');

    var stiffness = Model.calculateStiffness(sortedRows());
    if (stiffness !== null) {
      announce('Жёсткость пружины примерно ' + formatStiffness(stiffness) + ' ньютонов на метр.');
    }
  }

  function resetExperiment() {
    window.clearTimeout(flashTimer);
    state.springId = 'A';
    state.loads = 0;
    state.rows = [];
    state.resultShown = false;
    state.flashRow = null;

    refresh('instant');
    announce('Опыт сброшен. Выбран образец A, грузов нет.');
  }

  function bindEvents() {
    springOptions.forEach(function (option) {
      option.addEventListener('click', function () {
        changeSpring(option.dataset.spring);
      });
    });

    el.plusBtn.addEventListener('click', function () {
      changeLoads(state.loads + 1);
    });

    el.minusBtn.addEventListener('click', function () {
      changeLoads(state.loads - 1);
    });

    el.recordBtn.addEventListener('click', recordMeasurement);
    el.analyzeBtn.addEventListener('click', calculate);
    el.resetBtn.addEventListener('click', resetExperiment);
  }

  /* ── Запуск ─────────────────────────────────────────────────────────────── */

  buildRulerTicks();
  buildChart();
  bindEvents();
  refresh('instant');
})();
