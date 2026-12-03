'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Combat ----------
const MINE_R = 66;
const ownBullets = t => bullets.reduce((n, b) => n + (b.owner === t && !b.dead ? 1 : 0), 0);
const ownMines = t => mines.reduce((n, m) => n + (m.owner === t && !m.dead ? 1 : 0), 0);

let entitySeq = 0;      // ids for bullets/mines (used by multiplayer sync)
const friendlyStats = { straight: 0, ricochet: 0, mine: 0 };   // enemy-on-enemy kills, for tuning (see __rb.friendlyStats)
const isEnemySide = t => !!t && !t.isPlayer && !t.human;
let gridVersion = 0;    // bumps whenever a crate is destroyed
function fire(t) {
  const c = t.cfg, a = t.turret, mx = t.x + Math.cos(a) * (t.r + 11), my = t.y + Math.sin(a) * (t.r + 11);
  t.reveal = 1; t.recoil = 1;
  Game.emit('shotFired', t);
  if (bulletSolid(mx, my)) { puff(mx, my, 6, '#e8e0d0', 40, 0.3, 4, { z: 14, grow: 6 }); beep(140, 0.08, 'triangle', 0.04); return; }
  bullets.push({ id: ++entitySeq, x: mx, y: my, vx: Math.cos(a) * shotSpeed(c), vy: Math.sin(a) * shotSpeed(c), bounces: c.bounces, owner: t, rocket: !!c.rocket, cannon: !!c.cannon, age: 0, dead: false });   // cannon: an iron cannonball
  puff(mx, my, 5, '#fff0b0', 80, 0.15, 3, { z: 15, glow: true });
  puff(mx, my, 4, '#f4efe6', 25, 0.45, 4, { z: 15, grow: 10 });
  if (c.rocket) beep(900, 0.18, 'sawtooth', 0.035, 200); else if (c.cannon) { boom(0.14, 0.3); beep(110, 0.16, 'square', 0.045, 55); } else beep(t.isPlayer ? 520 : 380, 0.07, 'square', 0.035, 180);
}

function layMine(t) {
  mines.push({ id: ++entitySeq, x: t.x, y: t.y, owner: t, age: 0, fuse: 10, dead: false });
  Game.emit('minePlaced', t);
  t.reveal = 1;
  beep(260, 0.1, 'triangle', 0.05, 330);
}

// Visual + sound for a tank being destroyed (also used by multiplayer clients)
function tankDeathFx(t) {
  if (t.cfg.boss) { bossDeathFx(t); return; }
  shake = Math.max(shake, 7);
  ring(t.x, t.y, 40);
  puff(t.x, t.y, 22, '#ffd36a', 140, 0.45, 5, { z: 10, glow: true });
  puff(t.x, t.y, 14, '#ff8a3c', 90, 0.6, 6, { z: 10, glow: true });
  puff(t.x, t.y, 16, '#e9e1d4', 50, 1.3, 7, { z: 12, grow: 18, vz: 30 });
  // toy pieces flying off
  for (let i = 0; i < 8; i++) { const a = rand() * 6.283, s = 80 + rand() * 120; parts.push({ x: t.x, y: t.y, z: 10, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.8, vz: 120 + rand() * 120, grav: true, life: 0.9, max: 0.9, color: i % 2 ? t.cfg.color : '#2a2f35', size: 3 + rand() * 2.5, chip: true, rot: rand() * 6 }); }
  scorch(t.x, t.y, 28);
  dctx.save(); dctx.translate(t.x, t.y); dctx.strokeStyle = 'rgba(90,50,25,.55)'; dctx.lineWidth = 4; dctx.lineCap = 'round';
  dctx.beginPath(); dctx.moveTo(-8, -8); dctx.lineTo(8, 8); dctx.moveTo(8, -8); dctx.lineTo(-8, 8); dctx.stroke(); dctx.restore();
  boom(0.28, 0.6);
}

