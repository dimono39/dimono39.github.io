(function () {
  'use strict';

  var Kit = window.LabKit;
  var PIVOT_X = 300;
  var PIVOT_Y = 150;
  var BEAM_HALF = 190;

  var OBJECTS = {
    stone: { name: 'Камень', massG: 73, kind: 'stone' },
    clay: { name: 'Пластилин', massG: 116, kind: 'clay' },
    apple: { name: 'Яблоко', massG: 153, kind: 'apple' }
  };
  var ORDER = ['stone', 'clay', 'apple'];
  var WEIGHTS = [100, 50, 20, 10, 5, 2, 1];

  var state = {
    objectId: 'stone',
    selections: { stone: [], clay: [], apple: [] },
    recorded: {}
  };

  var visual = {
    angle: 0,
    tween: null
  };

  var el = {
    massSvg: Kit.byId('massSvg'),
    beamGroup: Kit.byId('beamGroup'),
    leftPan: Kit.byId('leftPan'),
    rightPan: Kit.byId('rightPan'),
    massDesc: Kit.byId('massDesc'),
    objectOut: Kit.byId('objectOut'),
    weightsOut: Kit.byId('weightsOut'),
    balanceOut: Kit.byId('balanceOut'),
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
  var weightButtons = Kit.all('.choice-btn[data-weight]');

  function currentObject() {
    return OBJECTS[state.objectId];
  }

  function currentSelection() {
    return state.selections[state.objectId];
  }

  function sumWeights(weights) {
    return weights.reduce(function (sum, value) { return sum + value; }, 0);
  }

  function isCurrentRecorded() {
    return Boolean(state.recorded[state.objectId]);
  }

  function isCurrentBalanced() {
    return sumWeights(currentSelection()) === currentObject().massG;
  }

  function sortedWeights(weights) {
    return weights.slice().sort(function (a, b) { return b - a; });
  }

  function objectMarkup(kind) {
    if (kind === 'stone') {
      return '<path class="balance-object-stone" d="M -28 93 L -23 75 L -7 67 L 15 71 L 28 85 L 24 93 Z"/>';
    }
    if (kind === 'clay') {
      return '<rect class="balance-object-clay" x="-27" y="74" width="54" height="19" rx="9"/>';
    }
    return '<path class="balance-stem" d="M 0 57 Q 3 49 8 45"/>' +
      '<circle class="balance-object-apple" cx="0" cy="76" r="20"/>';
  }

  function weightsMarkup(weights) {
    var sorted = sortedWeights(weights);
    var parts = [];
    for (var i = 0; i < sorted.length; i += 1) {
      var column = i % 2;
      var row = Math.floor(i / 2);
      var x = -35 + column * 36;
      var y = 92 - row * 16 - 13;
      parts.push(
        '<rect class="balance-weight" x="' + x + '" y="' + y + '" width="32" height="13" rx="4"/>'
      );
      parts.push(
        '<text class="balance-weight-label" x="' + (x + 16) + '" y="' + (y + 10) +
        '" text-anchor="middle">' + sorted[i] + '</text>'
      );
    }
    return parts.join('');
  }

  function panOpen() {
    return '<line class="balance-string" x1="0" y1="0" x2="0" y2="96"/>' +
      '<path class="balance-dish" d="M -58 96 Q -36 124 0 124 Q 36 124 58 96 Z"/>';
  }

  function panClose(label) {
    return '<ellipse class="balance-rim" cx="0" cy="96" rx="58" ry="8"/>' +
      '<text class="balance-pan-label" x="0" y="143">' + label + '</text>';
  }

  function renderPans() {
    var object = currentObject();
    el.leftPan.innerHTML = panOpen() + objectMarkup(object.kind) + panClose('тело');
    el.rightPan.innerHTML = panOpen() + weightsMarkup(currentSelection()) + panClose('гири');
  }

  function targetAngle() {
    var diff = sumWeights(currentSelection()) - currentObject().massG;
    return Kit.clamp(diff * 0.9, -12, 12);
  }

  function renderBeam(angle) {
    var radians = angle * Math.PI / 180;
    var dx = BEAM_HALF * Math.cos(radians);
    var dy = BEAM_HALF * Math.sin(radians);

    el.beamGroup.setAttribute(
      'transform',
      'rotate(' + angle.toFixed(2) + ' ' + PIVOT_X + ' ' + PIVOT_Y + ')'
    );
    el.leftPan.setAttribute(
      'transform',
      'translate(' + (PIVOT_X - dx).toFixed(2) + ' ' + (PIVOT_Y - dy).toFixed(2) + ')'
    );
    el.rightPan.setAttribute(
      'transform',
      'translate(' + (PIVOT_X + dx).toFixed(2) + ' ' + (PIVOT_Y + dy).toFixed(2) + ')'
    );
  }

  function moveAngle(target, animate) {
    if (visual.tween) {
      visual.tween.cancel();
      visual.tween = null;
    }

    if (!animate) {
      visual.angle = target;
      renderBeam(target);
      return;
    }

    visual.tween = Kit.tween({
      from: visual.angle,
      to: target,
      duration: 420,
      onUpdate: function (angle) {
        visual.angle = angle;
        renderBeam(angle);
      }
    });
  }

  function setHint(text, tone) {
    el.recordHint.textContent = text;
    el.recordHint.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function renderJournal() {
    var rows = ORDER.filter(function (id) { return Boolean(state.recorded[id]); });

    if (!rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="3">Пока пусто. Уравновесьте весы и запишите первое измерение.</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (id) {
        var record = state.recorded[id];
        return '<tr>' +
          '<td>' + OBJECTS[id].name + '</td>' +
          '<td>' + sortedWeights(record.weights).join(' + ') + ' г</td>' +
          '<td>' + record.massG + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из ' + ORDER.length;
  }

  function renderResult() {
    var object = currentObject();
    var recorded = state.recorded[state.objectId];
    var balanced = isCurrentBalanced();
    var mass = recorded ? recorded.massG : (balanced ? sumWeights(currentSelection()) : null);
    var filled = mass !== null;

    el.resultPanel.classList.toggle('is-filled', filled);

    if (!filled) {
      el.resultValue.textContent = '—';
      el.resultUnit.hidden = true;
      el.resultCaption.textContent = 'Уравновесьте чаши, подбирая гири.';
      el.conclusionText.textContent = 'Здесь появится вывод о массе выбранного тела.';
      return;
    }

    el.resultValue.textContent = String(mass);
    el.resultUnit.hidden = false;
    el.resultCaption.textContent = recorded
      ? object.name + ' · гири ' + sortedWeights(recorded.weights).join(' + ') + ' г.'
      : 'Равновесие достигнуто. Нажмите «Записать измерение».';
    el.conclusionText.textContent = recorded
      ? 'Масса тела — ' + mass + ' г. При равновесии сумма масс гирь равна массе тела.'
      : 'Чаши уравновешены: масса гирь равна массе тела. Запишите результат в журнал.';
  }

  function render(animateAngle) {
    var object = currentObject();
    var selection = currentSelection();
    var total = sumWeights(selection);
    var recorded = isCurrentRecorded();
    var balanced = total === object.massG;
    var overweight = total > object.massG;

    renderPans();
    renderJournal();
    renderResult();

    objectButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.object === state.objectId));
    });

    weightButtons.forEach(function (button) {
      var weight = Number(button.dataset.weight);
      button.setAttribute('aria-pressed', String(selection.indexOf(weight) !== -1));
      button.disabled = recorded;
    });

    el.objectOut.textContent = object.name;
    el.weightsOut.textContent = total + ' г';
    el.massSvg.classList.toggle('is-balanced', balanced);
    el.massDesc.textContent = 'На левой чаше — ' + object.name + '. На правой чаше гири общей массой ' +
      total + ' граммов.';

    var stateNode = el.balanceOut.parentElement;
    stateNode.classList.toggle('is-accent', balanced);
    stateNode.classList.toggle('is-warn', overweight);

    if (recorded) {
      el.balanceOut.textContent = 'равновесие';
      setHint('Масса записана. Выберите другое тело.', 'is-good');
    } else if (balanced) {
      el.balanceOut.textContent = 'равновесие';
      setHint('Равновесие достигнуто! Запишите результат.', 'is-good');
    } else if (overweight) {
      el.balanceOut.textContent = 'перевес гирь';
      setHint('Перевес: уберите часть гирь.', 'is-warn');
    } else if (total > 0) {
      el.balanceOut.textContent = 'не хватает';
      setHint('Не хватает: добавьте гири.', '');
    } else {
      el.balanceOut.textContent = 'не хватает';
      setHint('Подберите гири, пока чаши не уравновесятся.', '');
    }

    el.recordBtn.disabled = !balanced || recorded;
    el.recordBtn.textContent = recorded ? 'Уже в журнале' : 'Записать измерение';
    el.step3Num.classList.toggle('is-done', recorded);

    moveAngle(targetAngle(), animateAngle);
  }

  function selectObject(objectId) {
    if (objectId === state.objectId) {
      return;
    }
    state.objectId = objectId;
    render(true);
    Kit.announce('Выбрано тело: ' + OBJECTS[objectId].name + '.');
  }

  function toggleWeight(weight) {
    if (isCurrentRecorded()) {
      return;
    }
    var selection = currentSelection();
    var index = selection.indexOf(weight);
    if (index === -1) {
      selection.push(weight);
    } else {
      selection.splice(index, 1);
    }
    render(true);
    Kit.announce('Гири на чаше: ' + sumWeights(selection) + ' граммов.');
  }

  function record() {
    if (!isCurrentBalanced() || isCurrentRecorded()) {
      return;
    }
    state.recorded[state.objectId] = {
      weights: currentSelection().slice(),
      massG: currentObject().massG
    };
    render(false);
    Kit.announce('Масса записана: ' + currentObject().massG + ' граммов.');
  }

  function reset() {
    state.objectId = 'stone';
    state.selections = { stone: [], clay: [], apple: [] };
    state.recorded = {};
    visual.angle = targetAngleValue();
    render(false);
    Kit.announce('Опыт сброшен. Выбрано тело «Камень».');
  }

  function targetAngleValue() {
    return Kit.clamp((0 - OBJECTS.stone.massG) * 0.9, -12, 12);
  }

  objectButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      selectObject(button.dataset.object);
    });
  });

  weightButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      toggleWeight(Number(button.dataset.weight));
    });
  });

  el.recordBtn.addEventListener('click', record);
  el.resetBtn.addEventListener('click', reset);

  visual.angle = targetAngleValue();
  render(false);
})();
