import * as m from '../../projects/sector-17/js/story.js';
for (const id of Object.keys(m.QUESTS).filter((k) => k.startsWith('side'))) {
  const q = m.QUESTS[id];
  console.log('\n###', id, q.title, '| giver:', q.giver, '| req:', JSON.stringify(q.requires), '| autoStart:', q.autoStart);
  console.log('summary:', q.summary);
  q.steps.forEach((s, i) => {
    console.log(' ', i, JSON.stringify({ type: s.type, npc: s.npc, poi: s.poi, target: s.target, item: s.item, count: s.count, consume: s.consume, spawnWave: s.spawnWave, grant: s.grant, take: s.take, text: s.text }));
  });
  console.log(' rewards:', JSON.stringify(q.rewards));
}
