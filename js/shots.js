'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Shots: explosions, ricochets, bullets and mines each frame ----------
function explode(x, y, owner, spareOwner, R = MINE_R) {   // spareOwner: a boss missile doesn't hurt the boss; R: blast radius
  if (R === MINE_R) mineBlastFx(x, y, owner); else { shake = Math.max(shake, 8); ring(x, y, R + 6); puff(x, y, 20, '#ffe08a', 150, 0.45, 5, { z: 8, glow: true }); puff(x, y, 14, '#ece4d6', 50, 1.2, 8, { z: 10, grow: 16, vz: 25 }); scorch(x, y, R * 0.75); boom(0.35, 0.8); }
  for (const t of tanks) if (t.alive && !(spareOwner && t === owner) && Math.hypot(t.x - x, t.y - y) < R + t.r * 0.4) {
    if (!t.isPlayer && !t.human && owner && !owner.isPlayer && !owner.human) friendlyStats.mine++;
    killTank(t, owner, BOSS.mineHits);   // a mine counts as several hits on the boss
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c] === 2) {
    const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
    if (Math.hypot(cx - x, cy - y) < R + 12) { grid[r][c] = 0; wallsDirty = true; gridVersion++; crateDebrisFx(cx, cy); }
  }
  for (const b of bullets) if (!b.dead && Math.hypot(b.x - x, b.y - y) < R) b.dead = true;
  for (const m of mines) if (!m.dead && Math.hypot(m.x - x, m.y - y) < R + 10) m.fuse = Math.min(m.fuse, m.age + 0.12);
}

function bounce(b) {
  if (b.bounces <= 0) { b.dead = true; puff(b.x, b.y, 5, '#efe7da', 40, 0.35, 3, { z: 10, grow: 6 }); return; }
  b.bounces--; puff(b.x, b.y, 3, '#fff3c0', 50, 0.12, 2, { z: 10, glow: true }); beep(b.owner.isPlayer ? 300 : 240, 0.04, 'triangle', 0.025);
}

function updateBullets(dt) {
  for (const b of bullets) {
    if (b.dead) continue;
    b.age += dt;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vy) * dt / 3));
    const sx = Math.abs(b.vx * dt / steps), sy = Math.abs(b.vy * dt / steps);
    for (let i = 0; i < steps && !b.dead; i++) {
      const nx = b.x + (b.vx > 0 ? sx : -sx);
      if (bulletSolid(nx, b.y)) { b.vx = -b.vx; bounce(b); } else b.x = nx;
      if (b.dead) break;
      const ny = b.y + (b.vy > 0 ? sy : -sy);
      if (bulletSolid(b.x, ny)) { b.vy = -b.vy; bounce(b); } else b.y = ny;
      if (b.dead) break;
      for (const t of tanks) if (t.alive && Math.hypot(t.x - b.x, t.y - b.y) < t.r + 3 && !(b.cannon && t === b.owner)) {
        b.dead = true;
        if (!t.isPlayer && !t.human && b.owner && !b.owner.isPlayer && !b.owner.human) friendlyStats[b.bounces < b.owner.cfg.bounces ? 'ricochet' : 'straight']++;
        killTank(t, b.owner); break;
      }
      if (b.dead) break;
      for (const m of mines) if (!m.dead && mineHit(m, b)) { b.dead = true; m.fuse = Math.min(m.fuse, m.age); break; }
    }
    if (!b.dead) {
      trailFx(b);
    }
  }
  for (let i = 0; i < bullets.length; i++) { const a = bullets[i]; if (a.dead) continue;
    for (let j = i + 1; j < bullets.length; j++) { const b = bullets[j]; if (b.dead) continue;
      if (Math.abs(a.x - b.x) < 8 && Math.abs(a.y - b.y) < 8) {
        if (a.cannon && b.cannon) continue;   // cannonballs only break to mines and Kamikaze blasts: they plow through other shots
        if (a.cannon || b.cannon) { const s = a.cannon ? b : a; s.dead = true; puff(s.x, s.y, 5, '#efe7da', 40, 0.3, 3, { z: 10, grow: 5 }); beep(300, 0.04, 'triangle', 0.025); if (s === a) break; continue; }
        a.dead = b.dead = true; const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; puff(x, y, 8, '#fff3c0', 90, 0.2, 3, { z: 10, glow: true }); puff(x, y, 4, '#efe7da', 30, 0.5, 4, { z: 10, grow: 8 }); beep(700, 0.05, 'square', 0.03, 300); break; } } }
  bullets = bullets.filter(b => !b.dead);
}

function updateMines(dt) {
  updateFields(dt); updateMissiles(dt);
  for (const m of mines) {
    if (m.dead) continue;
    m.age += dt;
    // proximity trigger: any tank but the owner, except that enemy tanks don't set off enemy mines
    // (an enemy mine still goes off when its fuse runs out, which can catch a careless ally)
    if (m.age > 0.8) for (const t of tanks) if (t.alive && t !== m.owner && !(isEnemySide(t) && isEnemySide(m.owner)) && Math.hypot(t.x - m.x, t.y - m.y) < 36) { if (m.fuse > m.age + 0.3) { m.fuse = m.age + 0.3; beep(1200, 0.08, 'square', 0.03); } }
    if (m.age >= m.fuse) { m.dead = true; explode(m.x, m.y, m.owner); }
  }
  mines = mines.filter(m => !m.dead);
}
