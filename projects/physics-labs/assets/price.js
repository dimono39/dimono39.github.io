(function () {
  'use strict';

  var Kit = window.LabKit;
  var X1 = 92;
  var X2 = 508;

  var DEVICES = {
    ruler: {
      name: 'Линейка', unit: 'см', start: 0, end: 1, divisions: 10,
      intervalText: '1 см', priceNumber: '0,1', priceUnit: 'см', priceText: '0,1 см = 1 мм'
    },
    thermometer: {
      name: 'Термометр', unit: '°C', start: 0, end: 10, divisions: 10,
      intervalText: '10 °C', priceNumber: '1', priceUnit: '°C', priceText: '1 °C'
    },
    beaker: {
      name: 'Мензурка', unit: 'мл', start: 0, end: 20, divisions: 4,
      intervalText: '20 мл', priceNumber: '5', priceUnit: 'мл', priceText: '5 мл'
    },
    dynamometer: {
      name: 'Динамометр', unit: 'Н', start: 0, end: 1, divisions: 5,
      intervalText: '1 Н', priceNumber: '0,2', priceUnit: 'Н', priceText: '0,2 Н'
    }
  };
  var ORDER = ['ruler', 'thermometer', 'beaker', 'dynamometer'];

  var state = {
    device: 'ruler',
    divisions: 1,
    solved: {},
    wrong: false
  };

  var el = {
    scaleSvg: Kit.byId('scaleSvg'),
    scaleBaseline: Kit.byId('scaleBaseline'),
    scaleTicks: Kit.byId('scaleTicks'),
    scaleStart: Kit.byId('scaleStart'),
    scaleEnd: Kit.byId('scaleEnd'),
    scaleBracket: Kit.byId('scaleBracket'),
    scaleBracketLabel: Kit.byId('scaleBracketLabel'),
    scaleDesc: Kit.byId('scaleDesc'),
    marksOut: Kit.byId('marksOut'),
    intervalOut: Kit.byId('intervalOut'),
    priceOut: Kit.byId('priceOut'),
    divisionsOut: Kit.byId('divisionsOut'),
    minusBtn: Kit.byId('minusBtn'),
    plusBtn: Kit.byId('plusBtn'),
    checkBtn: Kit.byId('checkBtn'),
    checkHint: Kit.byId('checkHint'),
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

  var deviceButtons = Kit.all('.choice-btn[data-device]');

  function currentDevice() {
    return DEVICES[state.device];
  }

  function isSolved(deviceId) {
    return Boolean(state.solved[deviceId]);
  }

  function scaleEdgeLabel(device, value) {
    return value + ' ' + device.unit;
  }

  function setHint(text, tone) {
    el.checkHint.textContent = text;
    el.checkHint.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function renderScale(device, solved) {
    var ticks = [];
    var tickStep = (X2 - X1) / device.divisions;
    var i;
    var x;
    var major;

    for (i = 0; i <= device.divisions; i += 1) {
      x = X1 + tickStep * i;
      major = i === 0 || i === device.divisions;
      ticks.push(
        '<line class="scale-tick' + (major ? ' major' : '') + '" x1="' + x.toFixed(2) +
        '" y1="174" x2="' + x.toFixed(2) + '" y2="' + (major ? 204 : 191) + '"/>'
      );
    }

    el.scaleTicks.innerHTML = ticks.join('');
    el.scaleBaseline.setAttribute('x1', X1);
    el.scaleBaseline.setAttribute('x2', X2);
    el.scaleStart.textContent = scaleEdgeLabel(device, device.start);
    el.scaleEnd.textContent = scaleEdgeLabel(device, device.end);
    el.scaleBracket.setAttribute(
      'd',
      'M ' + X1 + ' 146 L ' + X1 + ' 124 L ' + X2 + ' 124 L ' + X2 + ' 146'
    );
    el.scaleBracketLabel.textContent = solved ? 'n = ' + device.divisions : 'n = ?';
    el.scaleSvg.classList.toggle('is-solved', solved);
    el.scaleDesc.textContent = 'Шкала прибора «' + device.name + '». Подписанные штрихи: ' +
      scaleEdgeLabel(device, device.start) + ' и ' + scaleEdgeLabel(device, device.end) + '.';
  }

  function renderJournal() {
    var rows = ORDER.filter(isSolved);

    if (!rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="4">Пока пусто. Определите цену деления хотя бы одного прибора.</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (id) {
        var device = DEVICES[id];
        return '<tr>' +
          '<td>' + device.name + '</td>' +
          '<td>' + device.start + '–' + device.end + ' ' + device.unit + '</td>' +
          '<td>' + device.divisions + '</td>' +
          '<td>' + device.priceText + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из ' + ORDER.length;
  }

  function renderResult(device, solved) {
    el.resultPanel.classList.toggle('is-filled', solved);

    if (!solved) {
      el.resultValue.textContent = '—';
      el.resultUnit.hidden = true;
      el.resultCaption.textContent = 'Выберите прибор, посчитайте деления и нажмите «Проверить».';
      el.conclusionText.textContent = 'Здесь появится вывод о цене деления выбранного прибора.';
      return;
    }

    el.resultValue.textContent = device.priceNumber;
    el.resultUnit.textContent = device.priceUnit;
    el.resultUnit.hidden = false;
    el.resultCaption.textContent = device.name + ' · между ' + device.start + ' и ' + device.end + ' ' +
      device.unit + ' — ' + device.divisions + ' ' +
      Kit.plural(device.divisions, 'деление', 'деления', 'делений') + '.';
    el.conclusionText.textContent = 'Цена деления прибора «' + device.name + '» — ' +
      device.priceText + '. Чем меньше цена деления, тем точнее измерение.';
  }

  function render() {
    var device = currentDevice();
    var solved = isSolved(state.device);
    var shownDivisions = solved ? device.divisions : state.divisions;

    renderScale(device, solved);
    renderJournal();
    renderResult(device, solved);

    el.marksOut.textContent = device.start + ' ' + device.unit + ' — ' +
      device.end + ' ' + device.unit;
    el.intervalOut.textContent = device.intervalText;
    el.priceOut.textContent = solved ? device.priceText : '—';
    el.divisionsOut.textContent = shownDivisions + ' ' +
      Kit.plural(shownDivisions, 'деление', 'деления', 'делений');

    el.minusBtn.disabled = solved || shownDivisions <= 1;
    el.plusBtn.disabled = solved || shownDivisions >= 20;
    el.checkBtn.disabled = solved;
    el.checkBtn.textContent = solved ? 'Уже в журнале' : 'Проверить';
    el.step3Num.classList.toggle('is-done', solved);

    deviceButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.device === state.device));
    });

    if (solved) {
      setHint('Верно! Ответ записан в журнал. Выберите другой прибор.', 'is-good');
    } else if (state.wrong) {
      setHint('Пока неверно. Пересчитайте промежутки между штрихами.', 'is-warn');
    } else {
      setHint('Посчитайте промежутки и нажмите «Проверить».', '');
    }
  }

  function selectDevice(deviceId) {
    if (deviceId === state.device) {
      return;
    }
    state.device = deviceId;
    state.divisions = 1;
    state.wrong = false;
    render();
    Kit.announce('Выбран прибор: ' + DEVICES[deviceId].name + '.');
  }

  function changeAnswer(delta) {
    if (isSolved(state.device)) {
      return;
    }
    state.divisions = Kit.clamp(state.divisions + delta, 1, 20);
    state.wrong = false;
    render();
  }

  function checkAnswer() {
    var device = currentDevice();
    if (isSolved(state.device)) {
      return;
    }

    if (state.divisions === device.divisions) {
      state.solved[state.device] = true;
      state.wrong = false;
      render();
      Kit.announce('Верно. Цена деления прибора «' + device.name + '» — ' + device.priceText + '.');
    } else {
      state.wrong = true;
      render();
      Kit.announce('Пока неверно. Пересчитайте деления между подписанными штрихами.');
    }
  }

  function reset() {
    state.device = 'ruler';
    state.divisions = 1;
    state.solved = {};
    state.wrong = false;
    render();
    Kit.announce('Опыт сброшен. Выбрана линейка.');
  }

  deviceButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      selectDevice(button.dataset.device);
    });
  });

  el.minusBtn.addEventListener('click', function () { changeAnswer(-1); });
  el.plusBtn.addEventListener('click', function () { changeAnswer(1); });
  el.checkBtn.addEventListener('click', checkAnswer);
  el.resetBtn.addEventListener('click', reset);

  render();
})();
