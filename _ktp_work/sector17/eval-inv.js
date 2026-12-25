(async () => {
  const g = window.__sector17;
  g.debugOpenPanel('inventory');
  await new Promise((r) => setTimeout(r, 700));
  return { modal: g.ui?.isModalOpen?.(), name: g.ui?.getModalName?.(), text: document.getElementById('modal')?.innerText.slice(0, 300) };
})()
