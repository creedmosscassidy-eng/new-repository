'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Movement ----------
function collideGrid(t) {
  for (let k = 0; k < 2; k++) {
    const c0 = Math.floor((t.x - t.r) / CELL), c1 = Math.floor((t.x + t.r) / CELL), r0 = Math.floor((t.y - t.r) / CELL), r1 = Math.floor((t.y + t.r) / CELL);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (!tankBlockCell(c, r)) continue;
      const cx = clamp(t.x, c * CELL, c * CELL + CELL), cy = clamp(t.y, r * CELL, r * CELL + CELL);
      const dx = t.x - cx, dy = t.y - cy, d = Math.hypot(dx, dy);
      if (d < t.r && d > 0.0001) { t.x += dx / d * (t.r - d); t.y += dy / d * (t.r - d); }
    }
  }
  t.x = clamp(t.x, t.r, W - t.r); t.y = clamp(t.y, t.r, H - t.r);
}

function drive(t, dx, dy, dt) {
  const slowed = t.slowT > 0; if (slowed) t.slowT -= dt;   // shocked by a Taser beam or patch: half speed
  const sp = t.cfg.speed * TANK_SPEED_SCALE * (t.speedMul ?? 1) * (slowed ? SHOCK_SLOW : 1); let rev = false;
  if (sp > 0 && (dx || dy)) {
    const want = Math.atan2(dy, dx);
    let diff = angDiff(want, t.body);
    if (Math.abs(diff) > Math.PI / 2) { diff = angDiff(want + Math.PI, t.body); rev = true; }
    const turn = t.cfg.turnRate * dt; t.body += clamp(diff, -turn, turn);
    const rem = angDiff(want + (rev ? Math.PI : 0), t.body), f = Math.max(0, Math.cos(rem)) ** 3;
    const dir = t.body + (rev ? Math.PI : 0);
    t.vx = Math.cos(dir) * sp * f; t.vy = Math.sin(dir) * sp * f;
  } else { t.vx = 0; t.vy = 0; }
  const ox = t.x, oy = t.y;
  t.x += t.vx * dt; t.y += t.vy * dt;
  collideGrid(t);
  const moved = Math.hypot(t.x - ox, t.y - oy);
  t.trackPhase = (t.trackPhase + (rev ? -moved : moved)) % 1000;
  treadMarks(t, moved);
}
// A shot hits a mine where they LOOK like they touch: shots are drawn floating ~11px above their shadow,
// and the mine's dome sits ~4px above its base, so compare the drawn positions (plus the ground check).
const MINE_HIT_R = 14;
function mineHit(m, b) {
  if (Math.hypot(m.x - b.x, m.y - b.y) < MINE_HIT_R) return true;              // shadows overlap
  return Math.hypot(m.x - b.x, (m.y - 4) - (b.y - 11)) < MINE_HIT_R;            // drawn shapes overlap
}
function treadMarks(t, moved) {
  t.trackAcc += moved;
  if (t.trackAcc > 7) {
    t.trackAcc = 0;
    // little divots pressed into the sand: a shaded dip with a sunlit lip of pushed-up sand
    treadStamp(dctx, t, t.cfg.stealth ? 0.3 : 0.22);
  }
}

function separateTanks() {
  for (let i = 0; i < tanks.length; i++) for (let j = i + 1; j < tanks.length; j++) {
    const a = tanks[i], b = tanks[j]; if (!a.alive || !b.alive) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
    if (d < min && d > 0.001) {
      const p = (min - d) / 2, nx = dx / d, ny = dy / d;
      const am = a.cfg.speed > 0 ? 1 : 0, bm = b.cfg.speed > 0 ? 1 : 0, tot = am + bm || 1;
      a.x -= nx * p * 2 * am / tot; a.y -= ny * p * 2 * am / tot; b.x += nx * p * 2 * bm / tot; b.y += ny * p * 2 * bm / tot;
      collideGrid(a); collideGrid(b);
    }
  }
}

