(function () {
  'use strict';

  var K = window.LabKit;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function drawSpring(ctx, T, p, x, top, bottom, coils, amplitude, color) {
    var zigTop = top + 8;
    var zigBottom = bottom - 8;
    var step = (zigBottom - zigTop) / coils;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, zigTop);
    for (var i = 0; i < coils; i += 1) {
      var y0 = zigTop + i * step;
      var side = i % 2 === 0 ? -1 : 1;
      ctx.lineTo(x + side * amplitude, y0 + step * 0.25);
      ctx.lineTo(x - side * amplitude, y0 + step * 0.75);
      ctx.lineTo(x, y0 + step);
    }
    ctx.lineTo(x, bottom);
    ctx.strokeStyle = color || p.metal;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function pendulumValues(v) {
    var t = 2 * Math.PI * Math.sqrt(v.length / 9.8);
    return { t: t, freq: 1 / t, lengthPx: 230 * v.length };
  }

  function springValues(v) {
    var t = 2 * Math.PI * Math.sqrt(v.mass / v.stiffness);
    return { t: t, freq: 1 / t };
  }

  function fallValues(v) {
    var t = Math.sqrt(2 * v.height / 9.8);
    var measured = Math.round(t * 100) / 100;
    return { t: t, measured: measured, g: 2 * v.height / (measured * measured), speed: 9.8 * t };
  }

  function accelValues(v) {
    return { s: 0.5 * v.a * v.t * v.t, speed: v.a * v.t };
  }

  var grade9 = {
    title: '9 класс',
    sections: ['Механика', 'Колебания и волны', 'Электромагнитные явления', 'Атом и атомное ядро'],
    labs: [
      {
        id: 'g9-acceleration',
        number: 1,
        section: 'Механика',
        title: 'Исследование равноускоренного движения без начальной скорости',
        goal: 'Проверить, что при равноускоренном движении без начальной скорости путь растёт пропорционально квадрату времени.',
        equipment: 'Шарик, наклонный желоб, секундомер, линейка, штатив.',
        formulas: [
          {
            name: 'Путь при равноускоренном движении',
            expr: 's = v₀t + a·t² / 2',
            hint: 'При v₀ = 0 путь равен a·t²/2.'
          },
          {
            name: 'Скорость',
            expr: 'v = v₀ + a·t',
            hint: 'При v₀ = 0 скорость равна a·t.'
          }
        ],
        resultFormulaIndex: 0,
        stageTitle: 'Движение шарика',
        stageMeta: 'v₀ = 0',
        stageAlt: 'Шарик движется по желобу с равноускоренным движением',
        caption: 'За одинаковые промежутки времени пути относятся как 1 : 3 : 5 : 7, а скорость растёт равномерно.',
        controlMeta: 'ускорение и время',
        controlsHint: 'Меняйте ускорение и время наблюдения. Начальная скорость равна нулю.',
        controls: [
          { id: 'a', label: 'Ускорение', min: 0.5, max: 4, step: 0.5, value: 2, unit: 'м/с²', decimals: 1 },
          { id: 't', label: 'Время движения', min: 1, max: 5, step: 0.5, value: 3, unit: 'с', decimals: 1 }
        ],
        readouts: [
          { label: 'Ускорение', get: function (v) { return K.fmt(v.a, 1) + ' м/с²'; } },
          { label: 'Время', get: function (v) { return K.fmt(v.t, 1) + ' с'; } },
          { label: 'Скорость', get: function (v) { return K.fmt(accelValues(v).speed, 1) + ' м/с'; } }
        ],
        result: function (v) {
          var r = accelValues(v);
          return {
            value: K.fmt(r.s, 2),
            unit: 'м',
            caption: 'v = a·t = ' + K.fmt(r.speed, 1) + ' м/с.',
            conclusion: 'За ' + K.fmt(v.t, 1) + ' с шарик прошёл ' + K.fmt(r.s, 2) +
              ' м. Путь при равноускоренном движении без начальной скорости пропорционален квадрату времени.'
          };
        },
        draw: function (ctx, W, H, v, r, p, time, T) {
          var values = accelValues(v);
          var x0 = 90;
          var x1 = 830;
          var maxS = 50;
          var y = 365;
          var radius = 18;
          function mapX(s) { return x0 + clamp(s, 0, maxS) / maxS * (x1 - x0); }

          T.line(ctx, x0 - 20, y, x1 + 20, y, p.metalDark, 4);
          for (var m = 0; m <= maxS; m += 10) {
            var tx = mapX(m);
            T.line(ctx, tx, y, tx, y + 14, p.metalDark, 2);
            T.text(ctx, String(m), tx, y + 33, { size: 14, color: p.muted, mono: true });
          }
          T.text(ctx, 'м', x1 + 32, y + 33, { size: 14, color: p.muted, mono: true });

          for (var k = 0; k <= Math.floor(v.t + 0.0001); k += 1) {
            var sk = 0.5 * v.a * k * k;
            T.line(ctx, mapX(sk), y - 8, mapX(sk), y + 2, p.muted, 2);
            T.circle(ctx, mapX(sk), y - 28, 4, p.muted);
            if (k > 0 && k <= Math.floor(v.t + 0.0001)) {
              T.text(ctx, k + ' с', mapX(sk), y - 48, { size: 12, color: p.dim, mono: true });
            }
          }

          var x = mapX(values.s);
          T.roundRect(ctx, x - 36, y - 30, 72, 30, 7, p.wood, p.woodDark, 2);
          T.circle(ctx, x - 21, y, 9, p.metalDark);
          T.circle(ctx, x + 21, y, 9, p.metalDark);
          T.circle(ctx, x - 21, y, 4, p.metalLight);
          T.circle(ctx, x + 21, y, 4, p.metalLight);
          T.arrow(ctx, x, y - 84, x + clamp(values.speed * 24, 32, 170), y - 84, p.accent, 3, 12);
          T.text(ctx, 'v', x + clamp(values.speed * 24, 32, 170) + 16, y - 84, { size: 19, color: p.accent, mono: true });
          T.text(ctx, 's = ' + K.fmt(values.s, 2) + ' м', 450, 470, { size: 21, color: p.accent2, mono: true, weight: 600 });
          T.text(ctx, '1 : 3 : 5 : 7', 450, 500, { size: 16, color: p.muted, mono: true });
        }
      },
      {
        id: 'g9-free-fall',
        number: 2,
        section: 'Механика',
        title: 'Измерение ускорения свободного падения',
        goal: 'Определить ускорение свободного падения по времени падения тела с известной высоты.',
        equipment: 'Шарик, вертикальная стойка с линейкой, секундомер, ловушка.',
        formulas: [
          {
            name: 'Высота падения',
            expr: 'h = g·t² / 2',
            hint: 'Начальная скорость шарика равна нулю.'
          },
          {
            name: 'Ускорение свободного падения',
            expr: 'g = 2h / t²',
            hint: 'Время t измеряют секундомером с точностью до 0,01 с.'
          }
        ],
        resultFormulaIndex: 1,
        stageTitle: 'Свободное падение',
        stageMeta: 'таймер и стробоскоп',
        stageAlt: 'Шарик падает с высоты; показаны последовательные положения',
        caption: 'Шарик падает без начальной скорости. За равные интервалы времени перемещения растут, а скорость увеличивается.',
        controlMeta: 'высота падения',
        animate: true,
        controlsHint: 'Выберите высоту. Таймер показывает время падения, по которому можно вычислить g.',
        controls: [
          { id: 'height', label: 'Высота падения', min: 0.5, max: 5, step: 0.1, value: 2, unit: 'м', decimals: 1 }
        ],
        readouts: [
          { label: 'Высота', get: function (v) { return K.fmt(v.height, 1) + ' м'; } },
          { label: 'Время падения', get: function (v) { return K.fmt(fallValues(v).measured, 2) + ' с'; } },
          { label: 'Скорость у земли', get: function (v) { return K.fmt(fallValues(v).speed, 1) + ' м/с'; } }
        ],
        result: function (v) {
          var r = fallValues(v);
          return {
            value: K.fmt(r.g, 2),
            unit: 'м/с²',
            caption: 'h = ' + K.fmt(v.height, 1) + ' м, t = ' + K.fmt(r.measured, 2) + ' с.',
            conclusion: 'По результатам измерения g = 2h/t² ≈ ' + K.fmt(r.g, 2) +
              ' м/с². Небольшое отличие от табличного значения связано с округлением времени.'
          };
        },
        draw: function (ctx, W, H, v, r, p, time, T) {
          var values = fallValues(v);
          var topY = 90;
          var bottomY = 420;
          var ballX = 610;
          var rulerX = 455;
          var frac = (time % values.t) / values.t;
          var fall = frac * frac;

          T.line(ctx, ballX, topY - 20, ballX, bottomY + 20, p.border, 1.5, [5, 6]);
          T.line(ctx, rulerX, topY, rulerX, bottomY, p.metalDark, 3);
          for (var i = 0; i <= 5; i += 1) {
            var y = topY + (bottomY - topY) * i / 5;
            T.line(ctx, rulerX - 14, y, rulerX, y, p.metalDark, 2);
            T.text(ctx, K.fmt(v.height * (5 - i) / 5, 1), rulerX - 20, y, {
              size: 14, color: p.muted, mono: true, align: 'right'
            });
          }
          T.text(ctx, 'м', rulerX, topY - 22, { size: 15, color: p.muted, mono: true });

          for (var k = 0; k <= 4; k += 1) {
            var f = k / 4;
            var gy = topY + f * f * (bottomY - topY);
            ctx.globalAlpha = k === 0 ? 0.28 : 0.18;
            T.circle(ctx, ballX, gy, 18, p.accent, null);
            ctx.globalAlpha = 1;
          }

          T.line(ctx, rulerX - 190, bottomY, 760, bottomY, p.woodDark, 5);
          T.circle(ctx, ballX, topY + fall * (bottomY - topY), 19, p.accent, p.metalDark, 2.5);
          T.text(ctx, 't = ' + K.fmt(values.measured, 2) + ' с', ballX + 40, topY - 26, {
            size: 23, color: p.title, mono: true, weight: 600, align: 'left'
          });
          T.text(ctx, 'h = ' + K.fmt(v.height, 1) + ' м', ballX + 40, topY + 4, {
            size: 17, color: p.muted, mono: true, align: 'left'
          });
          T.text(ctx, 'стробоскопические положения', rulerX, 466, { size: 16, color: p.dim });
        }
      },
      {
        id: 'g9-pendulum',
        number: 3,
        section: 'Колебания и волны',
        title: 'Исследование зависимости периода и частоты свободных колебаний нитяного маятника от его длины',
        goal: 'Выяснить, как период и частота колебаний нитяного маятника зависят от длины нити.',
        equipment: 'Штатив, нить, груз, секундомер, линейка.',
        formulas: [
          {
            name: 'Период нитяного маятника',
            expr: 'T = 2π√(L / g)',
            hint: 'Для малых колебаний период не зависит от массы груза и амплитуды.'
          },
          {
            name: 'Частота',
            expr: 'ν = 1 / T',
            hint: 'Частота показывает число колебаний за 1 секунду.'
          }
        ],
        resultFormulaIndex: 0,
        stageTitle: 'Нитяной маятник',
        stageMeta: 'колебания',
        stageAlt: 'Нитяной маятник совершает колебания',
        caption: 'Чем длиннее нить, тем больше период колебаний. Частота при этом уменьшается.',
        controlMeta: 'длина нити',
        animate: true,
        controlsHint: 'Меняйте длину нити. Масса груза и амплитуда колебаний остаются неизменными.',
        controls: [
          { id: 'length', label: 'Длина нити', min: 0.2, max: 1.5, step: 0.05, value: 1, unit: 'м', decimals: 2 }
        ],
        readouts: [
          { label: 'Длина нити', get: function (v) { return K.fmt(v.length, 2) + ' м'; } },
          { label: 'Период', get: function (v) { return K.fmt(pendulumValues(v).t, 2) + ' с'; } },
          { label: 'Частота', get: function (v) { return K.fmt(pendulumValues(v).freq, 2) + ' Гц'; } }
        ],
        result: function (v) {
          var r = pendulumValues(v);
          return {
            value: K.fmt(r.t, 2),
            unit: 'с',
            caption: 'ν = ' + K.fmt(r.freq, 2) + ' Гц при длине нити ' + K.fmt(v.length, 2) + ' м.',
            conclusion: 'Период колебаний равен ' + K.fmt(r.t, 2) +
              ' с, частота — ' + K.fmt(r.freq, 2) + ' Гц. При увеличении длины нити период растёт.'
          };
        },
        draw: function (ctx, W, H, v, r, p, time, T) {
          var values = pendulumValues(v);
          var pivotX = 450;
          var pivotY = 95;
          var len = values.lengthPx;
          var theta = 0.31 * Math.cos(2 * Math.PI * time / values.t);
          var bobX = pivotX + len * Math.sin(theta);
          var bobY = pivotY + len * Math.cos(theta);

          T.line(ctx, pivotX - 150, 76, pivotX + 150, 76, p.metalDark, 6);
          T.line(ctx, pivotX - 95, 95, pivotX + 95, 95, p.metalDark, 4);
          T.line(ctx, pivotX, 95, pivotX, pivotY + len, p.border, 1.3, [5, 7]);

          var extreme = 0.31 * len;
          ctx.globalAlpha = 0.12;
          T.circle(ctx, pivotX - Math.sin(0.31) * len, pivotY + Math.cos(0.31) * len, 21, p.accent);
          T.circle(ctx, pivotX + Math.sin(0.31) * len, pivotY + Math.cos(0.31) * len, 21, p.accent);
          ctx.globalAlpha = 1;

          T.line(ctx, pivotX, pivotY, bobX, bobY, p.metalDark, 2.6);
          T.circle(ctx, pivotX, pivotY, 7, p.metalLight, p.metalDark, 2);
          var bobGradient = ctx.createRadialGradient(bobX - 7, bobY - 7, 3, bobX, bobY, 22);
          bobGradient.addColorStop(0, p.panRim);
          bobGradient.addColorStop(1, p.metal);
          T.circle(ctx, bobX, bobY, 21, bobGradient, p.metalDark, 2.5);
          T.text(ctx, 'L = ' + K.fmt(v.length, 2) + ' м', pivotX + 150, 170, { size: 20, color: p.title, mono: true, align: 'left' });
          T.text(ctx, 'T = ' + K.fmt(values.t, 2) + ' с', pivotX + 150, 202, { size: 23, color: p.accent2, mono: true, weight: 600, align: 'left' });
          T.text(ctx, 'ν = ' + K.fmt(values.freq, 2) + ' Гц', pivotX + 150, 234, { size: 16, color: p.muted, mono: true, align: 'left' });
          T.text(ctx, 'g = 9,8 м/с²', 180, 480, { size: 16, color: p.dim, mono: true });
        }
      },
      {
        id: 'g9-spring',
        number: 4,
        section: 'Колебания и волны',
        title: 'Изучение зависимости периода колебаний пружинного маятника от параметров колебательной системы',
        goal: 'Выяснить, как период колебаний пружинного маятника зависит от массы груза и жёсткости пружины.',
        equipment: 'Штатив, пружина, набор грузов, секундомер, линейка.',
        formulas: [
          {
            name: 'Период пружинного маятника',
            expr: 'T = 2π√(m / k)',
            hint: 'Чем больше масса и меньше жёсткость, тем больше период.'
          },
          {
            name: 'Частота',
            expr: 'ν = 1 / T',
            hint: 'Частота измеряется в герцах (Гц).'
          }
        ],
        resultFormulaIndex: 0,
        stageTitle: 'Пружинный маятник',
        stageMeta: 'колебания',
        stageAlt: 'Груз колеблется на пружине',
        caption: 'Груз на пружине совершает свободные колебания. Период зависит от массы груза и жёсткости пружины.',
        controlMeta: 'масса и жёсткость',
        animate: true,
        controlsHint: 'Меняйте массу груза и жёсткость пружины. Амплитуда колебаний остаётся неизменной.',
        controls: [
          { id: 'mass', label: 'Масса груза', min: 0.1, max: 1, step: 0.05, value: 0.3, unit: 'кг', decimals: 2 },
          { id: 'stiffness', label: 'Жёсткость пружины', min: 20, max: 80, step: 5, value: 40, unit: 'Н/м', decimals: 0 }
        ],
        readouts: [
          { label: 'Масса груза', get: function (v) { return K.fmt(v.mass, 2) + ' кг'; } },
          { label: 'Жёсткость пружины', get: function (v) { return v.stiffness + ' Н/м'; } },
          { label: 'Частота', get: function (v) { return K.fmt(springValues(v).freq, 2) + ' Гц'; } }
        ],
        result: function (v) {
          var r = springValues(v);
          return {
            value: K.fmt(r.t, 2),
            unit: 'с',
            caption: 'ν = ' + K.fmt(r.freq, 2) + ' Гц при m = ' + K.fmt(v.mass, 2) + ' кг и k = ' + v.stiffness + ' Н/м.',
            conclusion: 'Период равен ' + K.fmt(r.t, 2) + ' с, частота — ' + K.fmt(r.freq, 2) +
              ' Гц. Увеличение массы увеличивает период, а увеличение жёсткости — уменьшает.'
          };
        },
        draw: function (ctx, W, H, v, r, p, time, T) {
          var values = springValues(v);
          var pivotX = 450;
          var topY = 75;
          var equilibrium = 350;
          var amplitude = 32;
          var centerY = equilibrium + amplitude * Math.cos(2 * Math.PI * time / values.t);
          var massHalf = 30;

          T.line(ctx, pivotX - 140, topY - 15, pivotX + 140, topY - 15, p.metalDark, 6);
          T.line(ctx, pivotX - 80, topY, pivotX + 80, topY, p.metalDark, 4);
          drawSpring(ctx, T, p, pivotX, topY + 4, centerY - massHalf + 8, 13, 19, p.metal);

          ctx.save();
          ctx.strokeStyle = p.muted;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 7]);
          ctx.beginPath();
          ctx.moveTo(pivotX - 130, equilibrium);
          ctx.lineTo(pivotX + 180, equilibrium);
          ctx.stroke();
          ctx.restore();
          T.text(ctx, 'положение равновесия', pivotX + 186, equilibrium - 15, { size: 14, color: p.dim, align: 'left' });

          var gradient = ctx.createLinearGradient(pivotX - 50, centerY - massHalf, pivotX + 50, centerY + massHalf);
          gradient.addColorStop(0, p.metalLight);
          gradient.addColorStop(1, p.metal);
          T.roundRect(ctx, pivotX - 46, centerY - massHalf, 92, 60, 12, gradient, p.metalDark, 2.5);
          T.text(ctx, K.fmt(v.mass, 2) + ' кг', pivotX, centerY, { size: 21, color: p.title, mono: true, weight: 600 });
          T.text(ctx, 'T = ' + K.fmt(values.t, 2) + ' с', pivotX + 186, 140, { size: 23, color: p.accent2, mono: true, weight: 600, align: 'left' });
          T.text(ctx, 'ν = ' + K.fmt(values.freq, 2) + ' Гц', pivotX + 186, 172, { size: 16, color: p.muted, mono: true, align: 'left' });
          T.text(ctx, 'k = ' + v.stiffness + ' Н/м', pivotX - 186, 140, { size: 18, color: p.title, mono: true, align: 'right' });
          T.text(ctx, 'm = ' + K.fmt(v.mass, 2) + ' кг', pivotX - 186, 172, { size: 16, color: p.muted, mono: true, align: 'right' });
        }
      }
    ]
  };

  window.GradeLabsData = window.GradeLabsData || {};
  window.GradeLabsData[9] = grade9;
})();
