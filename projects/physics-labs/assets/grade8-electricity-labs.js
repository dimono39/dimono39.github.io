(function () {
  'use strict';

  var K = window.LabKit;
  var grade8 = window.GradeLabsData && window.GradeLabsData[8];
  if (!grade8) {
    return;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function wire(ctx, pts, p, width) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.strokeStyle = p.metalDark;
    ctx.lineWidth = width || 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function sourceBox(ctx, T, p, cx, cy, u) {
    T.roundRect(ctx, cx - 48, cy - 54, 96, 108, 16, p.panel2, p.metalDark, 2.5);
    T.text(ctx, 'U', cx, cy - 14, { size: 23, color: p.title, weight: 700 });
    T.text(ctx, K.fmt(u, 1) + ' В', cx, cy + 19, { size: 16, color: p.muted, mono: true });
  }

  function lamp(ctx, T, p, cx, cy, radius, brightness, label) {
    var b = clamp(brightness, 0, 1);
    if (b > 0.02) {
      var glow = ctx.createRadialGradient(cx, cy, radius * 0.3, cx, cy, radius * 3.2);
      glow.addColorStop(0, 'rgba(255, 208, 100, ' + (0.46 * b).toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(255, 208, 100, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    T.circle(ctx, cx, cy, radius, b > 0.02 ? 'rgba(255, 205, 100, ' + (0.18 + 0.45 * b).toFixed(3) + ')' : p.panel2, p.metalDark, 2.5);
    var d = radius * 0.52;
    T.line(ctx, cx - d, cy - d, cx + d, cy + d, p.metalDark, 2.2);
    T.line(ctx, cx - d, cy + d, cx + d, cy - d, p.metalDark, 2.2);
    if (label) {
      T.text(ctx, label, cx, cy + radius + 23, { size: 16, color: p.muted });
    }
  }

  function meter(ctx, T, p, cx, cy, radius, letter, value, accent) {
    T.circle(ctx, cx, cy, radius, p.panel2, p.metalDark, 2.2);
    T.text(ctx, letter, cx, cy - 4, { size: 21, color: accent || p.title, weight: 700 });
    T.text(ctx, value, cx, cy + 20, { size: 12.5, color: p.accent2, mono: true });
  }

  function resistor(ctx, T, p, cx, cy, label) {
    T.roundRect(ctx, cx - 64, cy - 26, 128, 52, 8, p.panel2, p.metalDark, 2.2);
    T.text(ctx, label || 'R', cx, cy, { size: 24, color: p.title, weight: 700, mono: true });
  }

  function rheostat(ctx, T, p, cx, cy, position) {
    T.roundRect(ctx, cx - 68, cy - 26, 136, 52, 8, p.panel2, p.metalDark, 2.2);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - 50, cy + 8);
    for (var i = 0; i < 9; i += 1) {
      ctx.lineTo(cx - 50 + i * 11 + 5.5, cy - 7);
      ctx.lineTo(cx - 50 + i * 11 + 11, cy + 8);
    }
    ctx.strokeStyle = p.metalDark;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    var ax = cx - 48 + clamp(position, 0, 1) * 96;
    T.line(ctx, cx - 50, cy - 20, cx + 50, cy - 20, p.metalDark, 2);
    T.line(ctx, ax, cy - 30, ax, cy - 16, p.accent, 3);
    T.text(ctx, 'реостат', cx, cy + 45, { size: 15, color: p.muted });
  }

  function switchBox(ctx, T, p, cx, cy, closed) {
    T.roundRect(ctx, cx - 38, cy - 20, 76, 40, 10, p.panel2, p.border, 1.5);
    T.circle(ctx, cx - 22, cy, 5, p.metalDark);
    T.circle(ctx, cx + 22, cy, 5, p.metalDark);
    T.line(ctx, cx - 22, cy, closed ? cx + 22 : cx + 18, closed ? cy : cy - 19, p.metalDark, 3.2);
    T.text(ctx, 'ключ', cx, cy + 33, { size: 13, color: p.dim });
  }

  function readoutBox(ctx, T, p, cx, cy, w, h, label, value, selected) {
    T.roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 12, selected ? p.panel3 : p.panel2, selected ? p.accent : p.border, selected ? 2.5 : 1.5);
    T.text(ctx, label, cx, cy - 12, { size: 16, color: p.muted });
    T.text(ctx, value, cx, cy + 16, { size: 23, color: selected ? p.accent : p.title, mono: true, weight: 600 });
  }

  var ohm = {
    name: 'Закон Ома',
    expr: 'I = U / R',
    hint: 'Сила тока прямо пропорциональна напряжению и обратно пропорциональна сопротивлению.'
  };
  var seriesCurrent = {
    name: 'Последовательная цепь',
    expr: 'I = I₁ = I₂ = I₃',
    hint: 'В любом участке последовательной цепи сила тока одинакова.'
  };
  var seriesVoltage = {
    name: 'Напряжения в цепи',
    expr: 'U = U₁ + U₂',
    hint: 'Общее напряжение равно сумме напряжений на отдельных участках.'
  };

  var labs = [
    {
      id: 'g8-current',
      number: 5,
      section: 'Электричество',
      title: 'Сборка электрической цепи и измерение силы тока в её различных участках',
      goal: 'Убедиться, что сила тока в разных участках последовательной цепи одинакова.',
      equipment: 'Источник тока, лампа, три амперметра, ключ, провода.',
      formulas: [ohm, seriesCurrent],
      resultFormulaIndex: 1,
      stageTitle: 'Электрическая цепь',
      stageMeta: 'амперметры A₁, A₂, A₃',
      stageAlt: 'Последовательная цепь с лампой, ключом и тремя амперметрами',
      caption: 'Амперметры включают в цепь последовательно. В любой точке последовательной цепи сила тока одинакова.',
      controlMeta: 'напряжение и ключ',
      controlsHint: 'Меняйте напряжение источника и положение ключа. Сопротивление лампы — 10 Ом.',
      controls: [
        { id: 'u', label: 'Напряжение источника', min: 2, max: 12, step: 0.5, value: 6, unit: 'В', decimals: 1 },
        {
          id: 'closed',
          type: 'choice',
          label: 'Ключ',
          value: 'on',
          options: [
            { value: 'on', label: 'Замкнут' },
            { value: 'off', label: 'Разомкнут' }
          ]
        }
      ],
      readouts: [
        { label: 'Напряжение', get: function (v) { return K.fmt(v.u, 1) + ' В'; } },
        { label: 'Сопротивление лампы', get: function () { return '10 Ом'; } },
        { label: 'Сила тока', get: function (v) { return K.fmt(currentFor(v), 2) + ' А'; } }
      ],
      result: function (v) {
        var i = currentFor(v);
        return {
          value: K.fmt(i, 2),
          unit: 'А',
          caption: v.closed === 'on' ? 'I₁ = I₂ = I₃ = ' + K.fmt(i, 2) + ' А.' : 'Ключ разомкнут — тока в цепи нет.',
          conclusion: v.closed === 'on'
            ? 'Сила тока в любом участке последовательной цепи одинакова. Амперметры показывают одно и то же значение.'
            : 'При разомкнутом ключе электрическая цепь разомкнута, сила тока равна нулю.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var i = currentFor(v);
        var brightness = clamp(v.closed === 'on' ? (i * i * 10) / 14.4 : 0, 0, 1);
        wire(ctx, [[180, 100], [720, 100], [720, 390], [180, 390], [180, 100]], p, 4.5);
        sourceBox(ctx, T, p, 180, 245, v.u);
        switchBox(ctx, T, p, 330, 100, v.closed === 'on');
        lamp(ctx, T, p, 720, 245, 40, brightness, 'лампа');
        meter(ctx, T, p, 555, 100, 36, 'A₁', K.fmt(i, 2) + ' А', i > 0 ? p.accent : p.dim);
        meter(ctx, T, p, 555, 390, 36, 'A₂', K.fmt(i, 2) + ' А', i > 0 ? p.accent : p.dim);
        meter(ctx, T, p, 340, 390, 36, 'A₃', K.fmt(i, 2) + ' А', i > 0 ? p.accent : p.dim);
        T.text(ctx, 'R лампы = 10 Ом', 450, 250, { size: 17, color: p.dim });
        T.text(ctx, 'I = U / R', 450, 280, { size: 17, color: p.muted, mono: true });
      }
    },
    {
      id: 'g8-voltage',
      number: 6,
      section: 'Электричество',
      title: 'Измерение напряжения на различных участках электрической цепи',
      goal: 'Научиться измерять напряжение вольтметром и проверить, что сумма напряжений на участках равна общему напряжению.',
      equipment: 'Источник тока, две лампы, вольтметр, провода.',
      formulas: [ohm, seriesVoltage],
      resultFormulaIndex: 1,
      stageTitle: 'Напряжение на участках',
      stageMeta: 'U = U₁ + U₂',
      stageAlt: 'Цепь с двумя лампами и тремя вольтметрами',
      caption: 'Вольтметр включают параллельно тому участку, на котором измеряют напряжение.',
      controlMeta: 'напряжение и участок',
      controlsHint: 'Сопротивления ламп равны 10 Ом и 20 Ом. Меняйте общее напряжение и выбирайте участок измерения.',
      controls: [
        { id: 'u', label: 'Напряжение источника', min: 4, max: 12, step: 0.5, value: 6, unit: 'В', decimals: 1 },
        {
          id: 'where',
          type: 'choice',
          label: 'Измеряем на участке',
          value: 'l1',
          options: [
            { value: 'l1', label: 'Лампа 1' },
            { value: 'l2', label: 'Лампа 2' },
            { value: 'all', label: 'Вся цепь' }
          ]
        }
      ],
      readouts: [
        { label: 'U₁ на лампе 1', get: function (v) { return K.fmt(voltageValues(v).u1, 2) + ' В'; } },
        { label: 'U₂ на лампе 2', get: function (v) { return K.fmt(voltageValues(v).u2, 2) + ' В'; } },
        { label: 'Общее U', get: function (v) { return K.fmt(v.u, 2) + ' В'; } }
      ],
      result: function (v) {
        var r = voltageValues(v);
        var selected = v.where === 'all' ? r.u : (v.where === 'l1' ? r.u1 : r.u2);
        var label = v.where === 'all' ? 'всей цепи' : (v.where === 'l1' ? 'лампе 1' : 'лампе 2');
        return {
          value: K.fmt(selected, 2),
          unit: 'В',
          caption: 'U₁ = ' + K.fmt(r.u1, 2) + ' В; U₂ = ' + K.fmt(r.u2, 2) + ' В; U = ' + K.fmt(r.u, 2) + ' В.',
          conclusion: 'Напряжение на ' + label + ' равно ' + K.fmt(selected, 2) +
            ' В. Общее напряжение U = U₁ + U₂.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var values = voltageValues(v);
        var i = values.i;
        wire(ctx, [[170, 100], [730, 100], [730, 350], [170, 350], [170, 100]], p, 4.5);
        sourceBox(ctx, T, p, 170, 225, v.u);
        lamp(ctx, T, p, 365, 100, 36, clamp(i * i * 10 / 3.6, 0, 1), 'Л₁ · 10 Ом');
        lamp(ctx, T, p, 610, 100, 36, clamp(i * i * 20 / 7.2, 0, 1), 'Л₂ · 20 Ом');
        T.text(ctx, 'I = ' + K.fmt(i, 2) + ' А', 450, 250, { size: 19, color: p.muted, mono: true });
        T.text(ctx, 'последовательное соединение', 450, 286, { size: 16, color: p.dim });
        readoutBox(ctx, T, p, 230, 430, 190, 78, 'U₁', K.fmt(values.u1, 2) + ' В', v.where === 'l1');
        readoutBox(ctx, T, p, 450, 430, 190, 78, 'U₂', K.fmt(values.u2, 2) + ' В', v.where === 'l2');
        readoutBox(ctx, T, p, 670, 430, 190, 78, 'U', K.fmt(values.u, 2) + ' В', v.where === 'all');
      }
    },
    {
      id: 'g8-rheostat',
      number: 7,
      section: 'Электричество',
      title: 'Регулирование силы тока реостатом',
      goal: 'Научиться изменять силу тока в цепи с помощью реостата.',
      equipment: 'Источник тока, лампа, реостат, амперметр, ключ, провода.',
      formulas: [
        {
          name: 'Закон Ома для цепи',
          expr: 'I = U / (Rл + Rр)',
          hint: 'Сопротивление лампы 10 Ом, сопротивление реостата можно менять.'
        },
        {
          name: 'Реостат',
          expr: 'Rр = ρl / S',
          hint: 'Перемещая ползунок, меняют длину включённой части обмотки.'
        }
      ],
      resultFormulaIndex: 0,
      stageTitle: 'Реостат в цепи',
      stageMeta: 'Rл = 10 Ом',
      stageAlt: 'Цепь с реостатом, лампой и амперметром',
      caption: 'При увеличении сопротивления реостата сила тока в цепи уменьшается, а лампа светит слабее.',
      controlMeta: 'меняйте сопротивление',
      controlsHint: 'Передвигайте ползунок реостата и следите за силой тока и яркостью лампы.',
      controls: [
        { id: 'rr', label: 'Сопротивление реостата', min: 0, max: 20, step: 0.5, value: 5, unit: 'Ом', decimals: 1 }
      ],
      readouts: [
        { label: 'Сопротивление реостата', get: function (v) { return K.fmt(v.rr, 1) + ' Ом'; } },
        { label: 'Сопротивление лампы', get: function () { return '10 Ом'; } },
        { label: 'Сила тока', get: function (v) { return K.fmt(rheostatValues(v).i, 2) + ' А'; } }
      ],
      result: function (v) {
        var r = rheostatValues(v);
        return {
          value: K.fmt(r.i, 2),
          unit: 'А',
          caption: 'Rр = ' + K.fmt(v.rr, 1) + ' Ом, Rл = 10 Ом, U = 6 В.',
          conclusion: 'При увеличении сопротивления реостата сила тока уменьшается: ' +
            K.fmt(r.i, 2) + ' А. Реостат позволяет плавно регулировать силу тока.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var values = rheostatValues(v);
        var brightness = clamp(values.i * values.i * 10 / 3.6, 0, 1);
        wire(ctx, [[170, 100], [730, 100], [730, 390], [170, 390], [170, 100]], p, 4.5);
        sourceBox(ctx, T, p, 170, 245, 6);
        rheostat(ctx, T, p, 450, 100, v.rr / 20);
        lamp(ctx, T, p, 730, 245, 40, brightness, 'лампа');
        meter(ctx, T, p, 450, 390, 37, 'A', K.fmt(values.i, 2) + ' А', p.accent);
        T.text(ctx, 'U = 6 В · Rл = 10 Ом', 450, 250, { size: 17, color: p.dim, mono: true });
        T.text(ctx, 'I = ' + K.fmt(values.i, 2) + ' А', 450, 282, { size: 23, color: p.title, mono: true, weight: 600 });
      }
    },
    {
      id: 'g8-resistance',
      number: 8,
      section: 'Электричество',
      title: 'Измерение сопротивления проводника при помощи амперметра и вольтметра',
      goal: 'Научиться вычислять сопротивление проводника по показаниям амперметра и вольтметра.',
      equipment: 'Источник тока, резистор, амперметр, вольтметр, ключ, провода.',
      formulas: [ohm, { name: 'Сопротивление', expr: 'R = U / I', hint: 'Сопротивление равно отношению напряжения к силе тока.' }],
      resultFormulaIndex: 1,
      stageTitle: 'Измерение сопротивления',
      stageMeta: 'R = U / I',
      stageAlt: 'Цепь с резистором, амперметром и вольтметром',
      caption: 'Амперметр включают последовательно, вольтметр — параллельно резистору.',
      controlMeta: 'напряжение и образец',
      controlsHint: 'Меняйте напряжение и выбирайте резистор. Сопротивление должно оставаться неизменным при разных напряжениях.',
      controls: [
        { id: 'u', label: 'Напряжение источника', min: 1, max: 12, step: 0.5, value: 6, unit: 'В', decimals: 1 },
        {
          id: 'sample',
          type: 'choice',
          label: 'Резистор',
          value: 'r1',
          options: [
            { value: 'r1', label: 'Резистор 1' },
            { value: 'r2', label: 'Резистор 2' },
            { value: 'r3', label: 'Резистор 3' }
          ]
        }
      ],
      readouts: [
        { label: 'Напряжение U', get: function (v) { return K.fmt(v.u, 2) + ' В'; } },
        { label: 'Сила тока I', get: function (v) { return K.fmt(resistanceValues(v).i, 2) + ' А'; } },
        { label: 'Сопротивление R', get: function (v) { return K.fmt(resistanceValues(v).r, 1) + ' Ом'; } }
      ],
      result: function (v) {
        var r = resistanceValues(v);
        return {
          value: K.fmt(r.r, 1),
          unit: 'Ом',
          caption: 'U = ' + K.fmt(v.u, 2) + ' В, I = ' + K.fmt(r.i, 2) + ' А.',
          conclusion: 'Сопротивление выбранного резистора — ' + K.fmt(r.r, 1) +
            ' Ом. Оно не зависит от напряжения: R = U / I.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var values = resistanceValues(v);
        wire(ctx, [[170, 100], [730, 100], [730, 370], [170, 370], [170, 100]], p, 4.5);
        wire(ctx, [[340, 100], [340, 245], [408, 245]], p, 3);
        wire(ctx, [[560, 100], [560, 245], [492, 245]], p, 3);
        sourceBox(ctx, T, p, 170, 235, v.u);
        resistor(ctx, T, p, 450, 100, 'R');
        meter(ctx, T, p, 450, 370, 37, 'A', K.fmt(values.i, 2) + ' А', p.accent);
        meter(ctx, T, p, 450, 245, 38, 'V', K.fmt(v.u, 2) + ' В', p.accent);
        T.text(ctx, 'амперметр — последовательно', 450, 420, { size: 15, color: p.dim });
        T.text(ctx, 'вольтметр — параллельно', 450, 448, { size: 15, color: p.dim });
      }
    },
    {
      id: 'g8-power',
      number: 9,
      section: 'Электричество',
      title: 'Измерение мощности и работы тока в электрической лампе',
      goal: 'Научиться вычислять мощность и работу электрического тока по напряжению, силе тока и времени.',
      equipment: 'Источник тока, лампа, амперметр, вольтметр, часы, провода.',
      formulas: [
        { name: 'Мощность тока', expr: 'P = U · I', hint: 'Мощность равна произведению напряжения на силу тока.' },
        { name: 'Работа тока', expr: 'A = U · I · t', hint: 'Работа тока равна мощности, умноженной на время.' }
      ],
      resultFormulaIndex: 1,
      stageTitle: 'Работа лампы',
      stageMeta: 'P = U·I',
      stageAlt: 'Электрическая лампа в цепи с амперметром',
      caption: 'Чем больше напряжение и время работы лампы, тем больше совершаемая током работа.',
      controlMeta: 'напряжение и время',
      controlsHint: 'Меняйте напряжение и время работы лампы. Сопротивление лампы — 10 Ом.',
      controls: [
        { id: 'u', label: 'Напряжение источника', min: 2, max: 12, step: 0.5, value: 6, unit: 'В', decimals: 1 },
        { id: 'time', label: 'Время работы', min: 5, max: 120, step: 5, value: 40, unit: 'с', decimals: 0 }
      ],
      readouts: [
        { label: 'Сила тока', get: function (v) { return K.fmt(powerValues(v).i, 2) + ' А'; } },
        { label: 'Мощность', get: function (v) { return K.fmt(powerValues(v).p, 2) + ' Вт'; } },
        { label: 'Время', get: function (v) { return v.time + ' с'; } }
      ],
      result: function (v) {
        var r = powerValues(v);
        return {
          value: K.fmt(r.a, 1),
          unit: 'Дж',
          caption: 'P = ' + K.fmt(r.p, 2) + ' Вт, t = ' + v.time + ' с.',
          conclusion: 'Мощность лампы равна ' + K.fmt(r.p, 2) + ' Вт, работа тока за ' +
            v.time + ' с — ' + K.fmt(r.a, 1) + ' Дж.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var values = powerValues(v);
        var brightness = clamp(values.p / 14.4, 0, 1);
        wire(ctx, [[170, 100], [730, 100], [730, 380], [170, 380], [170, 100]], p, 4.5);
        sourceBox(ctx, T, p, 170, 240, v.u);
        meter(ctx, T, p, 450, 100, 37, 'A', K.fmt(values.i, 2) + ' А', p.accent);
        lamp(ctx, T, p, 730, 240, 42, brightness, 'лампа');
        T.text(ctx, 'P = U · I = ' + K.fmt(values.p, 2) + ' Вт', 450, 250, { size: 19, color: p.title, mono: true, weight: 600 });
        T.text(ctx, 'A = P · t = ' + K.fmt(values.a, 1) + ' Дж', 450, 286, { size: 19, color: p.accent2, mono: true });
        T.text(ctx, 't = ' + v.time + ' с', 450, 322, { size: 17, color: p.muted, mono: true });
      }
    }
  ];

  function currentFor(v) {
    return v.closed === 'on' ? v.u / 10 : 0;
  }

  function voltageValues(v) {
    var i = v.u / 30;
    return { i: i, u1: i * 10, u2: i * 20, u: v.u };
  }

  function rheostatValues(v) {
    return { i: 6 / (10 + v.rr) };
  }

  function resistanceValues(v) {
    var resistances = { r1: 5, r2: 10, r3: 20 };
    var r = resistances[v.sample];
    return { i: v.u / r, r: r };
  }

  function powerValues(v) {
    var i = v.u / 10;
    var p = v.u * i;
    return { i: i, p: p, a: p * v.time };
  }

  labs.forEach(function (lab) { grade8.labs.push(lab); });
})();