// ---------- Enemy AI ----------
// How enemies treat their allies when planning a shot:
//  - before the shot's first bounce they keep a margin around allies, allowing for where a moving ally is heading
//  - after a ricochet they do NOT look for allies, so bank shots can still hit a teammate by accident
//  - they never take a shot that would come back into themselves
const ALLY_MARGIN = 12;          // extra px of clearance around allies on the first straight leg
const CARELESS_CHANCE = 0.08;    // share of shots that skip the ally check entirely (a little friendly fire)
// Returns {hit: 'player' | 'ally' | 'self', len} for the first thing the shot would reach, or null.
function simulateShot(t, ang, bounces, target) {
  let x = t.x, y = t.y; const S = 6; let vx = Math.cos(ang) * S, vy = Math.sin(ang) * S, b = bounces, len = 0, bounced = false;
  const spd = t.cfg && t.cfg.bulletSpeed ? shotSpeed(t.cfg) : 200;
  for (let i = 0; i < 380; i++) {
    const nx = x + vx; if (bulletSolid(nx, y)) { if (b <= 0) return null; b--; vx = -vx; bounced = true; } else x = nx;
    const ny = y + vy; if (bulletSolid(x, ny)) { if (b <= 0) return null; b--; vy = -vy; bounced = true; } else y = ny;
    len += S;
    if (target && Math.hypot(target.x - x, target.y - y) < 17) return { hit: 'player', len };
    // a mine in the way goes off where the shot meets it: never set one off next to yourself or a teammate
    // (tanks used to drop a mine mid-fight and shoot straight through it); catching the player in it is fair game
    for (const m of mines) {
      if (Math.hypot(m.x - x, m.y - y) > MINE_HIT_R + 4) continue;
      if (Math.hypot(t.x - m.x, t.y - m.y) < MINE_R + t.r + 8) return { hit: 'self', len };
      if (tanks.some(o => o.alive && o !== t && !o.isPlayer && isEnemySide(o) === isEnemySide(t) && Math.hypot(o.x - m.x, o.y - m.y) < MINE_R + o.r)) return { hit: 'ally', len };
      return player.alive && Math.hypot(player.x - m.x, player.y - m.y) < MINE_R ? { hit: 'player', len } : null;
    }
    for (const o of tanks) {
      if (!o.alive) continue;
      if (o === t) { if (len >= 40 && Math.hypot(o.x - x, o.y - y) < o.r + 4) return { hit: 'self', len }; continue; }
      if (o.isPlayer) { if (Math.hypot(o.x - x, o.y - y) < o.r + 4) return { hit: 'player', len }; continue; }
      if (bounced) continue;                                   // allies are only checked before the first ricochet
      const tt = len / spd, ax = o.x + (o.vx || 0) * tt, ay = o.y + (o.vy || 0) * tt;
      if (Math.hypot(ax - x, ay - y) < o.r + 4 + ALLY_MARGIN) return { hit: 'ally', len };
    }
  }
  return null;
}

// Aiming module. Behaviour comes from config: aimChance (attention), lead (prediction),
// rays (bank-shot search), spread (accuracy). Sets t.aimMode / t.aimPoint for the debug panel.
function findShot(t) {
  if (!player.alive) return null;
  const c = t.cfg;
  if (c.aimChance !== undefined && rand() > c.aimChance) { t.aimMode = 'distracted'; t.aimPoint = null; return null; }
  let tx = player.x, ty = player.y;
  if (c.lead) { const tt = Math.hypot(tx - t.x, ty - t.y) / shotSpeed(c); tx = clamp(tx + player.vx * tt, 0, W); ty = clamp(ty + player.vy * tt, 0, H); }
  t.aimPoint = { x: tx, y: ty };
  const a0 = Math.atan2(ty - t.y, tx - t.x);
  const s0 = simulateShot(t, a0, 0, c.lead ? { x: tx, y: ty } : null);
  if (s0 && s0.hit === 'player') { t.aimMode = c.lead ? 'leading shot' : 'direct shot'; return a0 + (rand() - 0.5) * c.spread; }
  if (c.bounces > 0 && c.rays > 0) {
    // predictive tanks aim bank shots at where you will be when the (longer) ricochet path arrives
    let pt = null;
    if (c.lead) { const tt = Math.hypot(player.x - t.x, player.y - t.y) * 1.6 / shotSpeed(c); pt = { x: clamp(player.x + player.vx * tt, 0, W), y: clamp(player.y + player.vy * tt, 0, H) }; }
    let bestA = null, bestL = 1e9; const off = rand() * Math.PI * 2;
    for (let k = 0; k < c.rays; k++) {
      const a = off + k * Math.PI * 2 / c.rays, s = simulateShot(t, a, c.bounces, pt);
      if (s && s.hit === 'player' && s.len < bestL) { bestL = s.len; bestA = a; }
    }
    if (bestA !== null) { t.aimMode = c.lead ? 'predictive ricochet' : 'ricochet shot'; t.aimPoint = pt || { x: player.x, y: player.y }; return bestA + (rand() - 0.5) * c.spread * 0.5; }
  }
  t.aimMode = 'no clear shot';
  return null;
}

