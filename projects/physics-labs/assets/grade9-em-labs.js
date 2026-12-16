(function () {
  'use strict';

  var K = window.LabKit;
  var grade9 = window.GradeLabsData && window.GradeLabsData[9];
  if (!grade9) {
    return;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function wavelengthColor(nm) {
    if (nm < 440) return '#653cff';
    if (nm < 490) return '#2d6cff';
    if (nm < 510) return '#00b7d8';
    if (nm < 570) return '#3ddb7c';
    if (nm < 590) return '#f2e64d';
    if (nm < 620) return '#ffa33b';
    if (nm < 700) return '#ff5a3c';
    return '#b91b3d';
  }

  var spectra = {
    continuous: {
      name: 'Раскалённое тело',
      type: 'непрерывный',
      typeLower: 'непрерывный',
      count: null,
      lines: []
    },
    hydrogen: {
      name: 'Водород',
      type: 'линейчатый',
      typeLower: 'линейчатый',
      count: 4,
      lines: [410, 434, 486, 656]
    },
    sodium: {
      name: 'Натрий',
      type: 'линейчатый',
      typeLower: 'линейчатый',
      count: 2,
      lines: [589, 590]
    },
    neon: {
      name: 'Неон',
      type: 'линейчатый',
      typeLower: 'линейчатый',
      count: 7,
      lines: [540, 585, 614, 640, 660, 703, 724]
    }
  };

  var places = {
    room: { name: 'В классе', rate: 0.12 },
    street: { name: 'На улице', rate: 0.10 },
    wall: { name: 'У гранитной стены', rate: 0.18 }
  };

  var particles = {
    electron: {
      label: 'электрон',
      title: 'Электрон',
      charge: '−e',
      mass: '1/1836 а.е.м.',
      curvature: 'сильное',
      color: '#7cc8ff',
      radius: 140,
      span: 1.15,
      width: 2.4,
      down: true
    },
    proton: {
      label: 'протон',
      title: 'Протон',
      charge: '+e',
      mass: '1 а.е.м.',
      curvature: 'слабое',
      color: '#ffb25b',
      radius: 380,
      span: 0.85,
      width: 4,
      down: false
    },
    alpha: {
      label: 'α-частица',
      title: 'Альфа-частица',
      charge: '+2e',
      mass: '4 а.е.м.',
      curvature: 'очень слабое',
      color: '#ff8d9c',
      radius: 660,
      span: 0.45,
      width: 6.5,
      down: false
    }
  };

  function inductionValues(v) {
    return { emf: 0.015 * v.turns * v.speed };
  }

  function drawGalvanometer(ctx, T, p, cx, cy, radius, angle) {
    T.circle(ctx, cx, cy, radius, p.panel2, p.metalDark, 2.5);
    ctx.save();
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 12, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.restore();
    T.circle(ctx, cx, cy, 7, p.metalDark);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    T.line(ctx, 0, 0, 0, -radius + 16, p.accent, 3.2);
    ctx.restore();
    T.text(ctx, 'гальванометр', cx, cy + radius + 22, { size: 15, color: p.muted });
  }

  function drawTrack(ctx, T, p, startX, startY, radius, down, span, color, width) {
    ctx.save();
    ctx.beginPath();
    if (down) {
      ctx.arc(startX, startY + radius, radius, -Math.PI / 2, -Math.PI / 2 + span, false);
    } else {
      ctx.arc(startX, startY - radius, radius, Math.PI / 2, Math.PI / 2 - span, true);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  var labs = [
    {
      id: 'g9-induction',
      number: 5,
      section: 'Электромагнитные явления',
      title: 'Изучение явления электромагнитной индукции',
      goal: 'Понаблюдать возникновение индукционного тока при движении магнита относительно катушки.',
      equipment: 'Катушка, постоянный магнит, гальванометр, провода.',
      formulas: [
        {
          name: 'ЭДС индукции',
          expr: 'ε = −N · ΔΦ / Δt',
          hint: 'ЭДС индукции пропорциональна скорости изменения магнитного потока.'
        },
        {
          name: 'Зависимость от движения',
          expr: 'ε ~ N · v',
          hint: 'При большей скорости магнита и большем числе витков ЭДС больше.'
        }
      ],
      resultFormulaIndex: 1,
      stageTitle: 'Индукционный ток',
      stageMeta: 'магнит и катушка',
      stageAlt: 'Магнит движется около катушки, стрелка гальванометра отклоняется',
      caption: 'При движении магнита магнитный поток через катушку меняется, и в ней возникает индукционный ток.',
      controlMeta: 'скорость и витки',
      animate: true,
      controlsHint: 'Меняйте скорость движения магнита и число витков катушки. Стрелка гальванометра отклоняется при изменении магнитного потока.',
      controls: [
        { id: 'speed', label: 'Скорость магнита', min: 0.2, max: 2, step: 0.1, value: 1, unit: 'отн. ед.', decimals: 1 },
        { id: 'turns', label: 'Число витков', min: 50, max: 200, step: 10, value: 100, unit: 'витков', decimals: 0 }
      ],
      readouts: [
        { label: 'Скорость магнита', get: function (v) { return K.fmt(v.speed, 1) + ' отн. ед.'; } },
        { label: 'Число витков', get: function (v) { return v.turns + ' витков'; } },
        { label: 'ЭДС индукции', get: function (v) { return K.fmt(inductionValues(v).emf, 1) + ' мВ'; } }
      ],
      result: function (v) {
        var r = inductionValues(v);
        return {
          value: K.fmt(r.emf, 1),
          unit: 'мВ',
          caption: 'N = ' + v.turns + ' витков, v = ' + K.fmt(v.speed, 1) + ' отн. ед.',
          conclusion: 'ЭДС индукции возникает только при изменении магнитного потока. Она равна ' +
            K.fmt(r.emf, 1) + ' мВ и растёт с увеличением скорости магнита и числа витков.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var values = inductionValues(v);
        var phase = time * v.speed * 1.8;
        var magnetX = 340 + 170 * (0.5 - 0.5 * Math.cos(phase));
        var coilX = 520;
        var coilY = 260;
        var needle = 0.82 * Math.sin(phase) * clamp(v.speed / 1.5, 0.25, 1);

        T.roundRect(ctx, 90, 155, 225, 48, 15, p.panel2, p.border, 1.5);
        T.text(ctx, 'постоянный магнит', 202, 179, { size: 16, color: p.muted });

        for (var i = 0; i < 8; i += 1) {
          ctx.save();
          ctx.strokeStyle = i % 2 === 0 ? '#d59a50' : '#b57736';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.ellipse(coilX + (i - 3.5) * 12, coilY, 14, 58, -0.08, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        T.text(ctx, 'катушка', coilX + 45, 155, { size: 16, color: p.muted });
        T.text(ctx, v.turns + ' витков', coilX + 45, 180, { size: 16, color: p.dim, mono: true });

        T.roundRect(ctx, magnetX - 85, coilY - 34, 85, 68, 10, '#d65c5c', '#9f3035', 2);
        T.roundRect(ctx, magnetX, coilY - 34, 85, 68, 10, '#5b8fd9', '#2e5a9a', 2);
        T.text(ctx, 'S', magnetX - 43, coilY, { size: 26, color: '#fff', weight: 700 });
        T.text(ctx, 'N', magnetX + 43, coilY, { size: 26, color: '#fff', weight: 700 });
        T.arrow(ctx, magnetX - 150, coilY, magnetX - 100, coilY, p.accent, 3, 12);

        ctx.save();
        ctx.strokeStyle = p.metalDark;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(coilX - 60, coilY + 60);
        ctx.lineTo(coilX - 120, 390);
        ctx.lineTo(695, 390);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(coilX + 80, coilY + 55);
        ctx.lineTo(coilX + 140, 340);
        ctx.lineTo(695, 340);
        ctx.stroke();
        ctx.restore();

        drawGalvanometer(ctx, T, p, 700, 392, 62, needle);
        T.text(ctx, 'N = ' + v.turns + ' · v = ' + K.fmt(v.speed, 1), 450, 96, {
          size: 18, color: p.dim, mono: true
        });
        T.text(ctx, 'ε = ' + K.fmt(values.emf, 1) + ' мВ', 450, 130, {
          size: 23, color: p.accent2, mono: true, weight: 600
        });
        T.text(ctx, 'магнит движется → поток меняется → возникает ток', 450, 503, {
          size: 17, color: p.muted
        });
      }
    },
    {
      id: 'g9-spectra',
      number: 6,
      section: 'Электромагнитные явления',
      title: 'Наблюдение сплошного и линейчатого спектров',
      goal: 'Сравнить сплошной и линейчатый спектры и научиться определять тип спектра по его виду.',
      equipment: 'Спектроскоп, раскалённое тело, газоразрядные трубки с водородом, натрием и неоном.',
      formulas: [
        {
          name: 'Длина волны',
          expr: 'λ = c / ν',
          hint: 'c — скорость света в вакууме, ν — частота.'
        },
        {
          name: 'Спектральный анализ',
          expr: 'набор линий → вещество',
          hint: 'По набору спектральных линий можно определить вещество.'
        }
      ],
      resultFormulaIndex: 0,
      stageTitle: 'Спектр',
      stageMeta: 'наблюдение',
      stageAlt: 'Полоса спектра с линиями или непрерывным переходом цветов',
      caption: 'Сплошной спектр дают раскалённые тела, линейчатый — раскалённые разреженные газы.',
      controlMeta: 'выберите источник',
      controlsHint: 'Выбирайте источник света и следите за видом спектра. Линии линейчатого спектра соответствуют определённым длинам волн.',
      controls: [
        {
          id: 'source',
          type: 'choice',
          label: 'Источник',
          value: 'continuous',
          options: [
            { value: 'continuous', label: 'Раскалённое тело' },
            { value: 'hydrogen', label: 'Водород' },
            { value: 'sodium', label: 'Натрий' },
            { value: 'neon', label: 'Неон' }
          ]
        }
      ],
      readouts: [
        { label: 'Источник', get: function (v) { return spectra[v.source].name; } },
        { label: 'Тип спектра', get: function (v) { return spectra[v.source].type; } },
        { label: 'Линий', get: function (v) { var n = spectra[v.source].count; return n === null ? '—' : String(n); } }
      ],
      result: function (v) {
        var s = spectra[v.source];
        return {
          value: s.type,
          word: true,
          caption: 'Спектр источника: ' + s.name + '.',
          conclusion: s.count === null
            ? 'Наблюдается сплошной спектр: представлены все длины волн. Такой спектр дают раскалённые тела.'
            : 'Наблюдается линейчатый спектр: видны отдельные линии. По набору линий можно определить вещество.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var s = spectra[v.source];
        var bandX = 120;
        var bandW = 660;
        var bandY = 235;
        var bandH = 100;
        var top = bandY;
        var bottom = bandY + bandH;

        T.text(ctx, s.name, 450, 150, { size: 26, color: p.title, weight: 650 });
        T.text(ctx, s.type + ' спектр', 450, 186, { size: 18, color: p.accent2, mono: true });
        T.roundRect(ctx, bandX - 10, top - 10, bandW + 20, bandH + 62, 18, p.panel2, p.border, 1.5);

        if (s.count === null) {
          var gradient = ctx.createLinearGradient(bandX, 0, bandX + bandW, 0);
          gradient.addColorStop(0, '#653cff');
          gradient.addColorStop(0.14, '#2d6cff');
          gradient.addColorStop(0.28, '#00b7d8');
          gradient.addColorStop(0.43, '#3ddb7c');
          gradient.addColorStop(0.56, '#f2e64d');
          gradient.addColorStop(0.7, '#ffa33b');
          gradient.addColorStop(0.84, '#ff5a3c');
          gradient.addColorStop(1, '#b91b3d');
          ctx.fillStyle = gradient;
          ctx.fillRect(bandX, top, bandW, bandH);
        } else {
          ctx.fillStyle = '#050b13';
          ctx.fillRect(bandX, top, bandW, bandH);
          s.lines.forEach(function (nm) {
            var x = bandX + (nm - 380) / 400 * bandW;
            ctx.save();
            ctx.shadowColor = wavelengthColor(nm);
            ctx.shadowBlur = 16;
            ctx.fillStyle = wavelengthColor(nm);
            ctx.fillRect(x - 2, top, 4, bandH);
            ctx.restore();
          });
        }
        T.line(ctx, bandX, top, bandX + bandW, top, p.glassStroke, 1.5);
        T.line(ctx, bandX, bottom, bandX + bandW, bottom, p.glassStroke, 1.5);

        [400, 500, 600, 700].forEach(function (nm) {
          var x = bandX + (nm - 380) / 400 * bandW;
          T.line(ctx, x, bottom + 6, x, bottom + 18, p.muted, 2);
          T.text(ctx, nm + ' нм', x, bottom + 37, { size: 14, color: p.muted, mono: true });
        });
        T.text(ctx, 'видимый диапазон', 450, 412, { size: 16, color: p.dim });
      }
    },
    {
      id: 'g9-dosimeter',
      number: 7,
      section: 'Атом и атомное ядро',
      title: 'Измерение естественного радиационного фона дозиметром',
      goal: 'Научиться пользоваться дозиметром и сравнивать мощность дозы в разных местах.',
      equipment: 'Дозиметр, часы.',
      formulas: [
        {
          name: 'Мощность дозы',
          expr: 'D = ΔD / Δt',
          hint: 'D — мощность дозы, ΔD — поглощённая доза за время Δt.'
        },
        {
          name: 'Естественный фон',
          expr: '≈ 0,1–0,2 мкЗв/ч',
          hint: 'Естественный радиационный фон существует всегда.'
        }
      ],
      resultFormulaIndex: 0,
      stageTitle: 'Дозиметр',
      stageMeta: 'естественный фон',
      stageAlt: 'Дозиметр измеряет мощность дозы в выбранной точке',
      caption: 'Дозиметр измеряет мощность дозы ионизирующего излучения. Естественный радиационный фон невелик.',
      controlMeta: 'место измерения',
      animate: true,
      controlsHint: 'Выберите точку измерения. Прибор регистрирует мощность дозы естественного радиационного фона.',
      controls: [
        {
          id: 'place',
          type: 'choice',
          label: 'Место измерения',
          value: 'room',
          options: [
            { value: 'room', label: 'В классе' },
            { value: 'street', label: 'На улице' },
            { value: 'wall', label: 'У гранитной стены' }
          ]
        }
      ],
      readouts: [
        { label: 'Место', get: function (v) { return places[v.place].name; } },
        { label: 'Мощность дозы', get: function (v) { return K.fmt(places[v.place].rate, 2) + ' мкЗв/ч'; } },
        { label: 'Эквивалент за год', get: function (v) { return K.fmt(places[v.place].rate * 8.76, 2) + ' мЗв/год'; } }
      ],
      result: function (v) {
        var place = places[v.place];
        return {
          value: K.fmt(place.rate, 2),
          unit: 'мкЗв/ч',
          caption: 'Точка измерения: ' + place.name + '.',
          conclusion: 'Мощность дозы в выбранной точке — ' + K.fmt(place.rate, 2) +
            ' мкЗв/ч. Это значение естественного радиационного фона.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var place = places[v.place];
        var bodyX = 250;
        var bodyY = 135;
        var bodyW = 400;
        var bodyH = 285;

        var glow = ctx.createRadialGradient(450, 260, 30, 450, 260, 340);
        glow.addColorStop(0, 'rgba(86, 211, 166, 0.13)');
        glow.addColorStop(1, 'rgba(86, 211, 166, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(70, 60, 760, 420);

        for (var i = 0; i < 12; i += 1) {
          var angle = i * 1.7 + time * 0.22 * (i % 3 + 1);
          var px = 450 + Math.sin(angle + i) * (170 + (i % 4) * 44);
          var py = 260 + Math.cos(angle * 1.3 + i) * (120 + (i % 3) * 34);
          ctx.globalAlpha = 0.16 + (i % 3) * 0.07;
          T.circle(ctx, px, py, 3 + (i % 2), p.accent2);
          ctx.globalAlpha = 1;
        }

        T.text(ctx, place.name, 450, 88, { size: 27, color: p.title, weight: 650 });
        T.roundRect(ctx, bodyX, bodyY, bodyW, bodyH, 28, p.panel2, p.metalDark, 3);
        T.roundRect(ctx, bodyX + 42, bodyY + 35, bodyW - 84, 112, 15, '#04131c', p.metalDark, 2);
        T.text(ctx, K.fmt(place.rate, 2), bodyX + bodyW / 2, bodyY + 86, {
          size: 42, color: '#66e0b2', mono: true, weight: 650
        });
        T.text(ctx, 'мкЗв/ч', bodyX + bodyW / 2, bodyY + 126, { size: 16, color: '#8fb7c6', mono: true });

        ctx.save();
        ctx.translate(bodyX + 84, bodyY + 214);
        for (var blade = 0; blade < 3; blade += 1) {
          ctx.save();
          ctx.rotate(blade * Math.PI * 2 / 3);
          ctx.beginPath();
          ctx.moveTo(0, -14);
          ctx.arc(0, 0, 40, -Math.PI / 2 - 0.46, -Math.PI / 2 + 0.46);
          ctx.closePath();
          ctx.fillStyle = p.accent2;
          ctx.fill();
          ctx.restore();
        }
        T.circle(ctx, 0, 0, 12, '#04131c');
        T.circle(ctx, 0, 0, 5, p.accent2);
        ctx.restore();

        T.text(ctx, 'дозиметр', bodyX + bodyW - 100, bodyY + 218, { size: 18, color: p.muted });
        T.text(ctx, 'естественный фон', bodyX + bodyW - 100, bodyY + 246, { size: 15, color: p.dim });
        T.circle(ctx, bodyX + bodyW - 100, bodyY + 289, 11, p.accent2);
        T.text(ctx, 'за год: ' + K.fmt(place.rate * 8.76, 2) + ' мЗв', 450, 470, {
          size: 18, color: p.muted, mono: true
        });
      }
    },
    {
      id: 'g9-tracks',
      number: 8,
      section: 'Атом и атомное ядро',
      title: 'Изучение треков заряженных частиц по готовым фотографиям',
      goal: 'Научиться определять свойства частицы по форме её трека в магнитном поле.',
      equipment: 'Фотография треков частиц в камере, таблица зарядов и масс частиц.',
      formulas: [
        {
          name: 'Сила Лоренца',
          expr: 'F = |q| · v · B · sin α',
          hint: 'На движущуюся заряженную частицу в магнитном поле действует сила Лоренца.'
        },
        {
          name: 'Радиус траектории',
          expr: 'R = m · v / (|q| · B)',
          hint: 'Чем больше масса и скорость и меньше заряд, тем больше радиус трека.'
        }
      ],
      resultFormulaIndex: 1,
      stageTitle: 'Камера в магнитном поле',
      stageMeta: 'треки частиц',
      stageAlt: 'Треки заряженных частиц в магнитном поле; частицы искривляются по-разному',
      caption: 'В магнитном поле, направленном от наблюдателя, электрон и положительные частицы отклоняются в разные стороны.',
      controlMeta: 'частица и поле',
      controlsHint: 'Выбирайте частицу и индукцию магнитного поля. Магнитное поле направлено от наблюдателя (за плоскость рисунка).',
      controls: [
        {
          id: 'particle',
          type: 'choice',
          label: 'Частица',
          value: 'electron',
          options: [
            { value: 'electron', label: 'Электрон' },
            { value: 'proton', label: 'Протон' },
            { value: 'alpha', label: 'Альфа-частица' }
          ]
        },
        { id: 'b', label: 'Индукция магнитного поля', min: 0.5, max: 2, step: 0.1, value: 1, unit: 'Тл', decimals: 1 }
      ],
      readouts: [
        { label: 'Заряд', get: function (v) { return particles[v.particle].charge; } },
        { label: 'Масса', get: function (v) { return particles[v.particle].mass; } },
        { label: 'Искривление трека', get: function (v) { return particles[v.particle].curvature; } }
      ],
      result: function (v) {
        var particle = particles[v.particle];
        return {
          value: particle.label,
          word: true,
          caption: 'Заряд ' + particle.charge + ', масса ' + particle.mass,
          conclusion: 'Трек соответствует частице «' + particle.title +
            '». Направление искривления зависит от знака заряда, а радиус — от массы, заряда и индукции поля.'
        };
      },
      draw: function (ctx, W, H, v, r, p, time, T) {
        var particle = particles[v.particle];
        var chamberX = 110;
        var chamberY = 75;
        var chamberW = 680;
        var chamberH = 380;

        T.roundRect(ctx, chamberX, chamberY, chamberW, chamberH, 24, '#07121e', p.glassStroke, 2.5);
        T.text(ctx, 'магнитное поле B = ' + K.fmt(v.b, 1) + ' Тл', 180, 60, {
          size: 17, color: p.muted, mono: true, align: 'left'
        });
        ctx.save();
        ctx.globalAlpha = 0.32;
        for (var gx = 0; gx < 9; gx += 1) {
          for (var gy = 0; gy < 5; gy += 1) {
            var x = 155 + gx * 75;
            var y = 120 + gy * 75;
            T.line(ctx, x - 5, y - 5, x + 5, y + 5, '#52748f', 1.5);
            T.line(ctx, x - 5, y + 5, x + 5, y - 5, '#52748f', 1.5);
          }
        }
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.rect(chamberX + 8, chamberY + 8, chamberW - 16, chamberH - 16);
        ctx.clip();

        T.text(ctx, 'фото треков', chamberX + 26, chamberY + 30, {
          size: 16, color: '#7da0b8', mono: true, align: 'left'
        });
        ctx.globalAlpha = 0.18;
        drawTrack(ctx, T, p, 630, 340, 150, true, 0.8, '#8ac6ff', 2);
        drawTrack(ctx, T, p, 470, 410, 190, false, 0.55, '#8ac6ff', 2);
        drawTrack(ctx, T, p, 230, 190, 125, true, 0.55, '#8ac6ff', 2);
        ctx.globalAlpha = 1;

        var radius = particle.radius / v.b;
        var startX = 165;
        var startY = 350;
        drawTrack(ctx, T, p, startX, startY, radius, particle.down, particle.span, particle.color, particle.width);
        T.text(ctx, particle.title, startX + 22, startY + 62, { size: 19, color: particle.color, align: 'left', weight: 600 });
        var pathAngle = particle.down ? -Math.PI / 2 + 0.05 : Math.PI / 2 - 0.05;
        var arrowX = startX + radius * Math.cos(pathAngle);
        var arrowY = startY + (particle.down ? radius : -radius) + radius * Math.sin(pathAngle);
        T.arrow(ctx, arrowX, arrowY, arrowX + 22, arrowY - (particle.down ? 2 : 2), particle.color, 3, 10);
        ctx.restore();

        T.text(ctx, 'B направлено от наблюдателя (×)', 765, 488, { size: 15, color: p.muted, align: 'right' });
      }
    }
  ];

  labs.forEach(function (lab) { grade9.labs.push(lab); });
})();
