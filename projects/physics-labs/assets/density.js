(function () {
  'use strict';

  var Kit = window.LabKit;
  var INITIAL_ML = 40;
  var WATER_BOTTOM_Y = 202;
  var WATER_RECT_BOTTOM = 208;
  var ML_TO_PX = 1.4;
  var START_Y = 64;
  var END_Y = 160;
  var PLATE_Y = 132;

  var SAMPLES = {
    aluminum: { name: 'Алюминий', massG: 54, volumeMl: 20, density: 2.7, height: 30, kind: 'aluminum' },
    iron: { name: 'Железо', massG: 78, volumeMl: 10, density: 7.8, height: 36, kind: 'iron' },
    glass: { name: 'Стекло', massG: 75, volumeMl: 30, density: 2.5, height: 36, kind: 'glass' }
  };
  var ORDER = ['aluminum', 'iron', 'glass'];

  var flags = {};
  ORDER.forEach(function (id) {
    flags[id] = { weighed: false, volumeMeasured: false, densityShown: false };
  });

  var state = { sampleId: 'aluminum' };
  var visual = {
    progress: 0,
    tween: null
  };

  var el = {
    densityMassDisplay: Kit.byId('densityMassDisplay'),
    densityMassSample: Kit.byId('densityMassSample'),
    densityBeakerObject: Kit.byId('densityBeakerObject'),
    densityString: Kit.byId('densityString'),
    densityWater: Kit.byId('densityWater'),
    densitySurface: Kit.byId('densitySurface'),
    densityTicks: Kit.byId('densityTicks'),
    densityBeakerDesc: Kit.byId('densityBeakerDesc'),
    densityMassOut: Kit.byId('densityMassOut'),
    densityVolumeOut: Kit.byId('densityVolumeOut'),
    densityOut: Kit.byId('densityOut'),
    weighBtn: Kit.byId('weighBtn'),
    weighHint: Kit.byId('weighHint'),
    volumeBtn: Kit.byId('volumeBtn'),
    volumeHint: Kit.byId('volumeHint'),
    densityBtn: Kit.byId('densityBtn'),
    densityHint: Kit.byId('densityHint'),
    resetBtn: Kit.byId('resetBtn'),
    step2Num: Kit.byId('step2Num'),
    step3Num: Kit.byId('step3Num'),
    step4Num: Kit.byId('step4Num'),
    journalBody: Kit.byId('journalBody'),
    journalBadge: Kit.byId('journalBadge'),
    resultPanel: Kit.byId('resultPanel'),
    resultValue: Kit.byId('resultValue'),
    resultUnit: Kit.byId('resultUnit'),
    resultCaption: Kit.byId('resultCaption'),
    conclusionText: Kit.byId('conclusionText')
  };

  var sampleButtons = Kit.all('.choice-btn[data-sample]');

  function currentSample() {
    return SAMPLES[state.sampleId];
  }

  function currentFlags() {
    return flags[state.sampleId];
  }

  function currentProgress() {
    return flags[state.sampleId].volumeMeasured ? 1 : 0;
  }

  function sampleMarkup(kind) {
    if (kind === 'aluminum') {
      return '<rect class="density-sample density-sample-aluminum" x="-23" y="-15" width="46" height="30" rx="7"/>' +
        '<rect class="density-sample-shine" x="-16" y="-10" width="8" height="20" rx="4"/>';
    }
    if (kind === 'iron') {
      return '<rect class="density-sample density-sample-iron" x="-17" y="-18" width="34" height="36" rx="9"/>' +
        '<rect class="density-sample-shine" x="-11" y="-12" width="6" height="24" rx="3"/>';
    }
    return '<path class="density-sample density-sample-glass" d="M -20 -18 L 20 -18 L 24 18 L -24 18 Z"/>' +
      '<path class="density-sample-shine" d="M -12 -12 L -8 -12 L -10 10 L -14 10 Z"/>';
  }

  function buildTicks() {
    var parts = [];
    for (var ml = 0; ml <= 100; ml += 10) {
      var y = WATER_BOTTOM_Y - ml * ML_TO_PX;
      var major = ml % 20 === 0;
      parts.push(
        '<line class="beaker-tick' + (major ? ' major' : '') + '" x1="181" y1="' + y.toFixed(2) +
        '" x2="' + (major ? 169 : 174) + '" y2="' + y.toFixed(2) + '"/>'
      );
      if (major) {
        parts.push(
          '<text class="beaker-label" x="196" y="' + (y + 4).toFixed(2) + '">' + ml + '</text>'
        );
      }
    }
    parts.push('<text class="beaker-label" x="216" y="64">мл</text>');
    el.densityTicks.innerHTML = parts.join('');
  }

  function renderScene(progress) {
    var sample = currentSample();
    var currentMl = INITIAL_ML + sample.volumeMl * progress;
    var centerY = START_Y + (END_Y - START_Y) * progress;
    var surfaceY = WATER_BOTTOM_Y - currentMl * ML_TO_PX;

    el.densityString.setAttribute('y2', centerY.toFixed(2));
    el.densityBeakerObject.setAttribute('transform', 'translate(130 ' + centerY.toFixed(2) + ')');
    el.densityWater.setAttribute('y', surfaceY.toFixed(2));
    el.densityWater.setAttribute('height', (WATER_RECT_BOTTOM - surfaceY).toFixed(2));
    el.densitySurface.setAttribute('cy', surfaceY.toFixed(2));
    el.densityBeakerDesc.textContent = 'В мензурке ' + Math.round(currentMl) +
      ' миллилитров воды. Образец ' + (currentFlags().volumeMeasured ? 'погружён в воду' : 'находится над водой') + '.';
  }

  function setHint(node, text, tone) {
    node.textContent = text;
    node.className = 'control-hint' + (tone ? ' ' + tone : '');
  }

  function renderJournal() {
    var rows = ORDER.filter(function (id) { return flags[id].densityShown; });

    if (!rows.length) {
      el.journalBody.innerHTML =
        '<tr><td class="empty-cell" colspan="4">Пока пусто. Выполните измерения и рассчитайте плотность.</td></tr>';
    } else {
      el.journalBody.innerHTML = rows.map(function (id) {
        var sample = SAMPLES[id];
        return '<tr>' +
          '<td>' + sample.name + '</td>' +
          '<td>' + sample.massG + '</td>' +
          '<td>' + sample.volumeMl + '</td>' +
          '<td>' + Kit.fmt(sample.density, 1) + '</td>' +
          '</tr>';
      }).join('');
    }

    el.journalBadge.textContent = rows.length + ' из ' + ORDER.length;
  }

  function renderResult() {
    var sample = currentSample();
    var current = currentFlags();

    if (!current.densityShown) {
      el.resultPanel.classList.remove('is-filled');
      el.resultValue.textContent = '—';
      el.resultUnit.hidden = true;
      el.resultCaption.textContent = current.weighed && current.volumeMeasured
        ? 'Оба измерения готовы. Нажмите «Рассчитать плотность».'
        : 'Выполните оба измерения и нажмите «Рассчитать плотность».';
      el.conclusionText.textContent = 'Здесь появится вывод о плотности выбранного вещества.';
      return;
    }

    el.resultPanel.classList.add('is-filled');
    el.resultValue.textContent = Kit.fmt(sample.density, 1);
    el.resultUnit.hidden = false;
    el.resultCaption.textContent = sample.name + ' · m = ' + sample.massG + ' г, V = ' +
      sample.volumeMl + ' см³.';
    el.conclusionText.textContent = 'Плотность вещества «' + sample.name + '» равна ' +
      Kit.fmt(sample.density, 1) + ' г/см³. Это характеристика вещества, а не размеров образца.';
  }

  function render() {
    var sample = currentSample();
    var current = currentFlags();
    var both = current.weighed && current.volumeMeasured;

    el.densityMassSample.innerHTML = sampleMarkup(sample.kind);
    el.densityMassSample.setAttribute('transform', 'translate(130 ' + (PLATE_Y - sample.height / 2).toFixed(2) + ')');
    el.densityBeakerObject.innerHTML = sampleMarkup(sample.kind);
    el.densityMassDisplay.textContent = current.weighed ? sample.massG + ' г' : '—';

    renderScene(visual.progress);
    renderJournal();
    renderResult();

    sampleButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.sample === state.sampleId));
    });

    el.densityMassOut.textContent = current.weighed ? sample.massG + ' г' : '—';
    el.densityVolumeOut.textContent = current.volumeMeasured ? sample.volumeMl + ' см³' : '—';
    el.densityOut.textContent = current.densityShown ? Kit.fmt(sample.density, 1) + ' г/см³' : '—';

    el.weighBtn.disabled = current.weighed;
    el.weighBtn.textContent = current.weighed ? 'Масса измерена' : 'Взвесить образец';
    el.volumeBtn.disabled = current.volumeMeasured;
    el.volumeBtn.textContent = current.volumeMeasured ? 'Объём измерен' : 'Измерить объём';
    el.densityBtn.disabled = !both || current.densityShown;
    el.densityBtn.textContent = current.densityShown ? 'Плотность рассчитана' : 'Рассчитать плотность';

    el.step2Num.classList.toggle('is-done', current.weighed);
    el.step3Num.classList.toggle('is-done', current.volumeMeasured);
    el.step4Num.classList.toggle('is-done', current.densityShown);

    setHint(
      el.weighHint,
      current.weighed ? 'Масса видна на экране весов.' : 'Нажмите, чтобы узнать массу образца.',
      current.weighed ? 'is-good' : ''
    );
    setHint(
      el.volumeHint,
      current.volumeMeasured ? 'Образец полностью в воде — объём измерен.' : 'Нажмите, чтобы опустить образец в мензурку.',
      current.volumeMeasured ? 'is-good' : ''
    );
    setHint(
      el.densityHint,
      current.densityShown
        ? 'Плотность записана в журнал.'
        : (both ? 'Оба измерения готовы — рассчитайте плотность.' : 'Сначала выполните оба измерения.'),
      current.densityShown || both ? 'is-good' : ''
    );
  }

  function cancelTween() {
    if (visual.tween) {
      visual.tween.cancel();
      visual.tween = null;
    }
  }

  function selectSample(sampleId) {
    if (sampleId === state.sampleId) {
      return;
    }
    cancelTween();
    state.sampleId = sampleId;
    visual.progress = currentProgress();
    render();
    Kit.announce('Выбран образец: ' + SAMPLES[sampleId].name + '.');
  }

  function weigh() {
    if (currentFlags().weighed) {
      return;
    }
    currentFlags().weighed = true;
    render();
    Kit.announce('Масса образца: ' + currentSample().massG + ' граммов.');
  }

  function measureVolume() {
    if (currentFlags().volumeMeasured) {
      return;
    }
    currentFlags().volumeMeasured = true;
    cancelTween();
    render();
    visual.tween = Kit.tween({
      from: visual.progress,
      to: 1,
      duration: 760,
      onUpdate: function (progress) {
        visual.progress = progress;
        renderScene(progress);
      }
    });
    Kit.announce('Объём образца измерен.');
  }

  function calculateDensity() {
    var current = currentFlags();
    if (!current.weighed || !current.volumeMeasured || current.densityShown) {
      return;
    }
    current.densityShown = true;
    render();
    Kit.announce('Плотность вещества: ' + Kit.fmt(currentSample().density, 1) + ' грамма на кубический сантиметр.');
  }

  function reset() {
    cancelTween();
    ORDER.forEach(function (id) {
      flags[id] = { weighed: false, volumeMeasured: false, densityShown: false };
    });
    state.sampleId = 'aluminum';
    visual.progress = 0;
    render();
    Kit.announce('Опыт сброшен.');
  }

  sampleButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      selectSample(button.dataset.sample);
    });
  });

  el.weighBtn.addEventListener('click', weigh);
  el.volumeBtn.addEventListener('click', measureVolume);
  el.densityBtn.addEventListener('click', calculateDensity);
  el.resetBtn.addEventListener('click', reset);

  buildTicks();
  render();
})();