// by = the tank whose shot/mine did it (may be the victim itself, or undefined)
// Tanks with hp (the boss) take several hits: returns true while it's still standing
function bossHit(t, dmg, by) {
  if (!t.cfg.hp) return false;
  if (t.finalBlow) return false;   // the end of its death sequence: let killTank finish it
  if (t.cfg.boss) t.cfg.hp = t.phase2 ? BOSS.hp2 : BOSS.hp;   // the boss reads its health from the settings
  if (t.invulnT > 0) { puff(t.x, t.y - 20, 6, '#ffe6b0', 60, 0.2, 3, { z: 30 }); beep(900, 0.05, 'triangle', 0.03); return true; }   // hatch opening: shots glance off
  t.hp = (t.hp ?? t.cfg.hp) - dmg; t.hitAt = gameTime;
  if (t.cfg.boss && !t.phase2 && t.hp <= 0) {   // phase 1 over: it doesn't die, it opens up
    t.next = -1;   // the next attack starts phase 2's order from the top
    t.phase2 = true; t.invulnT = BOSS.hatchTime; t.hp = BOSS.hp2; t.cfg.hp = BOSS.hp2; t.barrageT = BOSS.hatchTime + 0.5;
    t.atk = 'halt'; t.atkT = BOSS.halt; t.haltFrom = 0;   // stops still for the rage, then starts phase 2's attacks
    shake = Math.max(shake, 12); boom(0.5, 1.2); trainWhistle();
    return true;
  }
  if (t.cfg.boss && t.phase2 && t.hp <= 0 && t.dyingT === undefined) {   // phase 2 over: the death sequence
    t.hp = 0; t.dyingT = 0; t.invulnT = 1e9; t.killer = by; missiles = [];
    for (const b of bullets) if (b.cannon) b.dead = true;
    shake = Math.max(shake, 10); boom(0.5, 1);
    return true;
  }
  puff(t.x, t.y - 20, 10, '#fff0c8', 120, 0.3, 4, { z: 30, glow: true }); beep(170, 0.1, 'square', 0.05, 90); shake = Math.max(shake, 3);
  return t.hp > 0;
}
function killTank(t, by, dmg = 1) {   // dmg: hits it counts for on a tank with hp (mines: 3)
  if (!t.alive) return;
  if (mp.active) {                       // multiplayer: only the host decides, and only during a fight
    if (mp.role !== 'host' || mp.phase !== 'fight') return;
    if (bossHit(t, dmg, by)) return;
    if (t.cfg.boss) missiles = [];   // boss defeated: its missiles and their markers vanish
    t.alive = false; tankDeathFx(t); mpOnKill(t, by); kamikazeGoesOff(t); taserGoesOff(t); return;
  }
  if (t.isPlayer && godMode) return;
  if (!t.isPlayer && (state === 'dying' || (player && !player.alive))) return;   // no kills after you've been destroyed
  if (bossHit(t, dmg, by)) return;
  if (t.cfg.boss) missiles = [];   // boss defeated: its missiles and their markers vanish
  t.alive = false;
  Game.emit('tankKilled', t, by);
  tankDeathFx(t);
  if (t.isPlayer) {
    state = 'dying'; stateT = 1.8; TankMusic.stop(0.8); diedThisMission = true; runDeaths++;
    // every shot still in the air fizzles out (the loop in updateBullets skips dead ones)
    for (const b of bullets) if (!b.dead) { b.dead = true; puff(b.x, b.y, 4, '#efe7da', 30, 0.35, 3, { z: 10, grow: 5 }); }
  }
  else { t.spawn.dead = true; kamikazeGoesOff(t); taserGoesOff(t); if (by !== t) { score += t.cfg.score; kills[t.cfg.name] = (kills[t.cfg.name] || 0) + 1; runKills[t.cfg.name] = (runKills[t.cfg.name] || 0) + 1; } }   // a Kamikaze going off isn't your kill
}

