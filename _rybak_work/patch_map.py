# -*- coding: utf-8 -*-
import io, os
p = r'C:\Users\Acer\Documents\GitHub\dimono39.github.io\projects\ulov\js\app.js'
s = io.open(p, encoding='utf-8').read()
start = s.index('  function renderWatersMap(list) {')
end = s.index('  function waterCard(w) {', start)
new = r'''  function mapShortName(w) {
    let n = w.name;
    n = n.replace('Верх-Исетский пруд', 'Верх-Исетский').replace('Нижне-Исетский пруд', 'Нижне-Исетский')
      .replace('Черноисточинский пруд', 'Черноисточинский').replace('Невьянский пруд', 'Невьянский')
      .replace('Ревдинский пруд', 'Ревдинский').replace('Сысертский пруд', 'Сысертский')
      .replace('Волчихинское водохранилище', 'Волчихинское').replace('Белоярское водохранилище', 'Белоярское')
      .replace('Рефтинское водохранилище', 'Рефтинское').replace('Аятское водохранилище', 'Аятское')
      .replace('Исетское озеро', 'Исетское').replace('озеро ', '').replace('р. ', '');
    return n;
  }
  function renderWatersMap(list) {
    const el = $('#watersMap');
    if (!el) return;
    const center = { x: 450, y: 300 };
    const R = 238;
    const maxKm = 230;
    const scale = R / maxKm;
    const lat0 = 56.8389, lng0 = 60.6057, kmLng = 61.0, kmLat = 111.0;
    // Городские водоёмы не ставим в центр «ромашки» — они перечислены под схемой.
    const pts = list.filter(function (w) { return w.direction !== 'Екатеринбург' && w.distanceKm <= maxKm && typeof w.lat === 'number' && typeof w.lng === 'number'; });
    let svg = '<svg class="geo-map" viewBox="0 0 900 600" role="img" aria-label="Карта-схема водоёмов вокруг Екатеринбурга">';
    // Кольца расстояний
    [25, 50, 100, 150, 200].forEach(function (km) {
      const r = km * scale;
      svg += '<circle class="map-ring" cx="' + center.x + '" cy="' + center.y + '" r="' + r.toFixed(1) + '"/>';
      svg += '<text class="map-ring-label" x="' + (center.x + r * 0.72 + 6).toFixed(1) + '" y="' + (center.y - r * 0.72 - 5).toFixed(1) + '">' + km + ' км</text>';
    });
    svg += '<g class="map-axis"><text x="450" y="32" text-anchor="middle">С · СЕВЕР</text><text x="450" y="588" text-anchor="middle">ЮГ</text><text x="882" y="304" text-anchor="middle">В</text><text x="18" y="304" text-anchor="middle">З</text></g>';
    svg += '<line class="map-grid-line" x1="450" y1="48" x2="450" y2="556"/><line class="map-grid-line" x1="72" y1="300" x2="840" y2="300"/>';
    // Екатеринбург и зарезервированная область подпись
    svg += '<circle class="map-city-halo" cx="' + center.x + '" cy="' + center.y + '" r="22"/><circle class="map-city-dot" cx="' + center.x + '" cy="' + center.y + '" r="6"/><text class="map-city-label" x="' + center.x + '" y="' + (center.y + 27) + '" text-anchor="middle">ЕКАТЕРИНБУРГ</text>';
    const occupied = [{ x: center.x - 54, y: center.y + 13, w: 108, h: 19 }];
    function overlaps(x, y, w, h) {
      for (let i = 0; i < occupied.length; i++) {
        const o = occupied[i];
        if (x < o.x + o.w + 4 && x + w + 4 > o.x && y < o.y + o.h + 3 && y + h + 3 > o.y) return true;
      }
      return false;
    }
    // Дальние точки размещаем первыми, ближние — в свободные места
    const sorted = pts.slice().sort(function (a, b) { return b.distanceKm - a.distanceKm; });
    sorted.forEach(function (w) {
      let dx = (w.lng - lng0) * kmLng;
      let dy = (w.lat - lat0) * kmLat;
      const km = Math.sqrt(dx * dx + dy * dy) || 1;
      if (km > maxKm) {
        const a = Math.atan2(dy, dx);
        dx = Math.cos(a) * w.distanceKm; dy = Math.sin(a) * w.distanceKm;
      }
      const x = center.x + dx * scale;
      const y = center.y - dy * scale;
      const label = mapShortName(w);
      const pref = x >= center.x ? 'start' : 'end';
      const anchors = [pref, pref === 'start' ? 'end' : 'start'];
      const offsets = [0, -11, 11, -22, 22, -33, 33, -44, 44, -55, 55, -66, 66];
      const wEst = label.length * 6.0 + 10;
      let chosen = null;
      for (let a = 0; a < anchors.length && !chosen; a++) {
        const anchor = anchors[a];
        const tx = anchor === 'start' ? x + 12 : x - 12;
        for (let o = 0; o < offsets.length; o++) {
          const ty = y + 3 + offsets[o];
          const bx = anchor === 'start' ? tx - 2 : tx - wEst - 2;
          const by = ty - 10;
          if (bx < 10 || bx + wEst > 890 || by < 40 || by + 13 > 566) continue;
          if (!overlaps(bx, by, wEst, 13)) { chosen = { anchor: anchor, tx: tx, ty: ty, bx: bx, by: by, w: wEst }; break; }
        }
      }
      if (!chosen) {
        const anchor = pref;
        const tx = anchor === 'start' ? x + 12 : x - 12;
        const ty = y + 3;
        chosen = { anchor: anchor, tx: tx, ty: ty, bx: anchor === 'start' ? tx - 2 : tx - wEst - 2, by: ty - 10, w: wEst };
      }
      occupied.push({ x: chosen.bx, y: chosen.by, w: chosen.w, h: 13 });
      const near = Math.abs(chosen.ty - (y + 3)) < 8 && Math.abs(chosen.tx - (x + (chosen.anchor === 'start' ? 12 : -12))) < 2;
      if (!near) {
        svg += '<line x1="' + x.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + (chosen.anchor === 'start' ? chosen.tx - 3 : chosen.tx + 3).toFixed(1) + '" y2="' + (chosen.ty - 3).toFixed(1) + '" stroke="var(--line-strong)" stroke-width="1" opacity=".7" pointer-events="none"/>';
      }
      svg += '<g class="map-point" data-water="' + w.id + '" tabindex="0" role="button" aria-label="' + esc(w.name) + '">' +
        '<title>' + esc(w.name) + ' · ≈ ' + w.distanceKm + ' км от Екатеринбурга</title>' +
        '<circle class="map-pin-halo" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="14"/>' +
        '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (w.featured ? 5.5 : 4.5) + '"/>' +
        '<text x="' + chosen.tx.toFixed(1) + '" y="' + chosen.ty.toFixed(1) + '" text-anchor="' + chosen.anchor + '">' + esc(label) + '</text>' +
      '</g>';
    });
    if (!pts.length) svg += '<text x="450" y="330" text-anchor="middle" fill="var(--muted)" font-size="14">По этим фильтрам водоёмов на схеме нет. Измените фильтры или посмотрите список ниже.</text>';
    svg += '</svg>';
    el.innerHTML = svg;
  }

'''
s = s[:start] + new + s[end:]
s = s.replace("Схема, не для навигации. Расстояния и время ориентировочные; перед выездом проверяйте дорогу, лёд и знаки.</span><span>Ближе всего: ", "Схема, не для навигации: на ней водоёмы до ~230 км. Городские пруды и дальние объекты — в списке. Расстояния и время ориентировочные.</span><span>В городе: ")
io.open(p, 'w', encoding='utf-8').write(s)
print('patched map, length', len(s))