// Keeper: aim to meet an incoming player bullet head-on
function findIntercept(t) {
  const s = shotSpeed(t.cfg); let best = null, bestT = 1e9;
  for (const b of bullets) {
    if (!b.owner.isPlayer || b.age < 0.15) continue;          // short reaction delay
    const dx = t.x - b.x, dy = t.y - b.y, v2 = b.vx * b.vx + b.vy * b.vy;
    const tca = (dx * b.vx + dy * b.vy) / v2; if (tca < 0 || tca > 1.4) continue;
    if (Math.hypot(b.x + b.vx * tca - t.x, b.y + b.vy * tca - t.y) > 45) continue; // not headed at us
    const px = -dx, py = -dy, a = v2 - s * s, bq = 2 * (px * b.vx + py * b.vy), cq = px * px + py * py;
    let T;
    if (Math.abs(a) < 1e-6) T = -cq / bq;
    else { const disc = bq * bq - 4 * a * cq; if (disc < 0) continue; const rs = [(-bq - Math.sqrt(disc)) / (2 * a), (-bq + Math.sqrt(disc)) / (2 * a)].filter(x => x > 0); T = rs.length ? Math.min(...rs) : NaN; }
    if (!(T > 0) || T > tca + 0.2) continue;
    const ix = b.x + b.vx * T, iy = b.y + b.vy * T;
    if (Math.hypot(ix - t.x, iy - t.y) < 30) continue;
    if (T < bestT) { bestT = T; best = Math.atan2(iy - t.y, ix - t.x); }
  }
  return best;
}

function mineIsThreat(t, m) { return t.cfg.smart || !m.owner.isPlayer; }

function inMineDanger(t) {
  return mines.some(m => mineIsThreat(t, m) && Math.hypot(t.x - m.x, t.y - m.y) < MINE_R + 22);
}

// Straight-line escape, used only when no escape path exists
function mineFlee(t) {
  let fx = 0, fy = 0;
  for (const m of mines) {
    if (!mineIsThreat(t, m)) continue;
    const dx = t.x - m.x, dy = t.y - m.y, d = Math.hypot(dx, dy);
    if (d >= MINE_R + 22) continue;
    if (d < 1) { fx -= Math.cos(t.body); fy -= Math.sin(t.body); } // sitting on it: back away
    else { fx += dx / d; fy += dy / d; }
  }
  const l = Math.hypot(fx, fy); if (l < 0.001) return { x: -Math.cos(t.body), y: -Math.sin(t.body) };
  return { x: fx / l, y: fy / l };
}

// Path to the nearest square outside every mine's blast zone (walks through danger to get out)
function planFlee(t) {
  const sc = clamp(Math.floor(t.x / CELL), 0, COLS - 1), sr = clamp(Math.floor(t.y / CELL), 0, ROWS - 1);
  const danger = dangerSet(t), start = sr * COLS + sc, prev = new Map([[start, -1]]), q = [start];
  const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  let goal = null;
  while (q.length && goal === null) {
    const k = q.shift(), c = k % COLS, r = (k - c) / COLS;
    for (const [dc, dr] of dirs) {
      const nc = c + dc, nr = r + dr; if (tankBlockCell(nc, nr)) continue;
      if (dc && dr && (tankBlockCell(c + dc, r) || tankBlockCell(c, r + dr))) continue;
      const nk = nr * COLS + nc; if (prev.has(nk)) continue;
      prev.set(nk, k); q.push(nk);
      if (!danger.has(nk)) { goal = nk; break; }
    }
  }
  const path = [];
  while (goal !== null && goal !== undefined && goal !== -1 && goal !== start) { const c = goal % COLS, r = (goal - c) / COLS; path.unshift({ x: c * CELL + 20, y: r * CELL + 20 }); goal = prev.get(goal); }
  t.path = path;
}

