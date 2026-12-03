'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Kamikaze and Railgun: their special thinking, blasts and rails ----------
function kamikazeThink(t, dt) {
  t.turret = t.body;   // no gun: the "turret" is just a dome with a warning light
  if (t.fuse > 0) { t.fuse -= dt; if (t.fuse <= 0) kamikazeBlast(t); return; }
  if (player.alive && dist(t, player) < t.r + player.r + KAMIKAZE_REACH) { t.fuse = KAMIKAZE_FUSE; beep(900, KAMIKAZE_FUSE, 'square', 0.05, 1600); }
}
function kamikazeBlast(t) { killTank(t, t); }   // reached you: it destroys itself, and killTank sets off the blast
// A Kamikaze explodes however it dies (reaching you, your shot, a mine, a beam): exactly a mine's blast, so
// shooting one that's right next to you is as bad as letting it reach you. Called once it is already dead.
function kamikazeGoesOff(t) { if (!t.cfg.kamikaze || t.boomed) return; t.boomed = true; explode(t.x, t.y, t); }
// where a ray from (x, y) at angle a leaves the board
// Other tanks are wary of rail lines: if one is in or near another railgun's aim line or beam, it gets a
// direction straight out of it (away from the line, on the side it's already on). Sets t.railWary.
const RAIL_WARY = 22;   // extra clearance it wants beyond the beam's edge
function railEscape(t) {
  t.railWary = false;
  for (const [x0, y0, x1, y1] of railLines(t)) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
    const along = ((t.x - x0) * dx + (t.y - y0) * dy) / L; if (along < -t.r) continue;   // behind the railgun: safe
    const side = ((t.x - x0) * dy - (t.y - y0) * dx) / L;                                   // signed distance from the line
    if (Math.abs(side) < t.r + RAIL_HALF + RAIL_WARY) { t.railWary = true; const s = side >= 0 ? 1 : -1; return { x: dy / L * s, y: -dx / L * s }; }
  }
  return null;
}
function rayExit(x, y, a) {
  const dx = Math.cos(a), dy = Math.sin(a); let tm = 1e9;
  if (dx > 1e-6) tm = Math.min(tm, (W - x) / dx); else if (dx < -1e-6) tm = Math.min(tm, -x / dx);
  if (dy > 1e-6) tm = Math.min(tm, (H - y) / dy); else if (dy < -1e-6) tm = Math.min(tm, -y / dy);
  return [x + dx * tm, y + dy * tm];
}
function lineFrom(t, a) { const x0 = t.x + Math.cos(a) * (t.r + 20), y0 = t.y + Math.sin(a) * (t.r + 20); return [x0, y0, ...rayExit(x0, y0, a)]; }
function railLine(t) { return lineFrom(t, t.rail.ang); }
// The lines tank t should keep out of: every railgun's active line (aim or beam), and, for railguns only, the line
// another railgun is about to fire along: ready within RAIL_SOON s, so it will lock on towards the player.
const RAIL_SOON = 1.5;
function railLines(t) {
  const out = [];
  for (const o of tanks) {
    if (o === t || !o.alive) continue;
    if (o.rail) out.push(railLine(o));
    else if (t.cfg.weapon === 'rail' && o.cfg.weapon === 'rail' && (o.railCd ?? 9) < RAIL_SOON && player.alive) out.push(lineFrom(o, Math.atan2(player.y - o.y, player.x - o.x)));
  }
  return out;
}
// A railgun won't lock on while another railgun stands anywhere along its beam's path (to the edge of the board)
function railLineClear(t, a) {
  const [x0, y0, x1, y1] = lineFrom(t, a);
  return !tanks.some(o => o !== t && o.alive && o.cfg.weapon === 'rail' && segDist(o.x, o.y, x0, y0, x1, y1) < o.r + RAIL_HALF + 8);
}
function segDist(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy, k = L ? clamp(((px - x0) * dx + (py - y0) * dy) / L, 0, 1) : 0;
  return Math.hypot(px - x0 - dx * k, py - y0 - dy * k);
}
// Barrel heat (looks only): full while the beam fires, then cools to nothing 1 s before the railgun is ready again
const RAIL_COOL_EARLY = 1;
function railHeat(t) {
  const c = t.cfg, span = Math.max(0.1, (c.railCooldown || 5) - RAIL_COOL_EARLY);
  t.heat = t.rail ? (t.rail.phase === 'beam' ? 1 : 0) : t.hasFired ? clamp((t.railCd - RAIL_COOL_EARLY) / span, 0, 1) : 0;
}
function railThink(t, dt) {
  railThinkInner(t, dt); railHeat(t);
}
function railThinkInner(t, dt) {
  const c = t.cfg;
  if (t.railCd === undefined) t.railCd = 1 + rand() * 1.5;
  if (t.rail) {
    t.rail.t -= dt; t.turret = t.rail.ang;
    if (t.rail.phase === 'aim') { if (t.rail.t <= 0) { t.rail = { phase: 'beam', t: c.railBeam || 1, ang: t.rail.ang }; railFireFx(t); railBreak(t); railHits(t); } }
    else { railHits(t); if (t.rail.t <= 0) { t.rail = null; t.railCd = c.railCooldown || 5; t.hasFired = true; } }
    return;
  }
  t.railCd -= dt;
  const want = Math.atan2(player.y - t.y, player.x - t.x), turn = c.turret * dt;
  t.turret += clamp(angDiff(want, t.turret), -turn, turn);
  // lock on: the aim is fixed from here, so stepping out of the blinking line is how you dodge it
  const ready = t.railCd <= 0 && player.alive && Math.abs(angDiff(want, t.turret)) < 0.04 && railSafe(t);
  t.railBlocked = ready && !railLineClear(t, t.turret);
  if (t.railBlocked) {   // another railgun is in the way: hold fire, and after a second pick somewhere else to stand
    t.railBlockT = (t.railBlockT || 0) + dt; if (t.railBlockT > 1) { t.railBlockT = 0; t.thinkT = 0; t.path = []; }
  } else if (ready) { t.railBlockT = 0; t.rail = { phase: 'aim', t: c.railAim || 1, ang: t.turret, beeps: 0 }; }
}
// Before a railgun stops to charge, it makes sure nothing will hit it while it stands still: no bullet on course to
// reach it before its beam ends (charge + beam time), no mine about to catch it, and not standing in another
// railgun's line. Until then it keeps dodging and moving as normal.
function railSafe(t) {
  if (t.railWary || inMineDanger(t)) return false;
  const look = (t.cfg.railAim || 1) + (t.cfg.railBeam || 0.75);
  for (const b of bullets) {
    if (b.dead) continue;
    const dx = t.x - b.x, dy = t.y - b.y, v2 = b.vx * b.vx + b.vy * b.vy; if (!v2) continue;
    const tca = (dx * b.vx + dy * b.vy) / v2; if (tca < 0 || tca > look) continue;
    if (Math.hypot(b.x + b.vx * tca - t.x, b.y + b.vy * tca - t.y) < t.r + 10) return false;
  }
  return true;
}
function railHits(t) {   // the beam stays deadly for its whole second: anything in it is destroyed
  const [x0, y0, x1, y1] = railLine(t);
  for (const o of tanks) if (o !== t && o.alive && segDist(o.x, o.y, x0, y0, x1, y1) < o.r + RAIL_HALF) killTank(o, t);
  for (const b of bullets) if (!b.dead && !b.cannon && segDist(b.x, b.y, x0, y0, x1, y1) < RAIL_HALF + 3) b.dead = true;   // cannonballs pass through beams
}
function railBreak(t) {   // the beam smashes every sandcastle along its line (bricks and holes are untouched)
  const [x0, y0, x1, y1] = railLine(t), L = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
  for (let d = 0; d <= L; d += 6) for (const w of [-RAIL_HALF, 0, RAIL_HALF]) {
    const x = x0 + (x1 - x0) * d / L + nx * w, y = y0 + (y1 - y0) * d / L + ny * w, c = Math.floor(x / CELL), r = Math.floor(y / CELL);
    if (c >= 0 && r >= 0 && c < COLS && r < ROWS && grid[r][c] === 2) { grid[r][c] = 0; wallsDirty = true; gridVersion++; crateDebrisFx(c * CELL + CELL / 2, r * CELL + CELL / 2); }
  }
}
function railFireFx(t) {   // also used by multiplayer clients
  const [x0, y0, x1, y1] = railLine(t), n = Math.floor(Math.hypot(x1 - x0, y1 - y0) / 45);
  shake = Math.max(shake, 12);
  for (let i = 0; i <= n; i++) { const k = n ? i / n : 0; puff(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, 3, '#c8fbff', 90, 0.45, 3, { z: 14, glow: true }); }
  puff(x0, y0, 14, '#e8fdff', 160, 0.4, 4, { z: 16, glow: true }); ring(x0, y0, 30);   // muzzle blast
  // the shot: a deep bass thump, a blast of noise, a sharp crack and a long falling zap, all at once
  beep(150, 0.6, 'sine', 0.22, 32); beep(95, 0.45, 'triangle', 0.14, 28);
  boom(0.5, 0.9);
  beep(3200, 0.05, 'square', 0.06, 1200);
  beep(1800, 0.7, 'sawtooth', 0.07, 60);
}
// railgun aim lines and beams, drawn over the board at barrel height
const RAIL_Z = 16;
function drawRails() {
  for (const t of tanks) {
    if (!t.alive || !t.rail) continue;
    const [x0, y0, x1, y1] = railLine(t);
    ctx.save(); ctx.lineCap = 'round';
    if (t.rail.phase === 'aim') {
      // Blue, pulsing to red: 2 pulses a second at first, 7 just before it fires (cycles = the integral of that rate).
      const A = t.cfg.railAim || 1, e = clamp(A - t.rail.t, 0, A), k = e / A, cyc = 2 * e + 2.5 * e * e / A;
      const d = Math.abs((cyc % 1) - 0.5), m = d < 0.12 ? 1 : d < 0.3 ? 1 - (d - 0.12) / 0.18 : 0;   // 1 = red, with a short fade each way
      const n = Math.floor(cyc + 0.5);   // one beep at the peak of each red pulse, so they speed up with it
      if (n > (t.rail.beeps || 0)) { t.rail.beeps = n; beep(1000 + 500 * k, 0.07, 'square', 0.03 + 0.03 * k); }
      // muted blue (88,128,186) fading to muted red (186,84,78); and it widens
      const r = Math.round(88 + 98 * m), g = Math.round(128 - 44 * m), b = Math.round(186 - 108 * m), w = 1 + 11 * k;   // width: a thin 1px thread growing to 12px by the time it fires
      ctx.beginPath(); ctx.moveTo(x0, y0 - RAIL_Z); ctx.lineTo(x1, y1 - RAIL_Z);
      ctx.strokeStyle = `rgba(${r},${g},${b},.16)`; ctx.lineWidth = w * 2.2; ctx.stroke();   // soft glow
      ctx.strokeStyle = `rgba(${r},${g},${b},${0.42 + 0.18 * m})`; ctx.lineWidth = w; ctx.stroke();
    } else {
      const k = clamp(t.rail.t / (t.cfg.railBeam || 1), 0, 1), w = 1 + 0.15 * Math.sin(gameTime * 60);
      ctx.strokeStyle = `rgba(24,179,201,${0.35 * k + 0.1})`; ctx.lineWidth = 18 * w; ctx.beginPath(); ctx.moveTo(x0, y0 - RAIL_Z); ctx.lineTo(x1, y1 - RAIL_Z); ctx.stroke();
      ctx.strokeStyle = `rgba(160,245,255,${0.6 * k + 0.2})`; ctx.lineWidth = 8 * w; ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${0.8 * k + 0.2})`; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.restore();
  }
}
