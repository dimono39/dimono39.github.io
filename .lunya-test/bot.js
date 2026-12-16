(function () {
  const A = window.__lunya;
  if (!A) return;
  if (window.__botTimer) clearInterval(window.__botTimer);
  const CFG = A.CFG;
  const DT = 1 / 120;
  const bot = { plan: null, stats: { jumps: 0, double: 0 }, events: [], emit(e) { this.events.push(e); if (this.events.length > 240) this.events.shift(); } };
  window.__bot = bot;

  function platforms() { return A.world.platforms.filter((p) => !p.removed && !p.dead); }

  function simulate(x0, y0, vy0, speed, hold1, airAt, hold2, plats) {
    let x = x0, y = y0, vy = vy0, holdT = hold1, holding = true, airUsed = false, t = 0, prevY = y0;
    for (let i = 0; i < 420; i++) {
      t += DT;
      if (airAt !== null && !airUsed && t >= airAt) {
        airUsed = true;
        vy = CFG.airJumpVel; holdT = hold2; holding = true;
      }
      let g = CFG.gravity;
      if (holding) {
        if (holdT > 0) { g = CFG.holdGravity; holdT -= DT; }
        else { holding = false; if (vy > 3.8) vy = Math.max(3.6, vy * 0.5); }
      }
      prevY = y;
      vy -= g * DT; y += vy * DT; x += speed * DT;

      for (const o of A.world.obstacles) {
        if (!o.alive || o.platform.removed || o.x < x0 - 0.2) continue;
        if (Math.abs(x - o.x) < o.w * 0.5 + 0.3) {
          const top = o.platform.y + o.h;
          if (y < top - 0.06 && y + CFG.heroHeight > o.platform.y + 0.05) return { hit: true, x, t };
        }
      }
      for (const e of A.world.enemies) {
        if (!e.alive || e.platform.removed || e.x < x0 - 0.2) continue;
        const ey = e.platform.y + e.baseO + Math.sin(A.world.time * 2.2 + e.phase) * 0.18;
        if (Math.abs(x - e.x) < 0.64 && Math.abs((y + CFG.heroCenter) - ey) < 0.84) {
          if (!(vy < -1.0 && y > ey - 0.38)) return { hit: true, x, t };
        }
      }

      if (vy <= 0) {
        let best = null;
        for (const pl of plats) {
          if (x < pl.x0 - 0.12 || x > pl.x1 + 0.12) continue;
          if (pl.kind === 'crumble' && pl.falling && pl.baseY - pl.y > 0.3) continue;
          if (prevY >= pl.y - 0.08 && y <= pl.y) {
            if (!best || pl.y > best.y) best = pl;
          }
        }
        if (best) return { landed: true, pl: best, x, y: best.y, t };
      }
    }
    return { dead: true, x, t };
  }

  function evalLanding(res, extra) {
    if (!res || !res.landed) return -1e9;
    const pl = res.pl, lx = res.x;
    if (lx < pl.x0 + 0.45 || lx > pl.x1 - 0.55) return -1e9;
    for (const o of A.world.obstacles) {
      if (!o.alive || o.platform !== pl) continue;
      if (Math.abs(lx - o.x) < o.w * 0.5 + 0.8) return -1e9;
    }
    for (const e of A.world.enemies) {
      if (!e.alive || e.platform !== pl) continue;
      if (Math.abs(lx - e.x) < 1.1) return -1e9;
    }
    let score = lx;
    if (pl.kind === 'crumble') {
      score -= 25;
      if (lx > pl.x0 + Math.min(pl.len * 0.35, 2.3)) score -= 30;
    }
    if (pl.kind === 'moving') score -= 3;
    if (extra) score -= extra;
    return score;
  }

  function findBestPlan() {
    const P = A.P, speed = A.run.speed, plats = platforms();
    const holds = [0.02, 0.06, 0.11, 0.17, 0.24];
    let best = null, bestScore = -1e8;
    for (const h1 of holds) {
      let res = simulate(P.x, P.y, CFG.jumpVel, speed, h1, null, 0, plats);
      let sc = evalLanding(res, 0);
      if (sc > bestScore) { bestScore = sc; best = { hold1: h1, airAt: null, hold2: 0, expX: res && res.x, expK: res && res.pl ? res.pl.kind : '?', expX0: res && res.pl ? res.pl.x0 : 0, expX1: res && res.pl ? res.pl.x1 : 0 }; }
      for (const gap1 of [0.06, 0.14, 0.24, 0.34]) {
        const airAt = h1 + gap1;
        for (const h2 of [0.02, 0.07, 0.13, 0.2]) {
          res = simulate(P.x, P.y, CFG.jumpVel, speed, h1, airAt, h2, plats);
          sc = evalLanding(res, 0.2);
          if (sc > bestScore) { bestScore = sc; best = { hold1: h1, airAt, hold2: h2, expX: res && res.x, expK: res && res.pl ? res.pl.kind : '?', expX0: res && res.pl ? res.pl.x0 : 0, expX1: res && res.pl ? res.pl.x1 : 0 }; }
        }
      }
    }
    if (bestScore < -1e7) return null;
    return best;
  }

  function tick() {
    if (A.mode !== 'playing') {
      if (bot.plan) { A.release('bot'); bot.plan = null; }
      return;
    }
    const P = A.P, now = A.world.time;
    if (P.dead) { A.release('bot'); bot.plan = null; return; }

    if (bot.plan) {
      const plan = bot.plan;
      if (P.onGround && now - plan.start > 0.06) {
        A.release('bot'); bot.plan = null; return;
      }
      const t = now - plan.start;
      if (plan.phase === 1) {
        if (t >= plan.hold1) {
          A.release('bot');
          plan.phase = 2;
          if (plan.airAt === null) { bot.plan = null; return; }
        }
      } else if (plan.phase === 2) {
        if (plan.airAt !== null && t >= plan.airAt) {
          if (P.airJumps > 0 && !P.onGround) {
            A.press('bot');
            plan.phase = 3; plan.phaseT = t;
            bot.stats.double++;
          } else {
            A.release('bot'); bot.plan = null;
          }
        } else if (t > plan.airAt + 0.15) {
          bot.plan = null;
        }
      } else if (plan.phase === 3) {
        if (t - plan.phaseT >= plan.hold2) {
          A.release('bot'); bot.plan = null;
        }
      }
      return;
    }
    if (A.input.source === 'bot') return;
    if (!P.onGround) return;
    const gp = P.ground;
    if (!gp) return;
    const speed = A.run.speed;
    let need = false;
    if (gp.x1 - P.x < 0.14 + speed * 0.03) need = true;
    if (gp.kind === 'crumble' && gp.triggered) need = true;
    if (!need) {
      for (const o of A.world.obstacles) if (o.alive && o.platform === gp && o.x > P.x - 0.2 && o.x - P.x < 1.1 + speed * 0.12) { need = true; break; }
    }
    if (!need) {
      for (const e of A.world.enemies) if (e.alive && e.platform === gp && e.x > P.x - 0.2 && e.x - P.x < 1.8 + speed * 0.1) { need = true; break; }
    }
    if (!need) return;
    const plan = findBestPlan();
    if (!plan) { bot.emit({ t: +now.toFixed(2), x: +P.x.toFixed(1), y: +P.y.toFixed(2), ev: 'no-plan', edge: +(gp.x1 - P.x).toFixed(2) }); return; }
    A.press('bot');
    if (!A.P.onGround) {
      bot.plan = Object.assign({ start: now, phase: 1, phaseT: 0 }, plan);
      bot.stats.jumps++;
      bot.emit({ t: +now.toFixed(2), x: +P.x.toFixed(1), y: +P.y.toFixed(2), ev: 'jump', plan: { h1: plan.hold1, air: plan.airAt, h2: plan.hold2, expX: +plan.expX.toFixed(1), k: plan.expK, x1: +plan.expX1.toFixed(1) }, edge: +(gp.x1 - P.x).toFixed(2) });
    }
  }

  window.__botTimer = setInterval(tick, 8);
  window.__botTick = tick;
  window.__botRun = function (seconds, dt) {
    if (window.__botTimer) { clearInterval(window.__botTimer); window.__botTimer = null; }
    dt = dt || 1 / 60;
    bot.plan = null;
    const steps = Math.round(seconds / dt);
    const samples = [];
    let prevHp = A.state.health;
    for (let i = 0; i < steps; i++) {
      tick();
      A.step(dt, 1);
      if (A.state.health < prevHp) {
        prevHp = A.state.health;
        bot.emit({ t: +A.state.time.toFixed(2), x: +A.state.x.toFixed(1), y: +A.state.y.toFixed(2), vy: +A.state.vy.toFixed(2), ev: 'hurt', onG: A.state.onGround, hp: A.state.health });
      }
      if (i % 120 === 0) {
        const s = A.state;
        samples.push({ t: +(i * dt).toFixed(1), x: Math.round(s.x), y: +s.y.toFixed(2), hp: s.health, dist: s.dist, score: s.score, stars: s.stars, chain: s.chain, mult: s.mult, mode: s.mode, onG: s.onGround, obstacles: s.obstacles, enemies: s.enemies });
      }
      if (A.mode !== 'playing' && A.mode !== 'dying') break;
    }
    if (A.mode === 'dying') { for (let i = 0; i < 90 && A.mode === 'dying'; i++) A.step(dt, 1); }
    const st = A.state;
    return { final: { mode: st.mode, score: st.score, dist: st.dist, dust: st.dust, stars: st.stars, bonus: st.bonus, health: st.health, bestMult: st.bestMult, x: st.x, time: st.time, skip: st.skip }, stats: bot.stats, samples, events: bot.events.slice() };
  };
  return true;
})();