function findThreat(t) {
  let best = null, bestT = 1e9;
  const chance = t.cfg.dodgeChance === undefined ? 1 : t.cfg.dodgeChance;
  for (const b of bullets) {
    if (b.owner === t && b.age < 0.4) continue;
    if (chance < 1) {   // decided once per bullet: a shot it doesn't notice stays unnoticed
      if (!t.noticed) t.noticed = new WeakMap();
      let n = t.noticed.get(b); if (n === undefined) { n = rand() < chance; t.noticed.set(b, n); }
      if (!n) continue;
    }
    const dx = t.x - b.x, dy = t.y - b.y, v2 = b.vx * b.vx + b.vy * b.vy;
    const tca = (dx * b.vx + dy * b.vy) / v2;
    if (tca < 0 || tca > 0.75) continue;
    const cx = b.x + b.vx * tca - t.x, cy = b.y + b.vy * tca - t.y, miss = Math.hypot(cx, cy);
    if (miss < t.r + 16 && tca < bestT) {
      bestT = tca;
      if (miss < 1) { const l = Math.sqrt(v2); best = { x: -b.vy / l, y: b.vx / l }; } else best = { x: -cx / miss, y: -cy / miss };
    }
  }
  return best;
}

function dangerSet(t) {
  const s = new Set();
  for (const [x0, y0, x1, y1] of railLines(t)) {   // squares along rail lines (see railLines) are off-limits too
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (segDist(c * CELL + 20, r * CELL + 20, x0, y0, x1, y1) < CELL * 0.75) s.add(r * COLS + c);
  }
  for (const m of mines) { if (!mineIsThreat(t, m)) continue;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (Math.hypot(c * CELL + 20 - m.x, r * CELL + 20 - m.y) < MINE_R + 20) s.add(r * COLS + c); }
  return s;
}

function planPath(t) {
  const sc = clamp(Math.floor(t.x / CELL), 0, COLS - 1), sr = clamp(Math.floor(t.y / CELL), 0, ROWS - 1);
  const danger = dangerSet(t), start = sr * COLS + sc;
  const prev = new Map([[start, -1]]), depth = new Map([[start, 0]]), q = [start];
  const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  while (q.length) {
    const k = q.shift(), c = k % COLS, r = (k - c) / COLS;
    for (const [dc, dr] of dirs) {
      const nc = c + dc, nr = r + dr; if (tankBlockCell(nc, nr)) continue;
      if (dc && dr && (tankBlockCell(c + dc, r) || tankBlockCell(c, r + dr))) continue;
      const nk = nr * COLS + nc; if (prev.has(nk) || danger.has(nk)) continue;
      prev.set(nk, k); depth.set(nk, depth.get(k) + 1); q.push(nk);
    }
  }
  // Movement personality: which squares count as a good place to go
  const pc = player.x / CELL, pr = player.y / CELL, mode = t.moveMode || t.cfg.move || 'wander';   // moveMode: a Taser switching between chasing and fleeing
  let cands = [];
  for (const [k, d] of depth) {
    const c = k % COLS, r = (k - c) / COLS, pd = Math.hypot(c + 0.5 - pc, r + 0.5 - pr);
    let ok;
    switch (mode) {
      case 'patrol':     ok = d >= 1 && d <= 3; break;                                  // short hops
      case 'defensive':  ok = pd >= 4 && pd <= 9 && d <= 8 && hasCover(c, r); break;    // hug blocks, mid range
      case 'keepaway':   ok = pd > 6.5 && d >= 1 && d <= 9; break;                      // hold distance
      case 'aggressive': ok = pd > 2.5 && pd < 6.5 && d >= 1; break;                    // close in
      case 'hunter':     ok = pd > 1.8 && pd < 4.5 && d >= 1; break;                    // get right on top of you
      case 'charge':     ok = pd < 1.6 && d >= 1; break;                                // ram you (Kamikaze)
      default:           ok = d >= 2 && d <= 7 && pd > 2.5;                             // roam
    }
    if (ok) cands.push(k);
  }
  if (!cands.length && mode === 'charge') {   // can't reach you: get as close as it can
    const pdOf = k => Math.hypot(k % COLS + 0.5 - pc, Math.floor(k / COLS) + 0.5 - pr);
    cands = [...depth.keys()].sort((a, b) => pdOf(a) - pdOf(b)).slice(0, 3);
  }
  if (!cands.length) cands = [...depth.keys()];
  const nearest = { aggressive: 6, hunter: 4, charge: 2 }[mode];
  if (nearest && cands.length > nearest) { cands.sort((a, b) => depth.get(a) - depth.get(b)); cands = cands.slice(0, nearest); }
  let goal = cands[Math.floor(rand() * cands.length)];
  const path = [];
  while (goal !== undefined && goal !== -1 && goal !== start) { const c = goal % COLS, r = (goal - c) / COLS; path.unshift({ x: c * CELL + 20, y: r * CELL + 20 }); goal = prev.get(goal); }
  t.path = path;
}

