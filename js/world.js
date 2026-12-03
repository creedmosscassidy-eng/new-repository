'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- World ----------
let grid = [], tanks = [], bullets = [], mines = [], parts = [], player = null;
let fields = [];   // Taser shock patches on the ground { x, y, t }
let mission = 1, lives = 3, score = 0, best = +(store.get('rb_best') || 0);
// Flawless bonus: clear a mission without losing a tank -> +1 spare tank (max MAX_SPARES)
const MAX_SPARES = 5;
let diedThisMission = false, clearBonus = '';
// Level select: practise one mission on its own (dying retries; no lives, bonuses or best score)
let selectMode = false;
// Shelf: play a shelved mission on its own (dev console "shelf <n>"); works like practice, back to the menu when cleared
let shelfMode = false, shelfRows = null;
const LEVEL_SELECT_COUNT = CAMPAIGN_LENGTH;
// Music Lab: empty arena for testing the soundtrack; spawn/destroy tanks from the debug panel.
let labMode = false, labKind = 'music', freezeAI = false, godMode = false, gameStarted = false, showStealth = false, aiOverlay = true;
const LAB_MAP = ['......................','......................','...##............##...','......................','......................','......................','.P....................','......................','......................','......................','...##............##...','......................','......................'];
let customMode = false, customLevel = null;   // a Level Builder test run
let runKills = {}, runDeaths = 0, runShots = 0, runMines = 0, bestAtStart = 0;   // runShots/runMines: game-over stats   // leaderboard tally for the whole run (kills by tank name)
let state = 'title', stateT = 0, paused = false, spawnList = [], playerSpawn = null, kills = {}, shake = 0, gameTime = 0;
let wallsDirty = true;

const cellAt = (x, y) => { const c = Math.floor(x / CELL), r = Math.floor(y / CELL); if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return 1; return grid[r][c]; };
const bulletSolid = (x, y) => { const v = cellAt(x, y); return v === 1 || v === 2; };
const tankBlockCell = (c, r) => c < 0 || r < 0 || c >= COLS || r >= ROWS || grid[r][c] !== 0;

function parseMap(rows) {
  const g = [], enemies = []; let p = { x: 60, y: H / 2 };
  for (let r = 0; r < ROWS; r++) {
    const row = (rows[r] || '').padEnd(COLS, '.').slice(0, COLS); g.push([]);
    for (let c = 0; c < COLS; c++) {
      const ch = row[c]; let v = 0;
      if (ch === '#') v = 1; else if (ch === 'x') v = 2; else if (ch === 'o') v = 3;
      else if (ch === 'P') p = { x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 };
      else if (TYPES[ch]) enemies.push({ type: typeKey(ch), x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 });
      g[r].push(v);
    }
  }
  return { grid: g, player: p, enemies };
}

function reachable(g, sc, sr) {
  const seen = new Set([sr * COLS + sc]), q = [[sc, sr]];
  while (q.length) { const [c, r] = q.shift(); for (const [dc, dr] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nc = c + dc, nr = r + dr; if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS || g[nr][nc] !== 0) continue; const k = nr * COLS + nc; if (!seen.has(k)) { seen.add(k); q.push([nc, nr]); } } }
  return seen;
}

