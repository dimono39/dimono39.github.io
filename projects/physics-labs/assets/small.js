(function () {
  'use strict';

  var Kit = window.LabKit;
  var X_START = 100;
  var PX_PER_MM = 2;
  var ROW_BASE_Y = 204;
  var RULER_MAX_MM = 200;

  var OBJECTS = {
    peas: { name: 'Горошины', diameterMm: 6.5, counts: [10, 20, 30], className: 'small-peas' },
    beads: { name: 'Бусины', diameterMm: 9, counts: [10, 15, 20], className: 'small-beads' },
    coins: { name: 'Монеты', diameterMm: 20, counts: [5, 10], className: 'small-coins' }
  };
  var ORDER = ['peas', 'beads', 'coins'];
  var TOTAL = ORDER.reduce(function (sum, id) { return sum + OBJECTS[id].counts.length; }, 0);

  var state = {
    objectId: 'peas',
    count: 10,
    rows: []
  };

  var el = {
    smallSvg: Kit.byId('smallSvg'),
    smallRulerTicks: Kit.byId('smallRulerTicks'),
    smallRow: Kit.byId('smallRow'),
    smallBracket: Kit.byId('smallBracket'),
    smallBracketLabel: Kit.byId('smallBracketLabel'),
    smallDesc: Kit.byId('smallDesc'),
    countOut: Kit.byId('countOut'),
    lengthOut: Kit.byId('lengthOut'),
    diameterOut: Kit.byId('diameterOut'),
    countChoices: Kit.byId('countChoices'),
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

  var objectButtons = Kit.all('.choice-btn[data-object]');

  function currentObject() {
    return OBJECTS[state.objectId];
  }

  function currentLengthMm() {
    return Math.round(state.count * currentObject().diameterMm);
  }

  function currentDiameterMm() {
    return currentLengthMm() / state.count;
  }

  function isCurrentRecorded() {
    return state.rows.some(function (row) {
      return row.objectId === state.objectId && row.count === state.count;
    });
  }

  function rowsForObject(objectId) {
    return state.rows.filter(function (row) {
      return row.objectId === objectId;
    });
  }

  function buildRuler() {
    var parts = [];
    for (var mm = 0; mm <= RULER_MAX_MM; mm += 10) {
      var x = X_START + mm * PX_PER_MM;
      var major = mm % 50 === 0;
      parts.push(
        '<line class="scale-tick' + (major ? ' major' : '') + '" x1="' + x.toFixed(1) +
        '" y1="' + ROW_BASE_Y + '" x2="' + x.toFixed(1) + '" y2="' + (major ? 222 : 214) + '"/>'
      );
      if (major) {
        parts.push(
          '<text class="row-ruler-label" x="' + x.toFixed(1) +
          '" y="238" text-anchor="middle">' + mm + '</text>'
        );
      }
    }
    parts.push('<text class="row-ruler-label" x="516" y="238">мм</text>');
    el.smallRulerTicks.innerHTML = parts.join('');
  }

  function renderRow() {
    var object = currentObject();
    var diameterPx = object.diameterMm * PX_PER_MM;
    var radiusPx = diameterPx / 2;
    var lengthMm = currentLengthMm();
    var endX = X_START + lengthMm * PX_PER_MM;
    var objects = [];
    var centerY = ROW_BASE_Y - radiusPx;

    for (var i = 0; i < state.count; i += 1) {
      var centerX = X_START + (i + 0.5) * diameterPx;
      objects.push(
        '<circle class="small-object ' + object.className + '" cx="' + centerX.toFixed(2) +
        '" cy="' + centerY.toFixed(2) + '" r="' + radiusPx.toFixed(2) + '"/>'
      );
      objects.push(
        '<circle class="small-object-shine" cx="' + (centerX - radiusPx * 0.28).toFixed(2) +
        '" cy="' + (centerY - radiusPx * 0.3).toFixed(2) + '" r="' +
        (radiusPx * 0.26).toFixed(2) + '"/>'
      );
    }

    el.smallRow.innerHTML = objects.join('');
    el.smallBracket.setAttribute(
      'd',
      'M ' + X_START + ' 154 L ' + X_START + ' 138 L ' + endX.toFixed(2) + ' 138 L ' +
      endX.toFixed(2) + ' 154'
    );
    el.smallBracketLabel.setAttribute('x', ((X_START + endX) / 2).toFixed(2));
    el.smallBracketLabel.setAttribute('y', '122');
    el.smallBracketLabel.textContent = 'L = ' + lengthMm + ' мм';
    el.smallDesc.textContent = 'В ряд уложено ' + state.count + ' одинаковых частиц. Длина ряда ' +
      lengthMm + ' миллиметров.';
  }

  function renderCountChoices() {
    var object = currentObject();
    el.countChoices.innerHTML = object.counts.map(function (count) {
      return '<button class="choice-btn" type="button" data-count="' + count +
        '" aria-pressed="' + String(count === state.count) + '">' + count + '</button>';
    }).join('');
  }

  function renderJournal() {
    var rows = state.rows.slice().sort(function (a, b) {
      var orderDiff = ORDER.indexOf(a.objectId) - ORDER.indexOf(b.objectId);
      return orderDiff !== 0 ? orderDiff : a.count - b.count;
    });

    if (!rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="4">Пока пусто. Запишите первое измерение.</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (row) {
        return '<tr>' +
          '<td>' + OBJECTS[row.objectId].name + '</td>' +
          '<td>' + row.count + '</td>' +
          '<td>' + row.lengthMm + '</td>' +
          '<td>' + Kit.fmt(row.diameterMm, 1) + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из ' + TOTAL;
  }

  function renderResult() {
    var rows = rowsForObject(state.objectId);

    if (!rows.length) {
      el.resultPanel.classList.remove('is-filled');
      el.resultValue.textContent = '—';
      el.resultUnit.hidden = true;
      el.resultCaption.textContent = 'Запишите хотя бы одно измерение для выбранного объекта.';
      el.conclusionText.textContent = 'Здесь появится вывод о размере выбранных частиц.';
      return;
    }

    var average = rows.reduce(function (sum, row) { return sum + row.diameterMm; }, 0) / rows.length;
    el.resultPanel.classList.add('is-filled');
    el.resultValue.textContent = Kit.fmt(average, 1);
    el.resultUnit.hidden = false;
    el.resultCaption.textContent = currentObject().name + ' · ' + rows.length + ' ' +
      Kit.plural(rows.length, 'измерение', 'измерения', 'измерений') + '.';
    el.conclusionText.textContent = 'Средний размер для объекта «' + currentObject().name + '» — ' +
      Kit.fmt(average, 1) + ' мм. Чем длиннее ряд, тем меньше сказывается округление длины.';
  }

  function render() {
    var object = currentObject();
    var lengthMm = currentLengthMm();
    var diameterMm = currentDiameterMm();
    var recorded = isCurrentRecorded();

    renderCountChoices();
    renderRow();
    renderJournal();
    renderResult();

    el.countOut.textContent = String(state.count);
    el.lengthOut.textContent = lengthMm + ' мм';
    el.diameterOut.textContent = Kit.fmt(diameterMm, 1) + ' мм';

    objectButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.object === state.objectId));
    });

    el.recordBtn.disabled = recorded;
    el.recordBtn.textContent = recorded ? 'Уже записано' : 'Записать измерение';
    el.recordHint.textContent = recorded
      ? 'Этот ряд уже в журнале. Выберите другое число частиц.'
      : 'Измерьте длину ряда и запишите результат.';
    el.recordHint.className = 'control-hint' + (recorded ? '' : ' is-good');
    el.step3Num.classList.toggle('is-done', recorded);
  }

  function selectObject(objectId) {
    if (objectId === state.objectId) {
      return;
    }
    state.objectId = objectId;
    state.count = OBJECTS[objectId].counts[0];
    render();
    Kit.announce('Выбран объект: ' + OBJECTS[objectId].name + '.');
  }

  function record() {
    if (isCurrentRecorded()) {
      return;
    }
    var lengthMm = currentLengthMm();
    state.rows.push({
      objectId: state.objectId,
      count: state.count,
      lengthMm: lengthMm,
      diameterMm: lengthMm / state.count
    });
    render();
    Kit.announce('Измерение записано: длина ' + lengthMm + ' миллиметров, размер частицы ' +
      Kit.fmt(lengthMm / state.count, 1) + ' миллиметра.');
  }

  function reset() {
    state.objectId = 'peas';
    state.count = 10;
    state.rows = [];
    render();
    Kit.announce('Опыт сброшен. Выбраны горошины.');
  }

  objectButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      selectObject(button.dataset.object);
    });
  });

  el.countChoices.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('[data-count]') : null;
    if (!button) {
      return;
    }
    state.count = Number(button.dataset.count);
    render();
  });

  el.recordBtn.addEventListener('click', record);
  el.resetBtn.addEventListener('click', reset);

  buildRuler();
  render();
})();
