import { buildWorld } from '../../projects/sector-17/js/world.js';
import { POIS, NPCS, ITEMS } from '../../projects/sector-17/js/data.js';
const t0 = performance.now();
const w = buildWorld(2027);
console.log('built in', Math.round(performance.now() - t0), 'ms');
console.log('objects', w.objects.length, 'colliders', w.colliders.length, 'floors', w.floors.length, 'lights', w.lights.length, 'labels', w.labels.length, 'chunksWithObjects', w.chunkObjects.size);
console.log('spawn', w.spawn, 'collides?', w.collidesAt(w.spawn.x, w.spawn.y, 0.42));
for (const p of POIS) {
  const c = w.collidesAt(p.x, p.y, 0.45);
  if (c) console.log('POI CENTER BLOCKED', p.id, p.x, p.y);
}
for (const n of w.npcSpawns) {
  const c = w.collidesAt(n.x, n.y, 0.42);
  console.log('npc', n.npcId, n.x, n.y, c ? 'BLOCKED' : 'ok');
}
for (const c of w.containersInit) {
  const blocked = w.collidesAt(c.x, c.y, 0.5);
  if (blocked) console.log('container blocked?', c.id, c.x, c.y);
}
for (const c of w.consoles) console.log('console', c.id, c.x, c.y, w.collidesAt(c.x, c.y, 0.45) ? 'BLOCKED' : 'ok');
for (const c of w.campfires) console.log('campfire', c.id, c.x, c.y, w.collidesAt(c.x, c.y, 0.45) ? 'BLOCKED' : 'ok');
console.log('herbs', w.herbs.length, 'fields', w.anomalyFields.map(f => f.poiId + ':' + f.anomalies.length + '/' + f.artifacts.map(a => a.itemId).join('+')).join(' | '));
console.log('enemy groups', w.enemyGroups.map(g => g.id + ':' + g.enemies.length).join(', '));
for (const g of w.enemyGroups) for (const e of g.enemies) {
  if (w.collidesAt(e.x, e.y, 0.4)) console.log('enemy spawn blocked', g.id, e.id, e.x, e.y);
}
// region grid check POIs
for (const p of POIS) {
  const r = w.regionAt(p.x, p.y);
  if (r.id !== p.region) console.log('REGION MISMATCH', p.id, p.region, 'got', r.id);
}
console.log('terrain sample', w.terrainAt(53, 259), w.terrainAt(74, 242), w.terrainAt(98, 210), w.terrainAt(158, 62));
console.log('sheltered base?', w.isSheltered(48, 262), 'voshod?', w.isSheltered(105, 164), 'helios?', w.isSheltered(158, 64));
