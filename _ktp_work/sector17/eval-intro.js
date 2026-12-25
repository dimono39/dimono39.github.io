(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try { localStorage.removeItem('sector17.save.v1'); } catch (e) {}
  g.startNewGame();
  await sleep(1100);
  return {
    mode: g.mode,
    introOpen: g.ui.introOpen,
    text: (document.getElementById('intro')?.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
    buttons: Array.from(document.querySelectorAll('#intro button')).map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()),
  };
})()
