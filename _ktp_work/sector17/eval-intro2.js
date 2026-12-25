(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = [];
  for (let i = 0; i < 6; i++) {
    await sleep(350);
    const btns = Array.from(document.querySelectorAll('#intro button')).map((b) => b.innerText.replace(/\s+/g, ' ').trim());
    const btn = Array.from(document.querySelectorAll('#intro button')).find((b) => /Далее|Начать|Войти|Погрузиться|Спуск/i.test(b.innerText));
    log.push({ i, introOpen: g.ui.introOpen, btns, clicked: btn ? btn.innerText.trim() : null });
    if (!g.ui.introOpen) break;
    if (btn) btn.click(); else break;
  }
  await sleep(900);
  return { log, mode: g.mode, introOpen: g.ui.introOpen, hud: g.ui.hudVisible, hasSave: g.hasSave(), quests: Object.keys(g.state?.quests || {}), errors: g._errCount || 0 };
})()