function mineBlastFx(x, y, owner) {
  shake = Math.max(shake, 11);
  boomFx(x, y, owner);   // the look depends on the owner's cosmetics; the blast itself (explode) never does
  scorch(x, y, MINE_R * 0.75); boom(0.4, 0.9);
}
function crateDebrisFx(cx, cy) {
  // a sandcastle tower bursting: clumps of wet sand and a puff of dry sand dust
  for (let i = 0; i < 12; i++) { const a = rand() * 6.283, s = 50 + rand() * 100; parts.push({ x: cx, y: cy, z: 16, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.8, vz: 90 + rand() * 140, grav: true, life: 1, max: 1, color: rand() < 0.5 ? '#b9814a' : '#d29a5c', size: 3 + rand() * 4, chip: true, rot: rand() * 6 }); }
  puff(cx, cy, 10, '#e6c890', 70, 0.9, 6, { z: 14, grow: 12, vz: 20 });
}
const KAMIKAZE_REACH = 10, KAMIKAZE_FUSE = 0.25, RAIL_HALF = 6;
// ---------- Taser: zaps you slow, runs off, comes back; leaves a shock patch where it dies ----------
const SHOCK_SLOW = 0.5;                                   // shocked tanks move at half speed (beam or patch)
const TASER_RANGE = 2 * CELL, TASER_HOLD = 2.6 * CELL;    // starts zapping within 2 tiles; the beam holds a little further
const TASER_ZAP = 3, TASER_FLEE = 3, TASER_CRAWL = 30;    // zap seconds per go, seconds running off, speed while zapping (Lancer: 40)
const FIELD_LIFE = 10;                                    // shock patch: lasts this long, a mine's radius
function taserThink(t, dt) {
  const c = t.cfg, tgt = player;
  if (!t.taserState) { t.taserState = 'hunt'; t.zapLeft = TASER_ZAP; }
  if (tgt) { const want = Math.atan2(tgt.y - t.y, tgt.x - t.x), turn = c.turret * dt; t.turret += clamp(angDiff(want, t.turret), -turn, turn); }
  if (t.taserState === 'flee') {
    t.zap = null; t.fleeT -= dt;
    if (t.fleeT <= 0) { t.taserState = 'hunt'; t.zapLeft = TASER_ZAP; t.thinkT = 0; t.path = []; }
  } else {
    const d = tgt && tgt.alive ? dist(t, tgt) : Infinity;
    const zapping = d <= (t.zap ? TASER_HOLD : TASER_RANGE) && mpClearLine(t, tgt);
    if (zapping) {
      if (!t.zap) beep(1400, 0.12, 'sawtooth', 0.03, 500);
      t.zap = tgt; tgt.slowT = Math.max(tgt.slowT || 0, 0.15); t.zapLeft -= dt;
      t.buzzT = (t.buzzT || 0) - dt; if (t.buzzT <= 0) { t.buzzT = 0.09; beep(700 + rand() * 900, 0.05, 'sawtooth', 0.012); }
      if (t.zapLeft <= 0) { t.taserState = 'flee'; t.fleeT = TASER_FLEE; t.zap = null; t.thinkT = 0; t.path = []; }   // used up: run
    } else t.zap = null;
    if (t.taserState !== 'flee') t.taserState = t.zap ? 'zap' : 'hunt';
  }
  const mode = t.taserState === 'flee' ? 'keepaway' : 'charge';
  if (t.moveMode !== mode) { t.moveMode = mode; t.thinkT = 0; t.path = []; }
  t.speedMul = t.zap ? TASER_CRAWL / c.speed : 1;
}
function taserGoesOff(t) {   // however a Taser dies, it leaves a shock patch
  if (t.cfg.weapon !== 'taser' || t.fielded) return; t.fielded = true; t.zap = null;
  fields.push({ x: t.x, y: t.y, t: FIELD_LIFE });
  beep(900, 0.35, 'sawtooth', 0.04, 120);
}
function updateFields(dt) {   // run by single player and the multiplayer host (from updateMines)
  for (const f of fields) f.t -= dt;
  fields = fields.filter(f => f.t > 0);
  for (const f of fields) for (const t of tanks) if (t.alive && (t.isPlayer || t.human) && Math.hypot(t.x - f.x, t.y - f.y) < MINE_R) t.slowT = Math.max(t.slowT || 0, 0.15);
}
// shock patches on the ground (drawn under the tanks)
function drawFields() {
  for (const f of fields) {
    const k = Math.min(1, f.t / 2), pulse = 0.85 + 0.15 * Math.sin(gameTime * 9 + f.x);   // fades over its last 2 s
    ctx.save(); ctx.globalAlpha = k;
    const g = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, MINE_R);
    g.addColorStop(0, 'rgba(90,170,255,.55)'); g.addColorStop(0.7, 'rgba(50,110,235,.38)'); g.addColorStop(1, 'rgba(50,110,235,.05)');
    ctx.fillStyle = g; circ(ctx, f.x, f.y, MINE_R * pulse); ctx.fill();
    ctx.strokeStyle = 'rgba(120,195,255,.9)'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 8]); ctx.lineDashOffset = -gameTime * 30;
    circ(ctx, f.x, f.y, MINE_R - 3); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(225,245,255,.95)'; ctx.lineWidth = 2;   // crackling arcs, re-rolled every frame
    for (let i = 0; i < 5; i++) { const a = rand() * 6.283, r0 = rand() * MINE_R * 0.5; zigzag(f.x + Math.cos(a) * r0, f.y + Math.sin(a) * r0, f.x + Math.cos(a + 0.6) * (r0 + 20), f.y + Math.sin(a + 0.6) * (r0 + 20), 3, 4); }
    ctx.restore();
  }
}
function zigzag(x0, y0, x1, y1, n, amp) {   // a jagged electric line
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  ctx.beginPath(); ctx.moveTo(x0, y0);
  for (let i = 1; i < n; i++) { const k = i / n, o = (rand() - 0.5) * 2 * amp; ctx.lineTo(x0 + dx * k + nx * o, y0 + dy * k + ny * o); }
  ctx.lineTo(x1, y1); ctx.stroke();
}
// Taser beams, drawn over the board from the prongs to the target
function drawZaps() {
  for (const t of tanks) {
    const v = t.zap; if (!t.alive || !v || !v.alive) continue;
    const a = t.turret, x0 = t.x + Math.cos(a) * 15, y0 = t.y - 13 + Math.sin(a) * 15, x1 = v.x, y1 = v.y - 12, n = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / 12));
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(90,150,255,.35)'; ctx.lineWidth = 9; zigzag(x0, y0, x1, y1, n, 5);
    ctx.strokeStyle = 'rgba(170,215,255,.9)'; ctx.lineWidth = 3.5; zigzag(x0, y0, x1, y1, n, 6);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; zigzag(x0, y0, x1, y1, n, 4);
    for (let i = 0; i < 2; i++) { const s = rand() * 6.283; zigzag(x1, y1, x1 + Math.cos(s) * 16, y1 + Math.sin(s) * 12, 3, 3); }   // sparks on the target
    ctx.restore();
  }
}
