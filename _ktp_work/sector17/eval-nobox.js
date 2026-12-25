(() => {
  const r = window.__sector17.renderer;
  const orig = r.drawStaticObject.bind(r);
  r.drawStaticObject = (ctx, obj, t) => {
    if (["building", "wall", "fence"].includes(obj.kind)) return;
    orig(ctx, obj, t);
  };
  return 'boxes skipped';
})()
