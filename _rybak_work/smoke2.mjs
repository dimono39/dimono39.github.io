import { connect, wait } from './cdp.mjs';
const c = await connect();
await c.setViewport(1440, 1000);
await c.goto('http://127.0.0.1:8765/projects/ulov/');
await c.eval('localStorage.clear(); navigator.serviceWorker && navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister())))');
await c.reload(1600);
await c.eval('localStorage.removeItem("ulov:season"); location.hash = "home"; location.reload()');
await wait(1600);
console.log('home title:', await c.eval('document.title'), 'errors', JSON.stringify(c.errors.filter(e=>!/favicon|manifest|sw\.js/.test(e.url||e.text||''))));
await c.shot('_rybak_work/v2-home-top.png');
await c.eval('window.scrollTo(0, 900)'); await wait(250); await c.shot('_rybak_work/v2-home-900.png');
await c.eval('window.scrollTo(0, 1850)'); await wait(250); await c.shot('_rybak_work/v2-home-1850.png');
await c.eval('window.scrollTo(0, 2850)'); await wait(250); await c.shot('_rybak_work/v2-home-2850.png');
// fish
await c.eval('location.hash = "fish"'); await wait(700);
await c.shot('_rybak_work/v2-fish.png');
await c.eval('document.querySelector(".fish-card a").click()'); await wait(800);
await c.shot('_rybak_work/v2-fish-modal.png');
await c.eval('document.querySelector("#modal .modal__panel")?.scrollTo(0, 800) || document.querySelector("#modalPanel").scrollTo(0, 800)'); await wait(350); await c.shot('_rybak_work/v2-fish-modal-800.png');
await c.eval('document.querySelector("[data-close-modal]").click()'); await wait(300);
for (const view of ['waters','gear','season','kitchen','rules','journal']) {
  await c.eval(`location.hash = "${view}"`); await wait(700);
  const info = await c.eval(`({view:"${view}", h: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, iw: window.innerWidth, txt: (document.querySelector("#view")?.innerText||"").slice(0,60)})`);
  console.log(view, JSON.stringify(info), 'errs', c.errors.filter(e=>!/favicon|manifest|sw\.js/.test(e.url||e.text||'')).length);
  c.errors.length = 0; c.logs.length = 0;
  await c.shot(`_rybak_work/v2-${view}.png`);
}
process.exit(0);
