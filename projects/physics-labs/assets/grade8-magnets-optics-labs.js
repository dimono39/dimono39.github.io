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

  function sourceLabel(ctx, T, p, cx, cy, title, value) {
    T.roundRect(ctx, cx - 68, cy - 42, 136, 84, 16, p.panel2, p.metalDark, 2.2);
    T.text(ctx, title, cx, cy - 12, { size: 16, color: p.muted });
    T.text(ctx, value, cx, cy + 18, { size: 23, color: p.title, weight: 650, mono: true });
  }

  var labs = [
    {
      id: 'g8-electromagnet',
      number: 10,
      section: 'Магнитные явления',
      title: 'Сборка электромагнита и испытание его действия',
      goal: 'Выяснить, как сила тока и число витков катушки влияют на действие электромагнита.',
      equipment: 'Катушка с железным сердечником, источник тока, реостат, ключ, набор скрепок.',
      formulas: [
        {
          name: 'Магнитное действие',
          expr: 'B ~ N · I',
          hint: 'Чем больше витков N и сила тока I, тем сильнее магнитное поле катушки.'
        },
        {
          name: 'Электромагнит',
          expr: 'катушка + сердечник',
          hint: 'Железный сердечник во много раз усиливает магнитное действие катушки с током.'
        }
      ],
      resultFormulaIndex: 0,
      stageTitle: 'Электромагнит',
      stageMeta: 'катушка с сердечником',
      stageAlt: 'Катушка с железным сердечником, притягивающая скрепки',
      caption: 'При увеличении силы тока и числа витков электромагнит притягивает больше скрепок.',
      controlMeta: 'ток и число витков',
      controlsHint: 'Меняйте силу тока и число витков. Железный сердечник находится внутри катушки.',
      controls: [
        { id: 'turns', label: 'Число витков', min: 20, max: 200, step: 10, value: 80, unit: 'витков', decimals: 0 },
        { id: 'current', label: 'Сила тока', min: 0.1, max: 1.5, step: 0.1, value: 0.6, unit: 'А', decimals: 1 }
      ],
      readouts: [
        { label: 'Число витков', get: function (v) { return v.turns + ' витков'; } },
        { label: 'Сила тока', get: function (v) { return K.fmt(v.current, 1) + ' А'; } },
        { label: 'Притянуто скрепок', get: function (v) { return K.fmt(clipCount(v), 0) + ' шт.'; } }
      ],
      result: function (v) {
        return {
          value: K.fmt(clipCount(v), 0),
          unit: 'шт.',
          caption: 'N = ' + v.turns + ' витков, I = ' + K.fmt(v.current, 1) + ' А.',
          conclusion: 'Электромагнит притянул ' + K.fmt(clipCount(v), 0) +
            ' скрепок. Чем больше число витков и сила тока, тем сильнее его магнитное действие.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var count = clipCount(v);
        var coilX = 350;
        var coilW = 260;
        var nailY = 235;
        var loops = 10 + Math.floor(v.turns / 14);
        var loopGap = coilW / loops;
        var glow = ctx.createRadialGradient(470, 290, 20, 470, 290, 290);
        glow.addColorStop(0, 'rgba(102,184,255,0.12)');
        glow.addColorStop(1, 'rgba(102,184,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(100, 70, 740, 390);

        T.roundRect(ctx, 250, nailY - 12, 380, 26, 8, p.metal, p.metalDark, 2);
        ctx.fillStyle = p.metalDark;
        ctx.beginPath();
        ctx.moveTo(630, nailY - 14);
        ctx.lineTo(692, nailY);
        ctx.lineTo(630, nailY + 14);
        ctx.closePath();
        ctx.fill();
        T.roundRect(ctx, 215, nailY - 27, 38, 56, 9, p.metalLight, p.metalDark, 2);

        for (var i = 0; i < loops; i += 1) {
          var cx = coilX + loopGap * (i + 0.5);
          ctx.save();
          ctx.strokeStyle = (i % 2 === 0) ? '#d59a50' : '#b57736';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.ellipse(cx, nailY, 10, 45, -0.1, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        T.text(ctx, 'катушка: ' + v.turns + ' витков', coilX + coilW / 2, 150, { size: 18, color: p.muted, mono: true });
        T.text(ctx, 'железный сердечник', coilX + coilW / 2, 182, { size: 16, color: p.dim });

        ctx.save();
        ctx.strokeStyle = p.metalDark;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(350, nailY - 45);
        ctx.lineTo(350, 385);
        ctx.lineTo(205, 385);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(610, nailY - 45);
        ctx.lineTo(610, 385);
        ctx.lineTo(205, 385);
        ctx.stroke();
        ctx.restore();
        sourceLabel(ctx, T, p, 130, 385, 'I', K.fmt(v.current, 1) + ' А');

        T.text(ctx, 'скрепки: ' + count, 465, 310, { size: 21, color: p.accent2, mono: true, weight: 600 });
        var perRow = 8;
        var columns = Math.min(perRow, Math.max(1, count));
        var startX = 465 - ((columns - 1) * 20) / 2;
        for (var k = 0; k < count; k += 1) {
          var row = Math.floor(k / perRow);
          var col = k % perRow;
          var x = startX + col * 20;
          var y = 334 + row * 27;
          ctx.save();
          ctx.strokeStyle = p.metal;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(x - 6, y - 11, 12, 22, 6);
          ctx.stroke();
          ctx.restore();
        }
        if (!count) {
          T.text(ctx, 'скрепки не притягиваются', 465, 360, { size: 16, color: p.dim });
        }
      }
    },
    {
      id: 'g8-motor',
      number: 11,
      section: 'Магнитные явления',
      title: 'Изучение электрического двигателя постоянного тока (на модели). Измерение КПД электродвигателя',
      goal: 'Понять устройство и действие электродвигателя, определить его КПД при разных нагрузках.',
      equipment: 'Модель электродвигателя постоянного тока, источник тока, динамометр, груз, тахометр.',
      formulas: [
        {
          name: 'Электрическая мощность',
          expr: 'Pэл = U · I',
          hint: 'Мощность, которую двигатель потребляет от источника.'
        },
        {
          name: 'Механическая мощность',
          expr: 'Pмех = M · ω',
          hint: 'M — момент силы на валу, ω — угловая скорость.'
        },
        {
          name: 'КПД двигателя',
          expr: 'η = Pмех / Pэл · 100%',
          hint: 'КПД показывает долю электрической энергии, превращённой в механическую работу.'
        }
      ],
      resultFormulaIndex: 2,
      stageTitle: 'Модель электродвигателя',
      stageMeta: 'U и нагрузка',
      stageAlt: 'Электродвигатель с вращающимся ротором и грузом на валу',
      caption: 'Электродвигатель превращает электрическую энергию в механическую. Часть энергии теряется на нагревание и трение.',
      controlMeta: 'напряжение и нагрузка',
      animate: true,
      controlsHint: 'Меняйте напряжение и нагрузку на валу. При увеличении нагрузки двигатель потребляет больший ток.',
      controls: [
        { id: 'u', label: 'Напряжение источника', min: 4, max: 9, step: 0.5, value: 6, unit: 'В', decimals: 1 },
        { id: 'load', label: 'Нагрузка на валу', min: 10, max: 100, step: 5, value: 40, unit: '%', decimals: 0 }
      ],
      readouts: [
        { label: 'Сила тока', get: function (v) { return K.fmt(motorValues(v).i, 2) + ' А'; } },
        { label: 'Механическая мощность', get: function (v) { return K.fmt(motorValues(v).pMech, 2) + ' Вт'; } },
        { label: 'Частота вращения', get: function (v) { return K.fmt(motorValues(v).rpm, 0) + ' об/мин'; } }
      ],
      result: function (v) {
        var r = motorValues(v);
        return {
          value: K.fmt(r.eta, 1),
          unit: '%',
          caption: 'Pэл = ' + K.fmt(r.pEl, 2) + ' Вт, Pмех = ' + K.fmt(r.pMech, 2) + ' Вт.',
          conclusion: 'КПД электродвигателя — ' + K.fmt(r.eta, 1) +
            ' %. При увеличении нагрузки растёт потребляемый ток, а КПД достигает наибольшего значения при средних нагрузках.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var values = motorValues(v);
        var cx = 405;
        var cy = 250;
        var radius = 98;
        var angle = -time * clamp(values.omega * 0.055, 0.35, 2.2);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(186, 310);
        ctx.lineTo(232, 310);
        ctx.lineTo(232, cy);
        ctx.lineTo(cx - radius - 8, cy);
        ctx.strokeStyle = p.metalDark;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
        sourceLabel(ctx, T, p, 118, 310, 'U', K.fmt(v.u, 1) + ' В');
        T.circle(ctx, cx, cy, radius + 10, p.panel2, p.metalDark, 2.5);
        T.circle(ctx, cx, cy, radius - 8, p.panel, p.metalDark, 2);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        T.line(ctx, -77, 0, 77, 0, p.metalDark, 3);
        T.line(ctx, 0, -77, 0, 77, p.metalDark, 3);
        T.roundRect(ctx, -78, -11, 32, 22, 5, p.accent);
        T.roundRect(ctx, 46, -11, 32, 22, 5, p.accent);
        T.circle(ctx, 0, 0, 13, p.metalLight, p.metalDark, 2);
        ctx.restore();
        T.text(ctx, 'двигатель', cx, cy + radius + 38, { size: 17, color: p.muted });
        T.line(ctx, cx + radius, cy, cx + 226, cy, p.metalDark, 4);
        T.circle(ctx, cx + 244, cy, 34, p.panel2, p.metalDark, 2.5);
        T.circle(ctx, cx + 244, cy, 8, p.metalLight, p.metalDark, 2);
        T.line(ctx, cx + 244, cy + 34, cx + 244, cy + 105, p.metalDark, 2.5);
        T.roundRect(ctx, cx + 216, cy + 105, 56, 46, 8, p.metalDark, p.metalDark, 1);
        T.text(ctx, 'нагрузка', cx + 244, cy + 180, { size: 16, color: p.muted });
        T.text(ctx, v.load + ' %', cx + 244, cy + 204, { size: 18, color: p.title, mono: true });
        T.text(ctx, 'η = ' + K.fmt(values.eta, 1) + ' %', 610, 88, { size: 22, color: p.accent2, mono: true, weight: 600 });
      }
    },
    {
      id: 'g8-lens',
      number: 12,
      section: 'Оптика',
      title: 'Получение изображения при помощи линзы',
      goal: 'Научиться строить изображение предмета в собирающей линзе и определять его свойства.',
      equipment: 'Собирающая линза, экран, линейка, источник света.',
      formulas: [
        {
          name: 'Тонкая линза',
          expr: '1/F = 1/d + 1/f',
          hint: 'F — фокусное расстояние, d — расстояние до предмета, f — до изображения.'
        },
        {
          name: 'Оптическая сила линзы',
          expr: 'D = 1 / F',
          hint: 'D измеряется в диоптриях (дптр), F — в метрах.'
        }
      ],
      resultFormulaIndex: 0,
      stageTitle: 'Ход лучей в линзе',
      stageMeta: 'собирающая линза',
      stageAlt: 'Построение изображения в собирающей линзе',
      caption: 'Луч, параллельный главной оптической оси, после линзы проходит через фокус. Луч, проходящий через оптический центр, не преломляется.',
      controlMeta: 'линза и положение предмета',
      controlsHint: 'Выберите фокусное расстояние и положение предмета. Линза собирающая.',
      controls: [
        {
          id: 'focal',
          type: 'choice',
          label: 'Фокусное расстояние',
          value: 10,
          options: [
            { value: 5, label: 'F = 5 см' },
            { value: 10, label: 'F = 10 см' },
            { value: 15, label: 'F = 15 см' }
          ]
        },
        {
          id: 'position',
          type: 'choice',
          label: 'Положение предмета',
          value: 'far',
          options: [
            { value: 'inside', label: 'Ближе фокуса' },
            { value: 'between', label: 'Между F и 2F' },
            { value: 'far', label: 'Дальше 2F' }
          ]
        }
      ],
      readouts: [
        { label: 'Фокусное расстояние', get: function (v) { return v.focal + ' см'; } },
        { label: 'Расстояние до предмета', get: function (v) { return K.fmt(lensValues(v).d, 1) + ' см'; } },
        { label: 'Увеличение', get: function (v) { return K.fmt(Math.abs(lensValues(v).mag), 1) + '×'; } }
      ],
      result: function (v) {
        var r = lensValues(v);
        return {
          value: K.fmt(Math.abs(r.imageDistance), 1),
          unit: 'см',
          caption: r.type + ', ' + r.orientation + ', ' + r.size + '.',
          conclusion: 'Изображение ' + r.type.toLowerCase() + ', ' + r.orientation.toLowerCase() +
            ' и ' + r.size.toLowerCase() + '. Формула тонкой линзы: 1/F = 1/d + 1/f.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var values = lensValues(v);
        var lensX = 470;
        var axisY = 260;
        var scale = 8;
        var objectHeight = 50;
        var objectX = lensX - values.d * scale;
        var imageX = lensX + values.imageDistance * scale;
        var objectTipY = axisY - objectHeight;
        var imageHeight = values.mag * objectHeight;
        var imageTipY = axisY - imageHeight;
        var rightEdge = 852;

        T.line(ctx, 60, axisY, 868, axisY, p.border, 1.5, [5, 5]);
        T.line(ctx, lensX, 110, lensX, 410, p.metalDark, 3);
        T.arrow(ctx, lensX, 140, lensX, 110, p.metalDark, 2, 10);
        T.arrow(ctx, lensX, 380, lensX, 410, p.metalDark, 2, 10);
        T.text(ctx, 'линза', lensX, 94, { size: 18, color: p.muted });
        ctx.beginPath();
        ctx.arc(lensX, axisY, 5, 0, Math.PI * 2);
        ctx.fillStyle = p.metalDark;
        ctx.fill();

        [-1, 1].forEach(function (side) {
          var fx = lensX + side * v.focal * scale;
          T.circle(ctx, fx, axisY, 5, p.accent, p.accent);
          T.text(ctx, 'F', fx, axisY + 25, { size: 16, color: p.accent, mono: true });
        });

        ctx.save();
        if (values.virtual) {
          ctx.setLineDash([8, 7]);
        }
        T.arrow(ctx, imageX, axisY, imageX, imageTipY, values.virtual ? p.accent : p.accent2, 4, 12);
        ctx.restore();
        T.text(ctx, 'изображение', imageX, axisY + 58, { size: 16, color: values.virtual ? p.accent : p.accent2 });
        T.arrow(ctx, objectX, axisY, objectX, objectTipY, p.woodDark, 4, 12);
        T.text(ctx, 'предмет', objectX, axisY + 58, { size: 16, color: p.muted });

        ctx.save();
        ctx.beginPath();
        ctx.rect(60, 60, W - 120, H - 100);
        ctx.clip();

        T.line(ctx, objectX, objectTipY, lensX, objectTipY, p.accent, 2.2);
        var focusY = axisY;
        var raySlope = (focusY - objectTipY) / (v.focal * scale);
        var yAtRight = objectTipY + raySlope * (rightEdge - lensX);
        T.line(ctx, lensX, objectTipY, rightEdge, yAtRight, p.accent, 2.2);
        if (values.virtual) {
          ctx.save();
          ctx.setLineDash([7, 6]);
          T.line(ctx, lensX, objectTipY, imageX, imageTipY, p.accent, 2);
          ctx.restore();
        }

        T.line(ctx, objectX, objectTipY, lensX, axisY, p.accent2, 2.2);
        var centerSlope = (axisY - objectTipY) / (lensX - objectX);
        T.line(ctx, lensX, axisY, rightEdge, axisY + centerSlope * (rightEdge - lensX), p.accent2, 2.2);
        if (values.virtual) {
          ctx.save();
          ctx.setLineDash([7, 6]);
          T.line(ctx, lensX, axisY, imageX, imageTipY, p.accent2, 2);
          ctx.restore();
        }
        ctx.restore();

        T.text(ctx, '1/F = 1/d + 1/f', 72, 500, { size: 18, color: p.muted, mono: true, align: 'left' });
      }
    }
  ];

  function clipCount(v) {
    return Math.max(0, Math.round(v.turns * v.current * 0.14));
  }

  function motorValues(v) {
    var r = 1.5;
    var k = 0.05;
    var frictionTorque = 0.005;
    var loadTorque = 0.08 * v.load / 100;
    var i = (loadTorque + frictionTorque) / k;
    var emf = v.u - i * r;
    var omega = Math.max(0, emf / k);
    var pEl = v.u * i;
    var pMech = loadTorque * omega;
    return {
      i: i,
      pEl: pEl,
      pMech: pMech,
      eta: pMech / pEl * 100,
      omega: omega,
      rpm: omega * 60 / (2 * Math.PI)
    };
  }

  function lensValues(v) {
    var factor = v.position === 'inside' ? 0.5 : (v.position === 'between' ? 1.5 : 3);
    var d = v.focal * factor;
    var imageDistance = d * v.focal / (d - v.focal);
    var mag = -imageDistance / d;
    var virtual = imageDistance < 0;
    var orientation = virtual ? 'прямое' : 'перевёрнутое';
    var type = virtual ? 'Мнимое' : 'Действительное';
    var size = Math.abs(mag) > 1.01 ? 'увеличенное' : (Math.abs(mag) < 0.99 ? 'уменьшенное' : 'равное');
    return { d: d, imageDistance: imageDistance, mag: mag, virtual: virtual, orientation: orientation, type: type, size: size };
  }

  labs.forEach(function (lab) { grade8.labs.push(lab); });
})();