function genLevel(n) {
  const R = mulberry32(n * 9973 + 17);
  for (let attempt = 0; attempt < 40; attempt++) {
    const g = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const set = (c, r, v) => { if (c >= 0 && r >= 0 && c < COLS && r < ROWS) { g[r][c] = v; g[ROWS - 1 - r][COLS - 1 - c] = v; } };
    const segs = 5 + Math.floor(R() * 5);
    for (let i = 0; i < segs; i++) {
      const v = R() < 0.3 ? 2 : (n > 12 && R() < 0.2 ? 3 : 1);
      const c = 2 + Math.floor(R() * (COLS - 4)), r = 1 + Math.floor(R() * (ROWS - 2)), len = 2 + Math.floor(R() * 4);
      if (R() < 0.5) for (let k = 0; k < len; k++) set(c + k, r, v); else for (let k = 0; k < len; k++) set(c, r + k, v);
      if (R() < 0.25) set(c + 1, r + 1, v);
    }
    const pc = 1, pr = 3 + Math.floor(R() * (ROWS - 6));
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const c = pc + dc, r = pr + dr; if (c >= 0 && r >= 0 && c < COLS && r < ROWS) g[r][c] = 0; }
    const reach = reachable(g, pc, pr);
    if (reach.size < 170) continue;
    // unlock schedule: earlier tanks stay in the pool; a tank's debut mission always features it
    const pool = DIFFICULTY_ORDER.filter(k => TYPES[k].unlock <= n && !TYPES[k].noGen);   // noGen: only in hand-made missions
    const debut = DIFFICULTY_ORDER.find(k => TYPES[k].unlock === n);
    // grows by one every 3 missions up to 9 (was every 2, up to 10); a tank's debut mission is one lighter
    const count = Math.max(3, Math.min(3 + Math.floor((n - 10) / 3), 9) - (debut ? 1 : 0));
    // no stacking the toughest tanks (6 Phantoms at once was possible): at most 2 of each from Keeper up, 3 of each mid-tier
    const cap = k => TYPES[k].unlock >= 15 ? 2 : TYPES[k].unlock >= 10 ? 3 : 99, used = {};
    const cells = [...reach].map(k => [k % COLS, Math.floor(k / COLS)]).filter(([c, r]) => c >= 10 && Math.hypot(c - pc, r - pr) > 9);
    const enemies = [];
    for (let i = 0; i < cells.length && enemies.length < count; i++) {
      const j = i + Math.floor(R() * (cells.length - i)); [cells[i], cells[j]] = [cells[j], cells[i]];
      const [c, r] = cells[i];
      if (enemies.some(e => Math.hypot(e.c - c, e.r - r) < 3)) continue;
      let idx = Math.min(pool.length - 1, Math.floor(Math.pow(R(), Math.max(0.35, 1 - n / 40)) * pool.length));
      while (idx > 0 && (used[pool[idx]] || 0) >= cap(pool[idx])) idx--;   // that type is full: take the next easier one
      const type = (debut && enemies.length < 2) ? debut : pool[idx];
      used[type] = (used[type] || 0) + 1;
      enemies.push({ c, r, type, x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 });
    }
    if (enemies.length < 2) continue;
    return { grid: g, player: { x: pc * CELL + CELL / 2, y: pr * CELL + CELL / 2 }, enemies };
  }
  return parseMap(LEVELS[(n - 1) % LEVELS.length]);
}

function makeTank(x, y, cfg, isPlayer, spawn) {
  return { x, y, vx: 0, vy: 0, r: (cfg && cfg.r) || 15, body: isPlayer ? 0 : Math.PI, turret: isPlayer ? 0 : Math.PI, cfg, isPlayer, spawn, alive: true,
    // enemies wait a random moment before their first shot; the player can fire as soon as the mission starts
    fireCd: isPlayer ? 0 : 0.8 + rand() * 1.2, mineCd: 2 + rand() * 3, path: [], thinkT: rand() * 0.5, aimT: rand() * 0.6, aim: null,
    idle: Math.PI, idleT: 0, trackAcc: 0, trackPhase: 0, reveal: 0, recoil: 0 };
}

function loadMission(n, fresh) {
  const def = customMode && customLevel ? parseMap(customLevel.rows) : labMode ? parseMap(LAB_MAP) : shelfMode && shelfRows ? parseMap(shelfRows) : campaignMap(n);
  if (fresh) { grid = def.grid; spawnList = def.enemies.map(e => ({ ...e, dead: false })); kills = {}; diedThisMission = false; }
  playerSpawn = def.player;
  tanks = []; bullets = []; mines = []; parts = []; fields = []; missiles = [];
  player = makeTank(playerSpawn.x, playerSpawn.y, PLAYER, true); player.cos = myCos;
  tanks.push(player);
  for (const s of spawnList) if (!s.dead) tanks.push(makeTank(s.x, s.y, TYPES[s.type], false, s));
  Game.emit('missionStart', tanks);
  dctx.clearRect(0, 0, W, H);
  wallsDirty = true;
  state = 'intro'; stateT = labMode || customMode ? 2.2 : PREVIEW_S;   // campaign/practice: a short frozen look at the board
  stopWhistle(bossIntro); bossIntro = null; bossIntroPending = false; noReadyBar = false; bossFlashAt = null;
  if (tanks.some(t => t.cfg.boss)) prepWhistle();   // ready before it rages
  if (fresh && !labMode && !customMode && !shelfMode && !mp.active && tanks.some(t => t.cfg.boss)) { stageBossIntro(); bossIntroPending = !!bossIntro; }
}

