(() => {
  const g = window.__sector17;
  const de = document.documentElement;
  return {
    mode: g?.mode,
    inner: [window.innerWidth, window.innerHeight],
    scroll: [de.scrollWidth, de.scrollHeight, document.body.scrollWidth, document.body.scrollHeight],
    touchClass: document.body.className,
    touchUI: getComputedStyle(document.getElementById('touch-ui')).display,
    titleBtns: Array.from(document.querySelectorAll('#title-screen button')).slice(0, 6).map((b) => ({ t: (b.innerText || '').replace(/\s+/g, ' ').slice(0, 40), r: (() => { const x = b.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; })() })),
    errors: g?._errCount || 0,
  };
})()
