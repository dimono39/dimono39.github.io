import * as m from '../../projects/sector-17/js/story.js';
console.log('EXPORTS', Object.keys(m));
console.log('QUESTS', Object.keys(m.QUESTS).join(','));
for (const id of ['main_01', 'main_02', 'main_03', 'main_04', 'main_05', 'main_06']) {
  const x = m.QUESTS[id];
  console.log('\n' + id, x.title, 'giver', x.giver, 'auto', x.autoStart, 'next', x.next, 'req', JSON.stringify(x.requires));
  console.log(x.steps.map((s, i) => {
    let t = i + ':' + s.type;
    if (s.npc) t += ':npc=' + s.npc;
    if (s.poi) t += ':poi=' + s.poi;
    if (s.item) t += ':item=' + s.item + (s.count ? 'x' + s.count : '');
    if (s.target) t += ':target=' + s.target + (s.count ? 'x' + s.count : '');
    if (s.spawnWave) t += ':wave=' + s.spawnWave;
    if (s.requireItem) t += ':requireItem=' + s.requireItem;
    if (s.grant) t += ':grant=' + s.grant.map((g) => g.id).join('+');
    if (s.take) t += ':take=' + s.take.map((g) => g.id).join('+');
    if (s.consume) t += ':consume';
    if (s.dialogue) t += ':dlg';
    return t;
  }).join(' | '));
  console.log('rewards', JSON.stringify(x.rewards));
}
console.log('\nSIDE');
for (const id of Object.keys(m.QUESTS).filter((k) => k.startsWith('side'))) {
  const x = m.QUESTS[id];
  console.log(id, x.title, '| giver', x.giver, '| req', JSON.stringify(x.requires), '| onAccept', JSON.stringify(x.onAccept), '|', x.steps.map((s) => s.type + (s.npc ? ':' + s.npc : '') + (s.item ? ':' + s.item + 'x' + (s.count || 1) : '') + (s.target ? ':' + s.target + 'x' + (s.count || 1) : '')).join(' -> '));
}
console.log('\nENDINGS', Object.keys(m.ENDINGS), 'CODEX', m.CODEX.length, 'INTRO', m.INTRO.length, 'RADIO', m.RADIO_MESSAGES?.length, 'GREET', Object.keys(m.NPC_GREETINGS || {}));