// ---------- Static layers: play mat + toy blocks ----------
const BLOCK_COLORS = ['#e0574f', '#3d86d1', '#f0b93a', '#56ae6c', '#f08a3c', '#8d6fd0'];
const RIM = '#c9a77c';
let matTexture = null;
// Sandbox floor: warm sand with fine grains, wind ripples and a few pebbles (generated once)
function buildMatTexture() {
  // sandbox floor: big soft dunes of light and shadow, with ripple bands on their slopes
  const [c, x] = mkCanvas(W, H);
  x.fillStyle = '#e8cb93'; x.fillRect(0, 0, W, H);
  const R = mulberry32(51);
  for (let i = 0; i < 14; i++) {
    const cy = R() * H, cx = R() * W, rx = 160 + R() * 200, ry = 50 + R() * 50, a = (R() - 0.5) * 0.6;
    x.save(); x.translate(cx, cy); x.rotate(a);
    const lg = x.createLinearGradient(0, -ry, 0, ry);
    lg.addColorStop(0, 'rgba(255,246,220,.28)'); lg.addColorStop(0.5, 'rgba(255,246,220,0)');
    lg.addColorStop(0.55, 'rgba(150,105,50,0)'); lg.addColorStop(1, 'rgba(150,105,50,.22)');
    x.fillStyle = lg; x.beginPath(); x.ellipse(0, 0, rx, ry, 0, 0, 6.283); x.fill();
    x.lineWidth = 1.2;
    for (let k = 0; k < 7; k++) {   // ripple band on the shaded slope
      const yy = ry * 0.1 + k * 5; x.strokeStyle = 'rgba(150,105,50,.18)'; x.beginPath();
      for (let px = -rx * 0.8; px <= rx * 0.8; px += 6) { const py = yy + Math.sin(px * 0.05 + k) * 1.5; px === -rx * 0.8 ? x.moveTo(px, py) : x.lineTo(px, py); }
      x.stroke();
    }
    x.restore();
  }
  // grains: darker, lighter, and a few dark specks
  for (let i = 0; i < 24000; i++) {
    const px = R() * W, py = R() * H, t = R(), s = R() < 0.88 ? 1 : 1.7;
    x.fillStyle = t < 0.45 ? `rgba(140,100,48,${0.1 + R() * 0.18})` : t < 0.88 ? `rgba(255,249,228,${0.14 + R() * 0.26})` : `rgba(95,72,44,${0.14 + R() * 0.2})`;
    x.fillRect(px, py, s, s);
  }
  // pebbles
  for (let i = 0; i < 20; i++) {
    const px = R() * W, py = R() * H, r = 1.2 + R() * 2.2, tone = R() < 0.5 ? '#b59a78' : '#9c8a74';
    x.fillStyle = 'rgba(90,60,25,.25)'; x.beginPath(); x.ellipse(px + 0.8, py + 1, r, r * 0.8, 0, 0, 6.283); x.fill();
    x.fillStyle = tone; x.beginPath(); x.ellipse(px, py, r, r * 0.8, R() * 3, 0, 6.283); x.fill();
    x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.arc(px - r * 0.3, py - r * 0.3, r * 0.35, 0, 6.283); x.fill();
  }
  // sand is a little shaded where it meets the wooden frame
  const v = x.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.66);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(110,70,25,.2)');
  x.fillStyle = v; x.fillRect(0, 0, W, H);
  return c;
}
const cellKind = (c, r) => (c < 0 || r < 0 || c >= COLS || r >= ROWS) ? 9 : grid[r][c];
const isSolidKind = k => k === 1 || k === 2 || k === 9;
function blockColor(c, r, k) { if (k === 9) return RIM; return BLOCK_COLORS[((c * 7 + r * 13) % BLOCK_COLORS.length + BLOCK_COLORS.length) % BLOCK_COLORS.length]; }

