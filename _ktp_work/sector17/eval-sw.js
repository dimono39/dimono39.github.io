(async () => {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const keys = await caches.keys();
    let count = 0;
    if (keys.length) { const c = await caches.open(keys[0]); count = (await c.keys()).length; }
    return { supported: 'serviceWorker' in navigator, reg: reg ? { scope: reg.scope, active: !!(reg.active), installing: !!reg.installing, waiting: !!reg.waiting } : null, keys, cachedCount: count };
  } catch (e) { return { error: String(e) }; }
})()
