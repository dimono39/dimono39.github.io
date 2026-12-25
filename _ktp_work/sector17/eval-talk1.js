(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clickChoice = async (idx = 0) => {
    for (let k = 0; k < 4; k++) {
      await sleep(280);
      const btn = document.querySelector(`[data-dlg-choice="${idx}"]`);
      if (btn) {
        btn.click();
        await sleep(260);
        if (!document.querySelector('[data-dlg-choice]')) return true;
      }
    }
    return false;
  };
  g.debugTeleport(46.4, 260.2);
  await sleep(500);
  const near = g.getNearestInteractive();
  g.interact();
  await sleep(900);
  const before = {
    dlg: !!document.querySelector('[data-dlg-choice]'),
    text: (document.querySelector('.dlg-text')?.textContent || '').slice(0, 100),
    speaker: document.querySelector('.dlg-speaker')?.textContent,
    modal: g.ui.isModalOpen(), modalName: g.ui.getModalName(),
    near: near && { type: near.type, label: near.label },
  };
  const clicked = await clickChoice(0);
  await sleep(1300);
  return {
    before, clicked,
    after: {
      dlg: !!document.querySelector('[data-dlg-choice]'),
      modal: g.ui.isModalOpen(), modalName: g.ui.getModalName(),
      quests: g.state.quests,
      tracker: g.getTracker(),
      player: { x: +g.state.player.x.toFixed(1), y: +g.state.player.y.toFixed(1) },
      body: document.body.innerText.slice(0, 400),
    },
  };
})()
