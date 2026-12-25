(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(700);
  const out = { mode: g.mode, state: !!g.state, hud: g.ui?.hudVisible, title: g.ui?.titleOpen, errors: g._errCount || 0 };
  if (g.mode === 'title') {
    out.titleText = document.body.innerText.replace(/\s+/g, ' ').slice(0, 160);
    out.buttons = Array.from(document.querySelectorAll('#title-screen button')).map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 6);
  } else {
    out.tracker = g.getTracker();
    out.player = { x: +g.state.player.x.toFixed(1), y: +g.state.player.y.toFixed(1), hp: g.state.player.hp };
    out.prompt = g.lastPrompt;
    out.near = g.nearInteract?.label || null;
    out.hudText = (document.getElementById('hud')?.innerText || '').replace(/\s+/g, ' ').slice(0, 220);
    out.sw = await (async () => { try { const reg = await navigator.serviceWorker.getRegistration(); return reg ? { active: !!reg.active, scope: reg.scope } : null; } catch (e) { return String(e); } })();
  }
  return out;
})()