function drawBlock(x, y, color, kind, frontVisible, horiz, seed) {
  // x,y: local top-left of the top face. Front face spans y+CELL..y+CELL+HB
  const g = 0; // no gap between toy blocks: neighbours sit flush (they always filled the whole square for collisions)
  if (kind === 2) { drawSandTower(x, y, frontVisible, seed); return; }
  if (kind === 9) { drawFramePlank(x, y, frontVisible, horiz, seed); return; }
  // ---- toy building brick: glossy plastic, 2x2 studs on top ----
  if (frontVisible) {
    const fg = x_.createLinearGradient(0, y + CELL, 0, y + CELL + HB);
    fg.addColorStop(0, shade(color, -0.18)); fg.addColorStop(1, shade(color, -0.42));
    x_.fillStyle = fg; x_.fillRect(x + g, y + CELL - 3, CELL - 2 * g, HB + 3);
    x_.fillStyle = 'rgba(255,255,255,.18)'; x_.fillRect(x + g, y + CELL - 3, CELL - 2 * g, 1.5);        // moulded top edge
    x_.fillStyle = 'rgba(0,0,0,.14)'; x_.fillRect(x + g, y + CELL + HB - 3, CELL - 2 * g, 3);           // base lip
  }
  const tg = x_.createLinearGradient(x, y, x + CELL * 0.7, y + CELL);
  tg.addColorStop(0, shade(color, 0.2)); tg.addColorStop(1, shade(color, -0.06));
  x_.fillStyle = tg; rr(x_, x + g, y + g, CELL - 2 * g, CELL - 2 * g, 0.5); x_.fill();
  x_.fillStyle = 'rgba(255,255,255,.32)'; x_.fillRect(x + g, y + g, CELL - 2 * g, 2); x_.fillRect(x + g, y + g, 2, CELL - 2 * g);
  x_.fillStyle = 'rgba(0,0,0,.12)'; x_.fillRect(x + g, y + CELL - g - 2, CELL - 2 * g, 2); x_.fillRect(x + CELL - g - 2, y + g, 2, CELL - 2 * g);
  for (const sy of [y + 11, y + 28]) for (const sx of [x + 11, x + 29]) {
    x_.fillStyle = 'rgba(0,0,0,.2)'; x_.beginPath(); x_.ellipse(sx + 1.6, sy + 2.6, 6.4, 5.8, 0, 0, 6.283); x_.fill();       // stud shadow
    x_.fillStyle = shade(color, -0.22); x_.beginPath(); x_.arc(sx, sy + 1.6, 6.2, 0, 6.283); x_.fill();                      // stud side
    const sg = x_.createRadialGradient(sx - 2, sy - 2.2, 0.5, sx, sy, 6.4); sg.addColorStop(0, shade(color, 0.45)); sg.addColorStop(1, shade(color, 0.02));
    x_.fillStyle = sg; x_.beginPath(); x_.arc(sx, sy, 6, 0, 6.283); x_.fill();                                              // stud top
    x_.strokeStyle = 'rgba(255,255,255,.5)'; x_.lineWidth = 1.2; x_.beginPath(); x_.arc(sx, sy, 4.2, Math.PI * 1.05, Math.PI * 1.6); x_.stroke();
  }
}
// ---- breakable block: a square-bucket sandcastle keep of packed WET sand ----
// Deliberately darker and more orange than the dry floor, with a firm outline, so it reads clearly.
function drawSandTower(x, y, frontVisible, seed) {
  const R = mulberry32(seed * 17 + 3);
  const WET = '#cb8c48', WET_DARK = '#9c6430', WET_LIGHT = '#e0aa66', EDGE = 'rgba(85,45,12,.8)';
  const m = 0, L = x + m, Rt = x + CELL - m, T = y + m, B = y + CELL - m, gx = x + CELL / 2, gb = B + HB;   // m = 0: sandcastles sit flush
  // front wall with an arched gate and trowel lines
  const fg = x_.createLinearGradient(0, B, 0, B + HB);
  fg.addColorStop(0, WET); fg.addColorStop(1, WET_DARK);
  x_.fillStyle = fg; x_.fillRect(L, B - 2, Rt - L, HB + 2);
  x_.strokeStyle = EDGE; x_.lineWidth = 1.4; x_.strokeRect(L, B - 2, Rt - L, HB + 2);
  x_.fillStyle = '#6e421b'; x_.beginPath();
  x_.moveTo(gx - 6, gb); x_.lineTo(gx - 6, gb - 10); x_.arc(gx, gb - 10, 6, Math.PI, 0); x_.lineTo(gx + 6, gb); x_.closePath(); x_.fill();
  x_.strokeStyle = 'rgba(80,42,12,.3)'; x_.lineWidth = 1;
  for (const yy of [B + 6, B + 13]) { x_.beginPath(); x_.moveTo(L + 1, yy); x_.lineTo(gx - 8, yy); x_.moveTo(gx + 8, yy); x_.lineTo(Rt - 1, yy); x_.stroke(); }
  // top with a sunken courtyard
  const tg = x_.createLinearGradient(L, T, Rt, B);
  tg.addColorStop(0, WET_LIGHT); tg.addColorStop(1, WET);
  x_.fillStyle = tg; x_.fillRect(L, T, Rt - L, B - T);
  x_.strokeStyle = EDGE; x_.lineWidth = 1.6; x_.strokeRect(L, T, Rt - L, B - T);
  x_.fillStyle = '#8a5528'; x_.fillRect(L + 8, T + 8, Rt - L - 16, B - T - 16);
  x_.fillStyle = 'rgba(60,30,8,.35)'; x_.fillRect(L + 8, T + 8, Rt - L - 16, 3);
  // battlements along all four walls
  const merlon = (mx, my) => {
    x_.fillStyle = 'rgba(70,38,10,.35)'; x_.fillRect(mx + 1, my + 2, 6, 6);
    x_.fillStyle = WET_LIGHT; x_.fillRect(mx, my, 6, 6);
    x_.strokeStyle = EDGE; x_.lineWidth = 0.9; x_.strokeRect(mx, my, 6, 6);
    x_.fillStyle = 'rgba(255,238,200,.6)'; x_.fillRect(mx + 1, my + 1, 4, 1);
  };
  for (const p of [0, 1, 2, 3]) { const t = L + 1 + p * 8.6; merlon(t, T + 1); merlon(t, B - 7); }
  for (const p of [1, 2]) { const t = T + 1 + p * 8.6; merlon(L + 1, t); merlon(Rt - 7, t); }
  // packed-sand grain
  for (let i = 0; i < 30; i++) {
    x_.fillStyle = R() < 0.5 ? 'rgba(255,232,190,.4)' : 'rgba(80,42,12,.3)';
    x_.fillRect(L + R() * (Rt - L), T + R() * (B - T + HB), 1, 1);
  }
  // decorations on some keeps: a paper flag in the courtyard or a seashell on the wall
  const deco = R();
  if (deco < 0.3) {
    const fx = gx, fy = y + CELL / 2 + 3;
    x_.strokeStyle = '#6b4a2e'; x_.lineWidth = 1.4; x_.beginPath(); x_.moveTo(fx, fy); x_.lineTo(fx, fy - 16); x_.stroke();
    x_.fillStyle = ['#e0574f', '#3d86d1', '#f0b93a', '#56ae6c'][Math.floor(R() * 4)];
    x_.beginPath(); x_.moveTo(fx, fy - 16); x_.lineTo(fx + 9, fy - 13); x_.lineTo(fx, fy - 10); x_.closePath(); x_.fill();
  } else if (deco < 0.45) {
    const sx = L + 7 + R() * 4, sy = B + 9;
    x_.fillStyle = '#f3d6c8'; x_.beginPath(); x_.moveTo(sx, sy + 3); x_.arc(sx, sy, 4.5, Math.PI * 1.05, Math.PI * 1.95); x_.closePath(); x_.fill();
    x_.strokeStyle = 'rgba(170,100,80,.7)'; x_.lineWidth = 0.8;
    for (let k = -2; k <= 2; k++) { x_.beginPath(); x_.moveTo(sx, sy + 3); x_.lineTo(sx + k * 2, sy - 3.8); x_.stroke(); }
  }
}
// ---- wooden sandbox frame: planks with grain, seams and nail heads ----
function drawFramePlank(x, y, frontVisible, horiz, seed) {
  const R = mulberry32(seed), base = '#b47b46';
  if (frontVisible) {
    const fg = x_.createLinearGradient(0, y + CELL, 0, y + CELL + HB);
    fg.addColorStop(0, '#8f5d31'); fg.addColorStop(1, '#6e4524');
    x_.fillStyle = fg; x_.fillRect(x, y + CELL, CELL, HB);
    x_.strokeStyle = 'rgba(60,35,15,.3)'; x_.lineWidth = 1;
    for (let i = 0; i < 3; i++) { const yy = y + CELL + 5 + i * 6 + R() * 2; x_.beginPath(); x_.moveTo(x, yy); x_.lineTo(x + CELL, yy + R() - 0.5); x_.stroke(); }
  }
  const tg = horiz ? x_.createLinearGradient(0, y, 0, y + CELL) : x_.createLinearGradient(x, 0, x + CELL, 0);
  tg.addColorStop(0, shade(base, 0.18)); tg.addColorStop(1, shade(base, -0.08));
  x_.fillStyle = tg; x_.fillRect(x, y, CELL, CELL);
  // grain runs along the plank
  x_.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const off = 3 + i * 5.3 + R() * 2, wob = R() * 1.6, col = R() < 0.5 ? 'rgba(110,65,30,.28)' : 'rgba(255,225,180,.18)';
    x_.strokeStyle = col; x_.beginPath();
    if (horiz) { x_.moveTo(x, y + off); x_.bezierCurveTo(x + 13, y + off + wob, x + 27, y + off - wob, x + CELL, y + off); }
    else { x_.moveTo(x + off, y); x_.bezierCurveTo(x + off + wob, y + 13, x + off - wob, y + 27, x + off, y + CELL); }
    x_.stroke();
  }
  if (R() < 0.18) {   // a knot
    const kx = x + 8 + R() * 24, ky = y + 8 + R() * 24;
    x_.fillStyle = 'rgba(95,55,25,.45)'; x_.beginPath(); x_.ellipse(kx, ky, horiz ? 4 : 2.4, horiz ? 2.4 : 4, 0, 0, 6.283); x_.fill();
  }
  if (seed % 3 === 0) {   // plank seam + a pair of nails
    x_.fillStyle = 'rgba(70,40,15,.45)';
    if (horiz) x_.fillRect(x, y, 1.5, CELL); else x_.fillRect(x, y, CELL, 1.5);
    for (const [nx, ny] of horiz ? [[x + 5, y + 10], [x + 5, y + 30]] : [[x + 10, y + 5], [x + 30, y + 5]]) {
      x_.fillStyle = '#5b5b5b'; x_.beginPath(); x_.arc(nx, ny, 1.8, 0, 6.283); x_.fill();
      x_.fillStyle = 'rgba(255,255,255,.5)'; x_.beginPath(); x_.arc(nx - 0.5, ny - 0.5, 0.7, 0, 6.283); x_.fill();
    }
  }
}
let x_ = null; // current drawing context for drawBlock