function hasCover(c, r) {
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const v = cellAt((c + dc) * CELL + 20, (r + dr) * CELL + 20); if ((dc || dr) && (v === 1 || v === 2)) return true; }
  return false;
}
// corridor or corner: few ways in or out, so a mine here really blocks the route
function isChokepoint(t) {
  const c = Math.floor(t.x / CELL), r = Math.floor(t.y / CELL);
  let open = 0, solid = 0;
  for (const [dc, dr] of [[1,0],[-1,0],[0,1],[0,-1]]) if (!tankBlockCell(c + dc, r + dr)) open++;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dc || dr) && tankBlockCell(c + dc, r + dr)) solid++;
  return open <= 2 || solid >= 3;
}
const MOVE_LABEL = { patrol: 'patrolling', defensive: 'taking cover', keepaway: 'keeping distance', aggressive: 'pursuing', hunter: 'hunting', wander: 'roaming', charge: 'charging at you' };

// The one shared enemy brain. Each part (movement, mines, aiming, firing) reads its numbers from t.cfg.
function updateEnemy(t, dt) {
  const c = t.cfg;
  t.reveal = Math.max(0, t.reveal - dt * 1.25);
  let mx = 0, my = 0, moveState = c.speed > 0 ? 'idle' : 'stationary';
  const follow = () => { while (t.path.length) { const p = t.path[0], dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy); if (d < 8) { t.path.shift(); continue; } mx = dx / d; my = dy / d; return true; } return false; };
  // --- movement
  if (c.speed > 0) {
    if (t.unstickT > 0) { t.unstickT -= dt; mx = t.unstickX; my = t.unstickY; moveState = 'getting unstuck'; }
    else {
      const threat = c.dodge ? findThreat(t) : null, rl = railEscape(t);
      if (rl) { mx = rl.x; my = rl.y; t.path = []; moveState = 'getting out of a rail line'; }   // top priority: a beam is coming or firing
      else if (threat) { mx = threat.x; my = threat.y; t.fleeing = false; moveState = 'dodging'; }
      else if (inMineDanger(t)) {
        moveState = 'escaping mine';
        if (!t.fleeing || !t.path.length) { planFlee(t); t.fleeing = true; }
        if (!follow()) { const f = mineFlee(t); mx = f.x; my = f.y; }
      } else {
        if (t.fleeing) { t.fleeing = false; t.thinkT = 0; t.path = []; }
        t.thinkT -= dt;
        if (t.thinkT <= 0 || !t.path.length) { planPath(t); t.thinkT = (c.rethink || 2) * (0.6 + rand() * 0.8); }
        if (follow()) moveState = MOVE_LABEL[c.move] || 'moving';
      }
    }
  }
  if (c.kamikaze && player.alive && !(t.unstickT > 0) && !t.railWary) {   // close in: forget the route and go straight at you
    const d = dist(t, player); if (d < 110) { mx = (player.x - t.x) / d; my = (player.y - t.y) / d; moveState = 'charging'; }
  }
  if (t.rail) { mx = my = 0; moveState = 'charging the railgun'; }   // stands still while it aims and fires (this overrides dodging)
  const ox = t.x, oy = t.y;
  drive(t, mx, my, dt);
  // --- anti-stuck: wanted to move but barely did for a while -> back off at an angle and re-plan
  if (c.speed > 0 && (mx || my)) {
    const moved = Math.hypot(t.x - ox, t.y - oy);
    t.stuckT = moved < c.speed * dt * 0.15 ? (t.stuckT || 0) + dt : Math.max(0, (t.stuckT || 0) - dt * 2);
    if (t.stuckT > 0.7) { t.stuckT = 0; t.path = []; t.thinkT = 0; const a = t.body + Math.PI + (rand() - 0.5) * 1.6; t.unstickX = Math.cos(a); t.unstickY = Math.sin(a); t.unstickT = 0.35; }
  }
  t.target = t.path.length ? t.path[t.path.length - 1] : null;
  // --- mines
  if (c.mines) {
    t.mineCd -= dt;
    if (t.mineCd <= 0) {
      t.mineCd = 0.6;                       // conditions not right: check again shortly
      const pd = dist(t, player);
      const allyNear = tanks.some(o => o !== t && o.alive && isEnemySide(o) && dist(o, t) < MINE_R + 30);   // don't mine next to a teammate
      const can = ownMines(t) < c.mines && pd > 85 && !allyNear && !mines.some(m => dist(m, t) < 100) && !inMineDanger(t);
      const want = c.mineStyle === 'strategic' ? (isChokepoint(t) || pd < 260 || rand() < 0.12)   // block routes / zone the player
                 : c.mineStyle === 'pressure'  ? pd < 230                                          // drop them on the chase
                 : rand() < 0.35;
      if (can && want) { layMine(t); t.mineCd = (c.mineCooldown || 3) * (0.7 + rand() * 0.6); t.thinkT = 0; t.path = []; }
    }
  }
  // --- special weapons (no ordinary shots)
  if (c.kamikaze) { kamikazeThink(t, dt); t.behavior = `${moveState} · ${t.fuse > 0 ? 'about to blow!' : 'no gun'}`; return; }
  if (c.weapon === 'rail') { railThink(t, dt); t.behavior = `${moveState} · ${t.rail ? (t.rail.phase === 'aim' ? 'locked on' : 'firing beam') : t.railBlocked ? 'another railgun is in the way' : t.railCd <= 0 && !railSafe(t) ? 'waiting until it\'s safe to fire' : 'tracking you'}`; return; }
  if (c.weapon === 'cannons') { bossThink(t, dt); t.behavior = { rev: 'rev-up spin', steady: 'steady volleys', halt: 'changing direction' }[t.atk] || 'turning'; return; }
  if (c.weapon === 'taser') { taserThink(t, dt); t.behavior = `${t.taserState === 'flee' ? 'running off' : moveState} · ${t.zap ? 'zapping you' : t.taserState === 'flee' ? 'recharging' : 'closing in'}`; return; }
  if (c.weapon === 'none') { t.turret = t.body; t.behavior = `${moveState} · no gun`; return; }
  // --- aiming
  t.aimT -= dt;
  t.interceptCd = (t.interceptCd || 0) - dt;
  let intercepting = false;
  if (c.intercept) { const ia = findIntercept(t); if (ia !== null) { t.aim = ia; t.aimT = 0.25; intercepting = true; } }
  if (!intercepting && t.aimT <= 0) { t.aimT = c.aim * (0.7 + rand() * 0.6); t.aim = findShot(t); }
  let want;
  if (t.aim !== null) want = t.aim;
  else { t.idleT -= dt; if (t.idleT <= 0) { t.idleT = 1 + rand() * 2; t.idle = Math.atan2(player.y - t.y, player.x - t.x) + (rand() - 0.5) * 2.2; } want = t.idle; }
  const d = angDiff(want, t.turret), turn = c.turret * dt;
  if (!t.windup) t.turret += clamp(d, -turn, turn);   // aim is locked while a rocket winds up, so the warning is honest
  // --- firing (never more than maxBullets of its own on screen)
  t.fireCd -= dt;
  // rockets are fast, so they wind up first: the barrel glows for a moment and the player can see where it will come from
  if (t.windup > 0) { t.windup -= dt; if (t.windup <= 0) { t.windup = 0; if (player.alive) { fire(t); t.fireCd = c.fireRate * (0.7 + rand() * 0.6); if (c.burst && c.maxBullets > 1 && rand() < c.burst) t.fireCd *= 0.3; } } }
  const ready = intercepting ? t.interceptCd <= 0 : t.fireCd <= 0;
  if (!t.windup && t.aim !== null && Math.abs(angDiff(want, t.turret)) < (intercepting ? 0.08 : 0.05) && ready && ownBullets(t) < c.maxBullets && player.alive) {
    const s = simulateShot(t, t.turret, c.bounces, null);
    const blocked = s && (s.hit === 'self' || (s.hit === 'ally' && rand() >= CARELESS_CHANCE));
    if (!blocked && c.rocket && !intercepting) { t.windup = ROCKET_WINDUP; beep(200, ROCKET_WINDUP, 'sawtooth', 0.012, 640); }
    else if (!blocked) {
      fire(t);
      if (intercepting) { t.interceptCd = 0.9; t.fireCd = Math.max(t.fireCd, 0.6); }
      else { t.fireCd = c.fireRate * (0.7 + rand() * 0.6); if (c.burst && c.maxBullets > 1 && rand() < c.burst) t.fireCd *= 0.3; }
    }
    else t.aim = null;
  }
  const aimState = intercepting ? 'intercepting your shot' : t.aim !== null ? (t.aimMode || 'aiming') : (t.aimMode === 'distracted' ? 'distracted' : 'scanning');
  t.behavior = `${moveState} · ${aimState}`;
}
