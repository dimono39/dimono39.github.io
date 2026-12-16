(function () {
  'use strict';

  var Kit = window.LabKit;
  var INITIAL_ML = 200;
  var WATER_BOTTOM_Y = 338;
  var WATER_RECT_BOTTOM = 346;
  var ML_TO_PX = 0.48;
  var START_Y = 130;
  var END_Y = 270;

  var BODIES = {
    stone: {
      name: 'Камень',
      volumeMl: 80,
      markup: '<path class="volume-object-stone" d="M -40 16 L -34 -18 L -12 -34 L 16 -30 L 38 -8 L 36 18 L -10 24 Z"/>'
    },
    cylinder: {
      name: 'Цилиндр',
      volumeMl: 120,
      markup: '<rect class="volume-object-cylinder" x="-28" y="-44" width="56" height="88" rx="7"/>' +
        '<rect class="volume-object-cylinder-shine" x="-19" y="-37" width="8" height="70" rx="4"/>'
    },
    key: {
      name: 'Ключ',
      volumeMl: 50,
      markup: '<circle class="volume-object-key" cx="-22" cy="0" r="16"/>' +
        '<path class="volume-object-key" d="M -6 0 L 40 0 M 24 0 L 24 12 M 34 0 L 34 10"/>'
    }
  };
  var ORDER = ['stone', 'cylinder', 'key'];

  var state = {
    bodyId: 'stone',
    submerged: false,
    recorded: {}
  };

  var visual = {
    progress: 0,
    tween: null
  };

  var el = {
    volumeSvg: Kit.byId('volumeSvg'),
    volumeString: Kit.byId('volumeString'),
    volumeObject: Kit.byId('volumeObject'),
    volumeWater: Kit.byId('volumeWater'),
    volumeSurface: Kit.byId('volumeSurface'),
    volumeTicks: Kit.byId('volumeTicks'),
    volumeDesc: Kit.byId('volumeDesc'),
    startVolumeOut: Kit.byId('startVolumeOut'),
    currentVolumeOut: Kit.byId('currentVolumeOut'),
    bodyVolumeOut: Kit.byId('bodyVolumeOut'),
    toggleBtn: Kit.byId('toggleBtn'),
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

  var bodyButtons = Kit.all('.choice-btn[data-body]');

  function currentBody() {
    return BODIES[state.bodyId];
  }

  function isCurrentRecorded() {
    return Boolean(state.recorded[state.bodyId]);
  }

  function finalVolume() {
    return INITIAL_ML + currentBody().volumeMl;
  }

  function buildTicks() {
    var parts = [];
    for (var ml = 0; ml <= 500; ml += 10) {
      var y = WATER_BOTTOM_Y - ml * ML_TO_PX;
      var major = ml % 100 === 0;
      parts.push(
        '<line class="beaker-tick' + (major ? ' major' : '') + '" x1="393" y1="' + y.toFixed(2) +
        '" x2="' + (major ? 377 : 383) + '" y2="' + y.toFixed(2) + '"/>'
      );
      if (major) {
        parts.push(
          '<text class="beaker-label" x="408" y="' + (y + 4).toFixed(2) + '">' + ml + '</text>'
        );
      }
    }
    parts.push('<text class="beaker-unit" x="408" y="84">мл</text>');
    el.volumeTicks.innerHTML = parts.join('');
  }

  function renderObject() {
    el.volumeObject.innerHTML = currentBody().markup;
  }

  function renderScene(progress) {
    var centerY = START_Y + (END_Y - START_Y) * progress;
    var currentMl = INITIAL_ML + currentBody().volumeMl * progress;
    var surfaceY = WATER_BOTTOM_Y - currentMl * ML_TO_PX;

    el.volumeString.setAttribute('y2', centerY.toFixed(2));
    el.volumeObject.setAttribute('transform', 'translate(300 ' + centerY.toFixed(2) + ')');
    el.volumeWater.setAttribute('y', surfaceY.toFixed(2));
    el.volumeWater.setAttribute('height', (WATER_RECT_BOTTOM - surfaceY).toFixed(2));
    el.volumeSurface.setAttribute('cy', surfaceY.toFixed(2));
    el.volumeDesc.textContent = 'Тело ' + currentBody().name + ' находится ' +
      (state.submerged ? 'в воде' : 'над водой') + '. Уровень воды в мензурке: ' +
      Math.round(currentMl) + ' миллилитров.';
  }

  function renderJournal() {
    var rows = ORDER.filter(function (id) { return Boolean(state.recorded[id]); });

    if (!rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="4">Пока пусто. Погрузите тело и запишите первое измерение.</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (id) {
        var body = BODIES[id];
        var record = state.recorded[id];
        return '<tr>' +
          '<td>' + body.name + '</td>' +
          '<td>' + record.initialMl + '</td>' +
          '<td>' + record.finalMl + '</td>' +
          '<td>' + record.volumeMl + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из ' + ORDER.length;
  }

  function renderResult() {
    var body = currentBody();
    var record = state.recorded[state.bodyId];
    var preview = !record && state.submerged;
    var value = record ? record.volumeMl : (preview ? body.volumeMl : null);
    var filled = value !== null;

    el.resultPanel.classList.toggle('is-filled', filled);

    if (!filled) {
      el.resultValue.textContent = '—';
      el.resultUnit.hidden = true;
      el.resultCaption.textContent = 'Опустите тело в воду и запишите измерение.';
      el.conclusionText.textContent = 'Здесь появится вывод об объёме выбранного тела.';
      return;
    }

    el.resultValue.textContent = String(value);
    el.resultUnit.hidden = false;
    el.resultCaption.textContent = record
      ? body.name + ' · V₁ = ' + record.initialMl + ' мл, V₂ = ' + record.finalMl + ' мл.'
      : 'Тело полностью в воде. Нажмите «Записать измерение».';
    el.conclusionText.textContent = record
      ? 'Объём тела «' + body.name + '» — ' + value + ' мл, или ' + value +
        ' см³. Он равен объёму вытесненной воды.'
      : 'Тело погружено. Запишите результат, чтобы сохранить его в журнале.';
  }

  function setHint(text, tone) {
    el.recordHint.textContent = text;
    el.recordHint.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function render() {
    var body = currentBody();
    var record = state.recorded[state.bodyId];
    var currentMl = INITIAL_ML + (state.submerged ? body.volumeMl : 0);

    renderObject();
    renderScene(visual.progress);
    renderJournal();
    renderResult();

    bodyButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.body === state.bodyId));
    });

    el.startVolumeOut.textContent = INITIAL_ML + ' мл';
    el.currentVolumeOut.textContent = currentMl + ' мл';
    el.bodyVolumeOut.textContent = record
      ? record.volumeMl + ' мл'
      : (state.submerged ? body.volumeMl + ' мл' : '—');

    el.toggleBtn.textContent = state.submerged ? 'Достать тело' : 'Погрузить тело';
    el.toggleBtn.setAttribute('aria-pressed', String(state.submerged));

    el.recordBtn.disabled = !state.submerged || Boolean(record);
    el.recordBtn.textContent = record ? 'Уже в журнале' : 'Записать измерение';
    el.step3Num.classList.toggle('is-done', Boolean(record));

    if (record) {
      setHint('Объём записан. Выберите другое тело.', 'is-good');
    } else if (state.submerged) {
      setHint('Тело полностью в воде. Запишите объём.', 'is-good');
    } else {
      setHint('Нажмите «Погрузить тело».', '');
    }
  }

  function cancelTween() {
    if (visual.tween) {
      visual.tween.cancel();
      visual.tween = null;
    }
  }

  function selectBody(bodyId) {
    if (bodyId === state.bodyId) {
      return;
    }
    cancelTween();
    state.bodyId = bodyId;
    state.submerged = Boolean(state.recorded[bodyId]);
    visual.progress = state.submerged ? 1 : 0;
    render();
    Kit.announce('Выбрано тело: ' + BODIES[bodyId].name + '.');
  }

  function toggleSubmerged() {
    var target = state.submerged ? 0 : 1;
    state.submerged = !state.submerged;
    cancelTween();
    render();
    visual.tween = Kit.tween({
      from: visual.progress,
      to: target,
      duration: 760,
      onUpdate: function (progress) {
        visual.progress = progress;
        renderScene(progress);
      }
    });
  }

  function record() {
    if (!state.submerged || isCurrentRecorded()) {
      return;
    }
    var body = currentBody();
    state.recorded[state.bodyId] = {
      initialMl: INITIAL_ML,
      finalMl: finalVolume(),
      volumeMl: body.volumeMl
    };
    render();
    Kit.announce('Объём тела «' + body.name + '» — ' + body.volumeMl + ' миллилитров.');
  }

  function reset() {
    cancelTween();
    state.bodyId = 'stone';
    state.submerged = false;
    state.recorded = {};
    visual.progress = 0;
    render();
    Kit.announce('Опыт сброшен.');
  }

  bodyButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      selectBody(button.dataset.body);
    });
  });

  el.toggleBtn.addEventListener('click', toggleSubmerged);
  el.recordBtn.addEventListener('click', record);
  el.resetBtn.addEventListener('click', reset);

  buildTicks();
  render();
})();