function renderStatic() {
  if (!matTexture) matTexture = buildMatTexture();
  fctx.clearRect(0, 0, CW, CH);
  fctx.fillStyle = '#7a5230'; fctx.fillRect(0, 0, CW, CH);
  fctx.drawImage(matTexture, OX, OY, W, H);
  // holes dug in the sand: a raised lip of thrown sand around a deep, shaded pit
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c] === 3) {
    const x = OX + c * CELL + 20, y = OY + r * CELL + 20;
    const lip = fctx.createRadialGradient(x, y, 12, x, y, 21);
    lip.addColorStop(0, 'rgba(255,242,210,.55)'); lip.addColorStop(1, 'rgba(255,242,210,0)');
    fctx.fillStyle = lip; fctx.beginPath(); fctx.ellipse(x, y + 1, 21, 20, 0, 0, Math.PI * 2); fctx.fill();
    const g = fctx.createRadialGradient(x + 2, y + 3, 1, x, y, 16.5);
    g.addColorStop(0, '#3e2812'); g.addColorStop(0.55, '#6b4a26'); g.addColorStop(1, '#b38b55');
    fctx.fillStyle = g; fctx.beginPath(); fctx.ellipse(x, y, 16.5, 15.5, 0, 0, Math.PI * 2); fctx.fill();
    fctx.fillStyle = 'rgba(40,25,10,.4)'; fctx.beginPath(); fctx.ellipse(x, y - 4, 14, 9, 0, Math.PI, Math.PI * 2); fctx.fill();   // shadowed back wall
    const R = mulberry32(r * 97 + c);
    for (let i = 0; i < 40; i++) { const a = R() * 6.283, d = R() * 15; fctx.fillStyle = R() < 0.5 ? 'rgba(255,240,205,.25)' : 'rgba(60,40,15,.25)'; fctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.95, 1, 1); }
  }
  // soft block shadows cast toward bottom-right
  const [sc, sx] = mkCanvas(CW, CH);
  sx.fillStyle = '#000';
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (isSolidKind(cellKind(c, r))) {
    rr(sx, OX + c * CELL + 7, OY + r * CELL + 9, CELL, CELL, 8); sx.fill();
  }
  fctx.globalAlpha = 0.2; fctx.drawImage(sc, 0, 0, CW, CH); fctx.globalAlpha = 0.12;
  fctx.drawImage(sc, 3, 3, CW, CH); fctx.globalAlpha = 1;
  // the wooden frame is one long rectangle, so it casts straight bands (light from the top-left):
  // along the inside of the top plank and the left plank, fading out across the sand
  const band = (x0, y0, x1, y1) => { const g = fctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(50,30,10,.34)'); g.addColorStop(0.55, 'rgba(50,30,10,.14)'); g.addColorStop(1, 'rgba(50,30,10,0)'); return g; };
  fctx.fillStyle = band(0, OY, 0, OY + 16); fctx.fillRect(OX, OY, W, 16);
  fctx.fillStyle = band(OX, 0, OX + 12, 0); fctx.fillRect(OX, OY, 12, H);
  // a faint contact shade where the sand meets the right and bottom planks (they're lit, so no cast shadow)
  fctx.fillStyle = band(OX + W, 0, OX + W - 4, 0); fctx.fillRect(OX + W - 4, OY, 4, H);
  fctx.fillStyle = band(0, OY + H, 0, OY + H - 4); fctx.fillRect(OX, OY + H - 4, W, 4);
  // block rows (drawn interleaved with tanks for depth)
  rowCanvases = [];
  for (let r = -1; r <= ROWS; r++) {
    const [rc, rx] = mkCanvas(CW, CELL + HB); x_ = rx;
    for (let c = -1; c <= COLS; c++) {
      const k = cellKind(c, r); if (!isSolidKind(k)) continue;
      drawBlock((c + 1) * CELL, 0, blockColor(c, r, k), k, !isSolidKind(cellKind(c, r + 1)) || r === ROWS,
        r === -1 || r === ROWS, (c + 2) * 31 + (r + 2) * 7);   // frame planks run along the edge they belong to
    }
    rowCanvases.push(rc);
  }
  wallsDirty = false;
}

