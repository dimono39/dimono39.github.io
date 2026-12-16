(function () {
  'use strict';

  var K = window.LabKit;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function drawThermo(ctx, T, p, x, top, bottom, value, min, max, opts) {
    var options = opts || {};
    var color = options.color || '#e36a52';
    var tubeW = 22;
    var bulbR = options.bulbR || 20;
    var tubeTop = top + 5;
    var bulbY = bottom - bulbR - 2;
    var tubeBottom = bulbY - 11;
    var ratio = clamp((value - min) / (max - min), 0, 1);
    var levelY = tubeBottom - ratio * (tubeBottom - tubeTop);
    var tickStep = options.tickStep || 10;
    var labelEvery = options.labelEvery || 20;

    T.roundRect(ctx, x - tubeW / 2, tubeTop, tubeW, tubeBottom - tubeTop + 5, 11, p.panel, p.metalDark, 2);
    T.roundRect(ctx, x - 6, levelY, 12, tubeBottom - levelY + 11, 6, color);
    T.circle(ctx, x, bulbY, bulbR, p.panel, p.metalDark, 2);
    T.circle(ctx, x, bulbY, bulbR - 6, color);

    for (var v = Math.ceil(min / tickStep) * tickStep; v <= max + 0.001; v += tickStep) {
      var y = tubeBottom - ((v - min) / (max - min)) * (tubeBottom - tubeTop);
      var major = Math.round(v) % labelEvery === 0;
      T.line(ctx, x + tubeW / 2 + 1, y, x + tubeW / 2 + (major ? 14 : 8), y, p.metalDark, major ? 2 : 1.5);
      if (major) {
        T.text(ctx, String(Math.round(v)), x + tubeW / 2 + 19, y, {
          size: 14, color: p.muted, align: 'left', mono: true
        });
      }
    }

    if (options.label) {
      T.text(ctx, options.label, x, top - 27, { size: 18, color: p.muted });
    }
    if (options.valueText) {
      T.text(ctx, options.valueText, x, bottom + 22, { size: 17, color: p.title, mono: true });
    }
  }

  function drawBeaker(ctx, T, p, cx, top, w, h, fraction, color, label, valueText) {
    var x = cx - w / 2;
    var innerX = x + 7;
    var innerW = w - 14;
    var waterH = clamp(fraction, 0, 1) * (h - 14);
    var waterY = top + h - 7 - waterH;

    T.roundRect(ctx, x, top, w, h, 16, p.glass, p.glassStroke, 2);
    if (waterH > 1) {
      T.roundRect(ctx, innerX, waterY, innerW, waterH, 11, color);
      T.line(ctx, innerX + 8, waterY, innerX + innerW - 8, waterY, 'rgba(255,255,255,0.35)', 2);
    }
    T.roundRect(ctx, x, top, w, h, 16, null, p.glassStroke, 2);
    if (label) {
      T.text(ctx, label, cx, top - 18, { size: 17, color: p.muted });
    }
    if (valueText) {
      T.text(ctx, valueText, cx, top + h + 25, { size: 17, color: p.title, mono: true });
    }
  }

  function temperatureReading(source) {
    if (source === 'ice') return 0;
    if (source === 'room') return 22;
    if (source === 'body') return 36.6;
    return 70;
  }

  function tempText(value) {
    return value % 1 === 0 ? String(value) : K.fmt(value, 1);
  }

  function saturationPressure(t) {
    return 6.112 * Math.exp(17.62 * t / (243.12 + t));
  }

  var heatFormulas = {
    exchange: {
      name: 'Теплообмен',
      expr: 'Qотд = Qпол',
      hint: 'Количество теплоты, отданное горячей водой, равно количеству теплоты, полученному холодной.'
    },
    mix: {
      name: 'Температура смеси',
      expr: 't = (m₁t₁ + m₂t₂) / (m₁ + m₂)',
      hint: 'Для одинаковой жидкости удельная теплоёмкость сокращается.'
    },
    heat: {
      name: 'Количество теплоты',
      expr: 'Q = c · m · Δt',
      hint: 'c воды — 4200 Дж/(кг · °C).'
    }
  };

  var grade8 = {
    title: '8 класс',
    sections: ['Тепловые явления', 'Электричество', 'Магнитные явления', 'Оптика'],
    labs: [
      {
        id: 'g8-temperature',
        number: 1,
        section: 'Тепловые явления',
        title: 'Измерение температуры тела',
        goal: 'Научиться пользоваться термометром и определять его показания в разных условиях.',
        equipment: 'Термометр с пределом измерения от −20 до 100 °C.',
        formulas: [
          {
            name: 'Температура',
            expr: 't, °C',
            hint: 'Температура — физическая величина, характеризующая степень нагретости тела.'
          },
          {
            name: 'Цена деления',
            expr: 'c = (a − b) / n',
            hint: 'У этого термометра цена деления 1 °C.'
          }
        ],
        resultFormulaIndex: 0,
        stageTitle: 'Термометр',
        stageMeta: '−20 … 100 °C',
        stageAlt: 'Термометр, помещённый в выбранную среду',
        caption: 'Термометр показывает температуру среды после установления теплового равновесия.',
        controlMeta: 'выберите среду',
        controlsHint: 'Выберите, где находится термометр, и прочитайте его показание.',
        controls: [
          {
            id: 'source',
            type: 'choice',
            label: 'Среда',
            value: 'room',
            options: [
              { value: 'ice', label: 'Лёд' },
              { value: 'room', label: 'Класс' },
              { value: 'body', label: 'Тело человека' },
              { value: 'hot', label: 'Горячая вода' }
            ]
          }
        ],
        readouts: [
          { label: 'Источник', get: function (v) { return ({ ice: 'Лёд', room: 'Воздух класса', body: 'Тело человека', hot: 'Горячая вода' })[v.source]; } },
          { label: 'Цена деления', get: function () { return '1 °C'; } },
          { label: 'Показание', get: function (v) { return tempText(temperatureReading(v.source)) + ' °C'; } }
        ],
        result: function (v) {
          var sourceName = { ice: 'стакан со льдом', room: 'воздух класса', body: 'тело человека', hot: 'горячая вода' }[v.source];
          var value = temperatureReading(v.source);
          return {
            value: tempText(value),
            unit: '°C',
            caption: 'Термометр находится в среде: ' + sourceName + '.',
            conclusion: 'Температура среды — ' + tempText(value) + ' °C. Термометр измеряет температуру после теплообмена с окружающей средой.'
          };
        },
        draw: function (ctx, W, H, v, r, p, time, T) {
          var value = temperatureReading(v.source);
          var colors = { ice: '#5b9bd5', room: '#5fbf9c', body: '#e69a59', hot: '#e36a52' };
          var names = { ice: 'Лёд', room: 'Воздух класса', body: 'Тело человека', hot: 'Горячая вода' };
          var x = W / 2;
          var ratio = clamp((value + 20) / 120, 0, 1);
          var glow = ctx.createRadialGradient(x, 300, 20, x, 300, 265);
          glow.addColorStop(0, colors[v.source] + '44');
          glow.addColorStop(1, colors[v.source] + '00');
          ctx.fillStyle = glow;
          ctx.fillRect(140, 30, W - 280, 460);
          T.roundRect(ctx, x - 190, 78, 380, 64, 20, p.panel2, p.border, 1.5);
          T.text(ctx, names[v.source], x, 111, { size: 24, color: p.title, weight: 600 });
          drawThermo(ctx, T, p, x, 175, 430, value, -20, 100, {
            color: '#e36a52',
            label: '',
            tickStep: 10,
            labelEvery: 20
          });
          T.text(ctx, tempText(value) + ' °C', x + 170, 300, {
            size: 42, color: p.title, weight: 700, mono: true, align: 'left'
          });
          T.text(ctx, 'цена деления 1 °C', x + 170, 344, { size: 17, color: p.muted, align: 'left' });
          T.line(ctx, x + 160, 300, x + 120, 300, p.accent, 3, [6, 6]);
          T.circle(ctx, x + 160, 300, 5, p.accent);
          ctx.globalAlpha = 0.75;
          T.text(ctx, ratio < 0.25 ? 'холодно' : (ratio < 0.6 ? 'тепло' : 'горячо'), x + 170, 375, {
            size: 17, color: p.muted, align: 'left'
          });
          ctx.globalAlpha = 1;
        }
      },
      {
        id: 'g8-mixing',
        number: 2,
        section: 'Тепловые явления',
        title: 'Сравнение количеств теплоты при смешивании воды разной температуры',
        goal: 'Убедиться, что при теплообмене количество теплоты, отданное горячей водой, равно количеству теплоты, полученному холодной.',
        equipment: 'Калориметр, термометр, мензурки с горячей и холодной водой.',
        formulas: [
          heatFormulas.exchange,
          heatFormulas.mix,
          heatFormulas.heat
        ],
        resultFormulaIndex: 1,
        stageTitle: 'Смешивание воды',
        stageMeta: 'Qотд = Qпол',
        stageAlt: 'Сосуды с горячей, холодной водой и смесью',
        caption: 'Горячая и холодная вода смешиваются. Количество теплоты, отданное горячей водой, равно полученному холодной.',
        controlMeta: 'меняйте массы и температуры',
        controlsHint: 'Меняйте массу и температуру каждой порции воды. Суммарная масса смеси остаётся неизменной.',
        controls: [
          { id: 'mHot', label: 'Масса горячей воды', min: 100, max: 300, step: 10, value: 200, unit: 'г', decimals: 0 },
          { id: 'tHot', label: 'Температура горячей воды', min: 50, max: 90, step: 1, value: 70, unit: '°C', decimals: 0 },
          { id: 'mCold', label: 'Масса холодной воды', min: 100, max: 300, step: 10, value: 200, unit: 'г', decimals: 0 },
          { id: 'tCold', label: 'Температура холодной воды', min: 5, max: 30, step: 1, value: 20, unit: '°C', decimals: 0 }
        ],
        readouts: [
          { label: 'Q отдано', get: function (v) { var r = mixValues(v); return K.fmt(r.qHot / 1000, 1) + ' кДж'; } },
          { label: 'Q получено', get: function (v) { var r = mixValues(v); return K.fmt(r.qCold / 1000, 1) + ' кДж'; } },
          { label: 'Масса смеси', get: function (v) { return (v.mHot + v.mCold) + ' г'; } }
        ],
        result: function (v) {
          var r = mixValues(v);
          return {
            value: K.fmt(r.tMix, 1),
            unit: '°C',
            caption: 'Qотд = Qпол = ' + K.fmt(r.qHot / 1000, 1) + ' кДж.',
            conclusion: 'Температура смеси — ' + K.fmt(r.tMix, 1) + ' °C. Количество теплоты, отданное горячей водой, равно количеству теплоты, полученному холодной.'
          };
        },
        draw: function (ctx, W, H, v, r, p, time, T) {
          var m = mixValues(v);
          var colorHot = '#df755e';
          var colorCold = '#5a9fd8';
          var colorMix = '#a4869c';
          drawBeaker(ctx, T, p, 190, 190, 150, 195, 0.35 + v.mHot / 600, colorHot, 'Горячая', K.fmt(v.tHot, 0) + ' °C');
          drawBeaker(ctx, T, p, 450, 190, 150, 195, clamp(0.3 + (v.mHot + v.mCold) / 1600, 0.4, 0.9), colorMix, 'Смесь', K.fmt(m.tMix, 1) + ' °C');
          drawBeaker(ctx, T, p, 710, 190, 150, 195, 0.35 + v.mCold / 600, colorCold, 'Холодная', K.fmt(v.tCold, 0) + ' °C');
          T.arrow(ctx, 280, 230, 360, 230, p.accent, 2.5, 12);
          T.arrow(ctx, 620, 230, 540, 230, p.accent, 2.5, 12);
          T.text(ctx, 'Qотд = Qпол', 450, 464, { size: 21, color: p.accent2, mono: true, weight: 600 });
          T.text(ctx, 'Горячая вода отдаёт тепло, холодная получает', 450, 492, { size: 16, color: p.muted });
        }
      },
      {
        id: 'g8-specific-heat',
        number: 3,
        section: 'Тепловые явления',
        title: 'Измерение удельной теплоёмкости твёрдого тела',
        goal: 'Определить удельную теплоёмкость образца по количеству теплоты, массе и изменению температуры.',
        equipment: 'Образец, электрический нагреватель известной мощности, термометр, часы.',
        formulas: [
          {
            name: 'Количество теплоты',
            expr: 'Q = P · τ',
            hint: 'P — мощность нагревателя, τ — время нагревания.'
          },
          {
            name: 'Удельная теплоёмкость',
            expr: 'c = Q / (m · Δt)',
            hint: 'Δt = t − t₀, начальная температура 20 °C.'
          }
        ],
        resultFormulaIndex: 1,
        stageTitle: 'Нагревание образца',
        stageMeta: 'P = 50 … 200 Вт',
        stageAlt: 'Образец на нагревателе с термометром',
        caption: 'Нагреватель передаёт образцу количество теплоты Q = Pτ. Температуру измеряют термометром.',
        controlMeta: 'выберите образец и нагрев',
        controlsHint: 'Образцы A, B и C изготовлены из разных веществ. Меняйте массу, мощность и время нагрева.',
        controls: [
          {
            id: 'sample',
            type: 'choice',
            label: 'Образец',
            value: 'a',
            options: [
              { value: 'a', label: 'Образец A' },
              { value: 'b', label: 'Образец B' },
              { value: 'c', label: 'Образец C' }
            ]
          },
          { id: 'mass', label: 'Масса образца', min: 0.25, max: 0.5, step: 0.05, value: 0.3, unit: 'кг', decimals: 2 },
          { id: 'power', label: 'Мощность нагревателя', min: 50, max: 200, step: 10, value: 100, unit: 'Вт', decimals: 0 },
          { id: 'time', label: 'Время нагревания', min: 20, max: 60, step: 5, value: 40, unit: 'с', decimals: 0 }
        ],
        readouts: [
          { label: 'Количество теплоты', get: function (v) { var r = heatValues(v); return K.fmt(r.q / 1000, 2) + ' кДж'; } },
          { label: 'Изменение температуры', get: function (v) { var r = heatValues(v); return K.fmt(r.delta, 1) + ' °C'; } },
          { label: 'Конечная температура', get: function (v) { var r = heatValues(v); return K.fmt(r.finalT, 1) + ' °C'; } }
        ],
        result: function (v) {
          var r = heatValues(v);
          return {
            value: K.fmt(r.measuredC, 0),
            unit: 'Дж/(кг·°C)',
            caption: 'Образец ' + v.sample.toUpperCase() + ' · Q = ' + K.fmt(r.q / 1000, 2) + ' кДж, Δt = ' + K.fmt(r.delta, 1) + ' °C.',
            conclusion: 'Удельная теплоёмкость образца ' + v.sample.toUpperCase() + ' — ' + K.fmt(r.measuredC, 0) +
              ' Дж/(кг·°C). Количество теплоты Q = Pτ пошло на нагревание образца.'
          };
        },
        draw: function (ctx, W, H, v, r, p, time, T) {
          var sample = samples[v.sample];
          var data = heatValues(v);
          var blockX = 215;
          var blockY = 240;
          var blockW = 330;
          var blockH = 150;
          var grad = ctx.createLinearGradient(blockX, blockY, blockX, blockY + blockH);
          grad.addColorStop(0, sample.color);
          grad.addColorStop(1, p.metalDark);
          T.roundRect(ctx, 200, 392, 360, 42, 12, p.metalDark, p.metalDark, 1);
          T.roundRect(ctx, 225, 432, 310, 12, 5, p.panel3, p.border, 1);
          ctx.strokeStyle = '#f0a24b';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          for (var i = 0; i < 8; i += 1) {
            var wx = 252 + i * 35;
            ctx.beginPath();
            ctx.moveTo(wx, 402);
            ctx.lineTo(wx + 14, 424);
            ctx.stroke();
          }
          T.roundRect(ctx, blockX, blockY, blockW, blockH, 10, grad, p.metalDark, 2);
          T.roundRect(ctx, blockX + 18, blockY + 18, 30, blockH - 36, 8, 'rgba(255,255,255,0.16)');
          T.text(ctx, 'Образец ' + v.sample.toUpperCase(), 380, 208, { size: 25, color: p.title, weight: 650 });
          T.text(ctx, 'нагреватель', 380, 473, { size: 17, color: p.muted });
          T.text(ctx, 'Q = ' + K.fmt(data.q / 1000, 2) + ' кДж', 380, 506, { size: 20, color: p.accent2, mono: true });
          drawThermo(ctx, T, p, 690, 160, 420, data.finalT, 0, 160, {
            color: '#e36a52',
            label: 'Температура',
            tickStep: 20,
            labelEvery: 40
          });
          T.text(ctx, K.fmt(data.finalT, 1) + ' °C', 690, 458, { size: 23, color: p.title, mono: true });
          T.line(ctx, 585, 320, 650, 320, p.metalDark, 3);
        }
      },
      {
        id: 'g8-humidity',
        number: 4,
        section: 'Тепловые явления',
        title: 'Измерение влажности воздуха',
        goal: 'Научиться определять относительную влажность воздуха с помощью психрометра.',
        equipment: 'Психрометр (сухой и влажный термометры), таблица относительной влажности.',
        formulas: [
          {
            name: 'Относительная влажность',
            expr: 'φ = p / p<sub>нас</sub> · 100%',
            hint: 'p — парциальное давление водяного пара, pнас — давление насыщенного пара при той же температуре.'
          },
          {
            name: 'Психрометрическая разность',
            expr: 'Δt = tсух − tвлаж',
            hint: 'Чем больше разность, тем суше воздух.'
          }
        ],
        resultFormulaIndex: 0,
        stageTitle: 'Психрометр',
        stageMeta: 'два термометра',
        stageAlt: 'Сухой и влажный термометры психрометра',
        caption: 'Влажный термометр охлаждается из-за испарения воды, поэтому его показания ниже сухого.',
        controlMeta: 'меняйте температуру и разность',
        controlsHint: 'Меняйте температуру влажного термометра и разность показаний. Сухой термометр теплее влажного.',
        controls: [
          { id: 'wet', label: 'Температура влажного термометра', min: 10, max: 25, step: 1, value: 20, unit: '°C', decimals: 0 },
          { id: 'diff', label: 'Разность температур', min: 0, max: 10, step: 1, value: 4, unit: '°C', decimals: 0 }
        ],
        readouts: [
          { label: 'Сухой термометр', get: function (v) { return (v.wet + v.diff) + ' °C'; } },
          { label: 'Влажный термометр', get: function (v) { return v.wet + ' °C'; } },
          { label: 'Разность температур', get: function (v) { return v.diff + ' °C'; } }
        ],
        result: function (v) {
          var dry = v.wet + v.diff;
          var rh = humidity(v.wet, v.diff);
          return {
            value: K.fmt(rh, 0),
            unit: '%',
            caption: 'tсух = ' + dry + ' °C, tвлаж = ' + v.wet + ' °C.',
            conclusion: 'Относительная влажность воздуха — ' + K.fmt(rh, 0) +
              ' %. При одинаковых показаниях термометров влажность близка к 100 %.'
          };
        },
        draw: function (ctx, W, H, v, r, p, time, T) {
          var dry = v.wet + v.diff;
          var rh = humidity(v.wet, v.diff);
          drawThermo(ctx, T, p, 300, 155, 420, dry, 0, 40, {
            color: '#e36a52', label: 'Сухой термометр', tickStep: 5, labelEvery: 10
          });
          drawThermo(ctx, T, p, 600, 155, 420, v.wet, 0, 40, {
            color: '#5f8fb8', label: 'Влажный термометр', tickStep: 5, labelEvery: 10
          });
          T.roundRect(ctx, 483, 395, 42, 36, 10, p.panel2, p.glassStroke, 2);
          T.text(ctx, 'вода', 504, 447, { size: 14, color: p.muted });
          T.text(ctx, K.fmt(rh, 0) + ' %', 450, 486, { size: 25, color: p.accent2, mono: true, weight: 600 });
          T.text(ctx, 'tсух = ' + dry + ' °C, tвлаж = ' + v.wet + ' °C', 450, 518, { size: 16, color: p.muted });
          T.line(ctx, 300, 113, 600, 113, p.border, 1.5, [5, 6]);
        }
      }
    ]
  };

  function mixValues(v) {
    var mHot = v.mHot / 1000;
    var mCold = v.mCold / 1000;
    var c = 4200;
    var tMix = (mHot * v.tHot + mCold * v.tCold) / (mHot + mCold);
    return {
      tMix: tMix,
      qHot: c * mHot * (v.tHot - tMix),
      qCold: c * mCold * (tMix - v.tCold)
    };
  }

  var samples = {
    a: { c: 900, color: '#b9c9da', name: 'Образец A' },
    b: { c: 470, color: '#8595a4', name: 'Образец B' },
    c: { c: 390, color: '#b38257', name: 'Образец C' }
  };

  function heatValues(v) {
    var sample = samples[v.sample];
    var q = v.power * v.time;
    var trueDelta = q / (v.mass * sample.c);
    var finalT = Math.round((20 + trueDelta) * 10) / 10;
    var delta = Math.max(0.1, finalT - 20);
    return {
      q: q,
      delta: delta,
      finalT: finalT,
      measuredC: q / (v.mass * delta)
    };
  }

  function humidity(wet, diff) {
    var esWet = saturationPressure(wet);
    var esDry = saturationPressure(wet + diff);
    var actual = esWet - 0.00066 * 1013 * diff;
    return clamp(actual / esDry * 100, 0, 100);
  }

  window.GradeLabsData = window.GradeLabsData || {};
  window.GradeLabsData[8] = grade8;
})();
