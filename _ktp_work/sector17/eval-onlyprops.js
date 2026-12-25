(() => {
  const r = window.__sector17.renderer;
  const orig = r.drawStaticObject.bind(r);
  r.drawStaticObject = (ctx, obj, t) => {
    if (["pine", "birch", "dead_tree", "bush", "reed", "rock"].includes(obj.kind)) return;
    orig(ctx, obj, t);
  };
  return 'nature skipped';
})()