// ---------- Particles ----------
function puff(x, y, n, color, spd = 60, life = 0.5, size = 3, opts = {}) {
  for (let i = 0; i < n; i++) {
    const a = rand() * 6.283, s = spd * (0.3 + rand());
    parts.push({ x, y, z: opts.z || 0, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.8, vz: opts.vz ? opts.vz * (0.5 + rand()) : 0,
      life: life * (0.6 + rand() * 0.6), max: life, color, size: size * (0.6 + rand() * 0.8), grow: opts.grow || 0, glow: !!opts.glow, vivid: !!opts.vivid, ring: false });
  }
}
function ring(x, y, R) { parts.push({ x, y, z: 0, vx: 0, vy: 0, vz: 0, life: 0.35, max: 0.35, size: R, ring: true }); }
// a blast crater in the sand: a raised ring of thrown sand around a scorched dip
function scorch(x, y, R) {
  const rim = dctx.createRadialGradient(x, y, R * 0.5, x, y, R * 1.05);
  rim.addColorStop(0, 'rgba(255,240,205,0)'); rim.addColorStop(0.72, 'rgba(255,240,205,.4)'); rim.addColorStop(1, 'rgba(255,240,205,0)');
  dctx.fillStyle = rim; dctx.beginPath(); dctx.ellipse(x, y, R * 1.05, R * 0.95, 0, 0, 6.283); dctx.fill();
  const g = dctx.createRadialGradient(x - R * 0.12, y - R * 0.18, 1, x, y, R * 0.78);
  g.addColorStop(0, 'rgba(55,35,15,.55)'); g.addColorStop(0.6, 'rgba(105,70,32,.3)'); g.addColorStop(1, 'rgba(105,70,32,0)');
  dctx.fillStyle = g; dctx.beginPath(); dctx.ellipse(x, y, R * 0.78, R * 0.7, 0, 0, 6.283); dctx.fill();
}
