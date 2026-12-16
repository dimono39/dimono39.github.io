(function () {
  'use strict';

  var Kit = window.LabKit;
  var app = document.getElementById('gradeApp');
  if (!app || !Kit) {
    return;
  }

  var grade = Number(app.dataset.grade);
  var data = window.GradeLabsData && window.GradeLabsData[grade];
  var menuEl = document.getElementById('gradeMenu');
  var viewEl = document.getElementById('gradeView');

  if (!data || !Array.isArray(data.labs) || !menuEl || !viewEl) {
    return;
  }

  var W = 900;
  var H = 520;
  var activeLab = null;
  var activeValues = {};
  var activeResult = null;
  var activeCanvas = null;
  var activeCtx = null;
  var palette = null;
  var rafId = 0;
  var animStart = 0;
  var animated = false;
  var journals = {};
  var activeJournal = [];

  function css(name) {
    var value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || '#888888';
  }

  function readPalette() {
    return {
      title: css('--title'),
      text: css('--text'),
      muted: css('--muted'),
      dim: css('--dim'),
      accent: css('--accent'),
      accent2: css('--accent-2'),
      border: css('--border'),
      borderStrong: css('--border-strong'),
      panel: css('--panel'),
      panel2: css('--panel-2'),
      panel3: css('--panel-3'),
      bg: css('--bg'),
      good: css('--good'),
      warn: css('--warn'),
      red: css('--red'),
      metal: css('--metal'),
      metalDark: css('--metal-dark'),
      metalLight: css('--metal-light'),
      wood: css('--wood'),
      woodDark: css('--wood-dark'),
      stone: css('--stone'),
      clay: css('--clay'),
      apple: css('--apple'),
      liquid: css('--liquid'),
      liquidTop: css('--liquid-top'),
      glass: css('--glass'),
      glassStroke: css('--glass-stroke'),
      pan: css('--pan'),
      panRim: css('--pan-rim'),
      shadow: css('--apparatus-shadow')
    };
  }

  function roundRect(ctx, x, y, w, h, r, fill, stroke, lw) {
    var radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw || 2;
      ctx.stroke();
    }
  }

  function line(ctx, x1, y1, x2, y2, color, width, dash) {
    ctx.save();
    ctx.beginPath();
    if (dash) {
      ctx.setLineDash(dash);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 2;
    ctx.lineCap = 'round';
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function arrow(ctx, x1, y1, x2, y2, color, width, head) {
    var angle = Math.atan2(y2 - y1, x2 - x1);
    var size = head || 12;
    line(ctx, x1, y1, x2, y2, color, width || 2);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - size * Math.cos(angle - Math.PI / 7), y2 - size * Math.sin(angle - Math.PI / 7));
    ctx.lineTo(x2 - size * Math.cos(angle + Math.PI / 7), y2 - size * Math.sin(angle + Math.PI / 7));
    ctx.closePath();
    ctx.fill();
  }

  function circle(ctx, cx, cy, r, fill, stroke, lw) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw || 2;
      ctx.stroke();
    }
  }

  function text(ctx, str, x, y, opts) {
    var options = opts || {};
    var family = options.mono
      ? 'ui-monospace, "Cascadia Mono", Consolas, monospace'
      : '"Segoe UI", system-ui, sans-serif';
    ctx.save();
    ctx.font = (options.weight || 500) + ' ' + (options.size || 20) + 'px ' + family;
    ctx.fillStyle = options.color || css('--text');
    ctx.textAlign = options.align || 'center';
    ctx.textBaseline = options.baseline || 'middle';
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  var tools = {
    roundRect: roundRect,
    line: line,
    arrow: arrow,
    circle: circle,
    text: text
  };

  function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, function (character) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character];
    });
  }

  function formatValue(control, value) {
    if (typeof value !== 'number') {
      return String(value);
    }
    return Kit.fmt(value, control.decimals === undefined ? 1 : control.decimals) +
      (control.unit ? ' ' + control.unit : '');
  }

  function getDefaults(lab) {
    var values = {};
    (lab.controls || []).forEach(function (control) {
      values[control.id] = control.type === 'choice' ? control.value : control.value;
    });
    return values;
  }

  function valuesEqual(a, b) {
    return String(a) === String(b);
  }

  function controlHtml(control, values) {
    var value = values[control.id];
    if (control.type === 'choice') {
      var buttons = control.options.map(function (option) {
        return '<button class="choice-btn" type="button" data-choice="' + control.id +
          '" data-value="' + String(option.value) + '" aria-pressed="' +
          String(valuesEqual(option.value, value)) + '">' + option.label + '</button>';
      }).join('');
      return '<div class="grade-control">' +
        '<div class="field-head"><span>' + control.label + '</span></div>' +
        '<div class="choice-row" role="group" aria-label="' + control.label + '">' + buttons + '</div>' +
        '</div>';
    }

    return '<div class="grade-control">' +
      '<div class="field-head"><span>' + control.label + '</span>' +
      '<span class="field-output" data-control-out="' + control.id + '">' +
      formatValue(control, value) + '</span></div>' +
      '<input class="range-input" type="range" data-range="' + control.id + '" min="' +
      control.min + '" max="' + control.max + '" step="' + control.step + '" value="' +
      value + '" aria-label="' + control.label + '">' +
      '</div>';
  }

  function readoutValue(readout, values, result) {
    try {
      return readout.get(values, result);
    } catch (error) {
      return '—';
    }
  }

  function renderMenu() {
    var activeId = activeLab ? activeLab.id : '';
    var sections = data.sections || [];
    var html = '<div class="panel-head">' +
      '<div><span class="panel-kicker">Программа</span>' +
      '<h2 class="panel-title">' + grade + ' класс</h2></div>' +
      '<span class="panel-meta">' + data.labs.length + ' работ</span>' +
      '</div><div class="grade-menu-body">';

    sections.forEach(function (section) {
      var labs = data.labs.filter(function (lab) { return lab.section === section; });
      if (!labs.length) {
        return;
      }
      html += '<div class="grade-menu-group"><div class="grade-menu-label">' + section + '</div>';
      labs.forEach(function (lab) {
        html += '<button type="button" class="grade-menu-item' +
          (lab.id === activeId ? ' is-active' : '') + '" data-open-lab="' + lab.id +
          '" aria-current="' + (lab.id === activeId ? 'true' : 'false') + '">' +
          '<span class="grade-menu-num">' + String(lab.number).padStart(2, '0') + '</span>' +
          '<span class="grade-menu-title">' + lab.title + '</span></button>';
      });
      html += '</div>';
    });

    html += '</div>';
    menuEl.className = 'panel grade-menu-panel';
    menuEl.innerHTML = html;
  }

  function formulaCard(formula) {
    return '<div class="formula-card">' +
      '<span class="formula-name">' + formula.name + '</span>' +
      '<div class="formula-expr">' + formula.expr + '</div>' +
      '<p class="formula-hint">' + formula.hint + '</p>' +
      '</div>';
  }

  function renderView() {
    var lab = activeLab;
    var formula = lab.resultFormula ||
      (lab.resultFormulaIndex !== undefined ? lab.formulas[lab.resultFormulaIndex] : lab.formulas[0]);
    var formulas = lab.formulas || [];
    var result = lab.result(activeValues);
    var readouts = (lab.readouts || []).map(function (readout, index) {
      return '<div class="readout' + (index === (lab.readouts.length - 1) ? ' is-accent' : '') + '">' +
        '<span>' + readout.label + '</span><b data-readout="' + index + '">' +
        readoutValue(readout, activeValues, result) + '</b></div>';
    }).join('');
    var controls = (lab.controls || []).map(function (control) {
      return controlHtml(control, activeValues);
    }).join('');
    var journalHeaders = (lab.controls || []).map(function (control) {
      return '<th>' + escapeHtml(control.label) + '</th>';
    }).join('');

    viewEl.innerHTML =
      '<div class="grade-lab-head">' +
        '<p class="eyebrow">' + grade + ' класс · работа №' + String(lab.number).padStart(2, '0') + '</p>' +
        '<h2 class="grade-lab-title">' + lab.title + '</h2>' +
        '<p class="grade-lab-goal"><b>Цель.</b> ' + lab.goal + '</p>' +
        '<p class="grade-lab-equipment"><b>Оборудование.</b> ' + lab.equipment + '</p>' +
      '</div>' +
      '<div class="formula-strip' + (formulas.length === 2 ? ' two' : '') + '">' +
        formulas.map(formulaCard).join('') +
      '</div>' +
      '<div class="lab-layout">' +
        '<div class="panel scene-panel">' +
          '<div class="panel-head">' +
            '<div><span class="panel-kicker">Установка</span><h3 class="panel-title">' +
            (lab.stageTitle || 'Интерактивная модель') + '</h3></div>' +
            '<span class="panel-meta">' + (lab.stageMeta || 'опыт') + '</span>' +
          '</div>' +
          '<div class="scene-wrap grade-scene">' +
            '<canvas class="grade-canvas" id="gradeCanvas" width="' + W + '" height="' + H +
            '" role="img" aria-label="' + (lab.stageAlt || lab.title) + '"></canvas>' +
          '</div>' +
          '<div class="scene-readouts" aria-label="Текущие показания">' + readouts + '</div>' +
          '<p class="stage-caption">' + (lab.caption || '') + '</p>' +
        '</div>' +
        '<aside class="panel control-panel grade-control-panel">' +
          '<div class="panel-head">' +
            '<div><span class="panel-kicker">Управление</span><h3 class="panel-title">Параметры опыта</h3></div>' +
            '<span class="panel-meta">' + (lab.controlMeta || 'меняйте параметры') + '</span>' +
          '</div>' +
          '<div class="control-steps"><section class="control-step"><div class="grade-controls">' +
            controls +
            '</div>' + (lab.controlsHint ? '<p class="control-hint">' + lab.controlsHint + '</p>' : '') +
          '</section></div>' +
          '<div class="control-footer">' +
            '<button class="reset-btn" type="button" data-reset-lab><span aria-hidden="true">↺</span> Сбросить параметры</button>' +
            '<p class="equipment">' + grade + ' класс · интерактивная модель</p>' +
          '</div>' +
        '</aside>' +
      '</div>' +
      '<section class="panel grade-journal" aria-label="Журнал измерений">' +
        '<div class="panel-head">' +
          '<div><span class="panel-kicker">Протокол</span><h3 class="panel-title">Журнал измерений</h3></div>' +
          '<div class="grade-journal-actions">' +
            '<button class="grade-journal-btn" type="button" data-record>' +
              '<span aria-hidden="true">＋</span> Записать измерение</button>' +
            '<button class="grade-journal-clear" type="button" data-clear-journal>Очистить</button>' +
          '</div>' +
        '</div>' +
        '<div class="grade-journal-scroll">' +
          '<table class="grade-journal-table">' +
            '<thead><tr><th>№</th>' + journalHeaders + '<th>Результат</th></tr></thead>' +
            '<tbody data-journal-body></tbody>' +
          '</table>' +
          '<p class="grade-journal-empty" data-journal-empty>' +
            'Пока нет записей. Настройте параметры и нажмите «Записать измерение» — условия и результат появятся здесь.</p>' +
        '</div>' +
      '</section>' +
      '<section class="panel result-panel is-filled">' +
        '<div class="result-main">' +
          '<p class="eyebrow">' + (lab.resultTitle || 'Результат') + '</p>' +
          '<div class="result-number' + (result.word ? ' is-word' : '') + '">' +
            '<span data-result-value>' + result.value + '</span>' +
            '<span class="result-unit" data-result-unit' + (result.unit ? '' : ' hidden') + '>' +
            (result.unit || '') + '</span>' +
          '</div>' +
          '<p class="result-caption" data-result-caption>' + (result.caption || '') + '</p>' +
        '</div>' +
        '<div class="result-formula-block">' +
          '<span class="result-label">Формула</span>' +
          '<div class="result-formula">' + formula.expr + '</div>' +
          '<p class="result-formula-note">' + formula.hint + '</p>' +
        '</div>' +
        '<div class="result-conclusion">' +
          '<span class="result-label">Вывод</span>' +
          '<p data-conclusion>' + (result.conclusion || '') + '</p>' +
        '</div>' +
      '</section>';
  }

  function updateResultDom(result) {
    var valueEl = viewEl.querySelector('[data-result-value]');
    var unitEl = viewEl.querySelector('[data-result-unit]');
    var captionEl = viewEl.querySelector('[data-result-caption]');
    var conclusionEl = viewEl.querySelector('[data-conclusion]');
    var numberEl = viewEl.querySelector('.result-number');
    if (!valueEl) {
      return;
    }
    valueEl.textContent = result.value;
    if (result.unit) {
      unitEl.textContent = result.unit;
      unitEl.hidden = false;
    } else {
      unitEl.hidden = true;
    }
    numberEl.classList.toggle('is-word', Boolean(result.word));
    captionEl.textContent = result.caption || '';
    conclusionEl.textContent = result.conclusion || '';
  }

  function updateReadoutDom() {
    activeLab.readouts.forEach(function (readout, index) {
      var node = viewEl.querySelector('[data-readout="' + index + '"]');
      if (node) {
        node.textContent = readoutValue(readout, activeValues, activeResult);
      }
    });
  }

  function renderJournal() {
    if (!activeLab) {
      return;
    }
    var body = viewEl.querySelector('[data-journal-body]');
    var empty = viewEl.querySelector('[data-journal-empty]');
    var clear = viewEl.querySelector('[data-clear-journal]');
    if (!body) {
      return;
    }

    body.innerHTML = activeJournal.map(function (row) {
      return '<tr><td>' + row.number + '</td>' +
        row.values.map(function (value) { return '<td>' + escapeHtml(value) + '</td>'; }).join('') +
        '<td>' + escapeHtml(row.result) + '</td></tr>';
    }).join('');

    if (empty) {
      empty.hidden = activeJournal.length > 0;
    }
    if (clear) {
      clear.disabled = activeJournal.length === 0;
    }
  }

  function journalValue(control, value) {
    if (control.type === 'choice') {
      var option = control.options.find(function (item) {
        return String(item.value) === String(value);
      });
      return option ? option.label : String(value);
    }
    return formatValue(control, value);
  }

  function recordMeasurement() {
    if (!activeLab || !activeJournal) {
      return;
    }
    activeResult = activeLab.result(activeValues);
    activeJournal.push({
      number: activeJournal.length + 1,
      values: activeLab.controls.map(function (control) {
        return journalValue(control, activeValues[control.id]);
      }),
      result: activeResult.value + (activeResult.unit ? ' ' + activeResult.unit : '')
    });
    renderJournal();
  }

  function clearJournal() {
    if (!activeJournal) {
      return;
    }
    activeJournal.length = 0;
    renderJournal();
  }

  function drawCanvas(time) {
    if (!activeCtx || !activeLab) {
      return;
    }
    activeCtx.clearRect(0, 0, W, H);
    activeCtx.save();
    activeLab.draw(activeCtx, W, H, activeValues, activeResult, palette, time || 0, tools);
    activeCtx.restore();
  }

  function updateFromControls() {
    activeResult = activeLab.result(activeValues);
    updateReadoutDom();
    updateResultDom(activeResult);
    if (!animated) {
      drawCanvas(0);
    }
  }

  function cancelAnimation() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function startAnimation() {
    cancelAnimation();
    animated = Boolean(activeLab.animate) && !Kit.reducedMotion;
    if (!animated) {
      drawCanvas(0);
      return;
    }

    animStart = performance.now();
    function frame(now) {
      drawCanvas((now - animStart) / 1000);
      rafId = requestAnimationFrame(frame);
    }
    rafId = requestAnimationFrame(frame);
  }

  function setupView() {
    activeCanvas = document.getElementById('gradeCanvas');
    if (!activeCanvas) {
      return;
    }
    var pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    activeCanvas.width = Math.round(W * pixelRatio);
    activeCanvas.height = Math.round(H * pixelRatio);
    activeCtx = activeCanvas.getContext('2d');
    activeCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  function centerActiveMenu() {
    if (!window.matchMedia || !window.matchMedia('(max-width: 980px)').matches) {
      return;
    }
    var body = menuEl.querySelector('.grade-menu-body');
    var active = menuEl.querySelector('.grade-menu-item.is-active');
    if (!body || !active) {
      return;
    }
    var bodyRect = body.getBoundingClientRect();
    var activeRect = active.getBoundingClientRect();
    if (activeRect.left < bodyRect.left || activeRect.right > bodyRect.right) {
      body.scrollLeft += activeRect.left - bodyRect.left - 16;
    }
  }

  function showLab(labId, updateHash) {
    var lab = data.labs.find(function (item) { return item.id === labId; });
    if (!lab) {
      lab = data.labs[0];
    }

    cancelAnimation();
    activeLab = lab;
    if (!journals[lab.id]) {
      journals[lab.id] = [];
    }
    activeJournal = journals[lab.id];
    activeValues = getDefaults(lab);
    activeResult = lab.result(activeValues);
    palette = readPalette();

    renderView();
    setupView();
    renderMenu();
    renderJournal();
    requestAnimationFrame(centerActiveMenu);
    startAnimation();

    if (updateHash) {
      try {
        history.replaceState(null, '', '#' + lab.id);
      } catch (error) {
        window.location.hash = lab.id;
      }
    }

    document.title = lab.title + ' — физика ' + grade + ' класс | dimono39';
  }

  function handleControlChange(controlId, rawValue) {
    var control = activeLab.controls.find(function (item) { return item.id === controlId; });
    if (!control) {
      return;
    }

    var value = rawValue;
    if (control.type === 'choice') {
      var option = control.options.find(function (item) {
        return String(item.value) === String(rawValue);
      });
      if (!option) {
        return;
      }
      value = option.value;
      var buttons = viewEl.querySelectorAll('[data-choice="' + controlId + '"]');
      Array.prototype.forEach.call(buttons, function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.value === String(rawValue)));
      });
    } else {
      value = Number(rawValue);
      var output = viewEl.querySelector('[data-control-out="' + controlId + '"]');
      if (output) {
        output.textContent = formatValue(control, value);
      }
    }

    activeValues[controlId] = value;
    updateFromControls();
  }

  menuEl.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('[data-open-lab]') : null;
    if (button) {
      showLab(button.dataset.openLab, true);
    }
  });

  viewEl.addEventListener('input', function (event) {
    if (event.target && event.target.dataset && event.target.dataset.range) {
      handleControlChange(event.target.dataset.range, event.target.value);
    }
  });

  viewEl.addEventListener('click', function (event) {
    var choice = event.target.closest ? event.target.closest('[data-choice]') : null;
    if (choice) {
      handleControlChange(choice.dataset.choice, choice.dataset.value);
      return;
    }

    var reset = event.target.closest ? event.target.closest('[data-reset-lab]') : null;
    if (reset) {
      activeValues = getDefaults(activeLab);
      activeResult = activeLab.result(activeValues);
      cancelAnimation();
      renderView();
      setupView();
      renderJournal();
      startAnimation();
      return;
    }

    var record = event.target.closest ? event.target.closest('[data-record]') : null;
    if (record) {
      recordMeasurement();
      return;
    }

    var clear = event.target.closest ? event.target.closest('[data-clear-journal]') : null;
    if (clear) {
      clearJournal();
    }
  });

  window.addEventListener('hashchange', function () {
    var id = window.location.hash.slice(1);
    if (id && activeLab && id !== activeLab.id) {
      showLab(id, false);
    }
  });

  window.addEventListener('physics-theme-change', function () {
    palette = readPalette();
    if (!animated) {
      drawCanvas(0);
    }
  });

  if (window.MutationObserver) {
    new MutationObserver(function () {
      palette = readPalette();
      if (!animated) {
        drawCanvas(0);
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  menuEl.innerHTML = '';
  viewEl.innerHTML = '';

  var initialId = window.location.hash.slice(1) || data.labs[0].id;
  showLab(initialId, false);
})();
