'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Davinci (boss): ten cannons on a turning ring ----------
// ==================== BOSS SETTINGS (Davinci, mission 20) ====================
// Every number for the boss fight is here. Change them here, or live from the dev console: "boss" lists them,
// "boss revFast 3" sets one (it lasts until you reload). Speeds are in radians per second (6.28 = one full turn
// a second); times are in seconds.
const BOSS = {
  // the tank
  hp: 25,               // hits it takes to destroy
  mineHits: 3,          // how many hits a mine counts for
  ballSpeed: 150,       // cannonball speed (regular enemy bullets: 160-230)
  ballBounces: 0,       // wall bounces per cannonball (0 = they break on the first wall)
  // attack order: the list runs in order and repeats; between attacks it slows to a halt and reverses direction
  script: ['rev', 'steady'],
  // "rev" attack: starts slow, revs up to a fast spin, holds it, winds down, firing all ten cannons on a timer
  revSlow: 0.25,        // starting and finishing speed
  revFast: 2.2,         // top speed
  revUp: 3,             // seconds to rev up
  revHold: 1.5,         // seconds at top speed
  revDown: 3,           // seconds to wind down
  revFireSlow: 0.7,     // seconds between volleys at its slowest...
  revFireFast: 0.175,   // ...and at top speed (it fires faster the faster it spins)
  // "steady" attack: constant speed; all ten fire each time the barrels get halfway to the next barrel's place
  steadySpeed: 0.7,     // speed (also sets how often it fires: faster turning = more volleys; 0.7 = one every ~0.45 s)
  steadyTime: 6,        // seconds it lasts
  steadyRamp: 0.3,      // seconds to get up to speed
  // between attacks
  halt: 1,              // seconds to slow to a halt before reversing
  // phase 2: when phase 1's health runs out it doesn't die. It goes invincible while its hatch opens, then refills
  // to hp2 and adds a missile barrage on top of its normal attacks
  hp2: 25,              // phase 2 health
  script2: ['rev', 'rev', 'rev', 'steady'],   // phase 2 attack order. It reverses direction between every attack; back-to-back
                        // revs chain straight into each other (no stop), and it halts only before and after a different attack
  revFireFast2: 0.2,    // phase 2: seconds between rev volleys at top speed
  hatchTime: 3,         // seconds of the rage between phases: train whistle, steam, red aura, hatch opening (invincible, no attacks)
  // its death: it shakes with small explosions, the screen goes white while it blows up, the white fades, a big X is left
  deathShake: 2.2,      // seconds of shaking and small explosions
  flashIn: 0.25,        // seconds for the screen to go white
  flashHold: 0.5,       // seconds fully white (it explodes at the start of this)
  flashOut: 1.3,        // seconds for the white to fade
  whistleLen: 3.5,      // seconds the train whistle plays
  whistleFade: 0.25,    // seconds it fades out over at the end, its pitch sinking...
  whistleDrop: 0.75,    // ...to this much of its normal pitch
  whistleTime: 4,       // seconds the backup (synthesized) whistle lasts
  clearHold: 5.5,       // seconds after it blows up before the campaign-complete screen (the X stays in view)
  barrageEvery: 2,      // seconds between barrages
  barrageCount: 1,      // missiles per barrage (1 = a single missile every barrageEvery s)
  barrageGap: 0.3,      // seconds between missiles in a barrage
  missileRise: 0.6,     // seconds a missile takes to climb off the top of the screen (it has no hitbox)
  missileWarn: 3,       // seconds the impact marker shows before the missile lands
  missileFall: 0.35,    // seconds the missile takes to fall onto the marker
  missileRadius: 40,    // blast radius in pixels (40 = 1 tile, so 2 tiles across; a mine is 66)
  missileSpread: 70,    // pixels: missiles after the first land up to this far from where you were
  // the intro (first arrival at the mission, not retries): a Sentry between two walls, a growing shadow, impact, dust
  introCalm: 1.2,       // seconds of calm before the shadow appears (the Get ready bar starts, then stalls)
  introBar: 0.75,       // how far the Get ready bar drains (0-1 of its way) before it stalls: 0.75 leaves it 25% full
  introShadow: 2.6,     // seconds for the shadow to grow from a dot to full size
  introBlur: 0.18,      // seconds the falling blur is visible before impact
  dustHold: 1,          // seconds the dust hides the whole screen
  dustFade: 1.8,        // seconds for the dust to clear
  // looks (changing these alters the drawing)
  guns: 10,             // cannons round the ring
  tip: 19,              // cannon length (tank units, drawn 4x)
  drop: 6,              // how much lower it sits (the tread height it doesn't have)
};
const ease = k => k * k * (3 - 2 * k);
// ---------- Boss phase 2: missile barrages ----------
// A missile climbs out of the hatch and off the screen (no hitbox); as it leaves, a marker appears where it will
// land; missileWarn s later it falls straight down onto the marker and goes off with a mine's blast.
let missiles = [];   // { x, y (launch), tx, ty (target), phase: 'rise' | 'wait' | 'fall', t, owner }
function bossPhase2(t, dt) {
  if (t.invulnT > 0) t.invulnT -= dt;
  t.hatch = Math.min(1, (t.hatch || 0) + dt / Math.max(0.1, BOSS.hatchTime * 0.8));
  if (t.invulnT > 0 || !player.alive) return;
  t.barrageT -= dt;
  if (t.barrageT <= 0) { t.barrageT = BOSS.barrageEvery; t.barrageLeft = BOSS.barrageCount; t.missileT = 0; }
  if (t.barrageLeft > 0) {
    t.missileT -= dt;
    if (t.missileT <= 0) {
      t.missileT = BOSS.barrageGap;
      const first = t.barrageLeft === BOSS.barrageCount, a = rand() * 6.283, d = first ? 0 : rand() * BOSS.missileSpread;
      missiles.push({ x: t.x, y: t.y, tx: clamp(player.x + Math.cos(a) * d, 20, W - 20), ty: clamp(player.y + Math.sin(a) * d, 20, H - 20), phase: 'rise', t: 0, owner: t });
      t.barrageLeft--; beep(600, 0.25, 'sawtooth', 0.03, 1400); puff(t.x, t.y - 75, 6, '#e9e1d4', 50, 0.5, 6, { z: 10, grow: 10 });
    }
  }
}
function missileXY(m) {   // where a missile is on screen while climbing or falling (null while it waits off screen)
  if (m.phase === 'rise') { const k = m.t / BOSS.missileRise; return [m.x, m.y - 75 - k * k * (m.y + 200)]; }
  if (m.phase === 'fall') { const k = m.t / BOSS.missileFall; return [m.tx, m.ty - (1 - k * k) * (m.ty + 200)]; }
  return null;
}
function updateMissiles(dt) {
  for (const m of missiles) {
    m.t += dt;
    const xy = missileXY(m);   // a smoke trail behind it
    if (xy && rand() < 0.7) puff(xy[0], xy[1] + (m.phase === 'rise' ? 32 : -32), 1, '#e9e1d4', 15, 0.6, 3, { grow: 6 });
    if (m.phase === 'rise' && m.t >= BOSS.missileRise) { m.phase = 'wait'; m.t = 0; }
    else if (m.phase === 'wait' && m.t >= BOSS.missileWarn) { m.phase = 'fall'; m.t = 0; beep(1400, BOSS.missileFall, 'sine', 0.05, 300); }
    else if (m.phase === 'fall' && m.t >= BOSS.missileFall) { m.dead = true; explode(m.tx, m.ty, m.owner, true, BOSS.missileRadius); }
  }
  missiles = missiles.filter(m => !m.dead);
}
// markers on the ground (under the tanks)
function drawMissileMarkers() {
  for (const m of missiles) {
    if (m.phase === 'rise') continue;
    const k = m.phase === 'fall' ? 1 : m.t / BOSS.missileWarn, blink = Math.sin(gameTime * (4 + 20 * k * k)) > 0;   // blinks faster as it gets close
    ctx.save();
    const R = BOSS.missileRadius;
    ctx.fillStyle = `rgba(200,40,30,${0.05 + 0.07 * k})`; circ(ctx, m.tx, m.ty, R); ctx.fill();
    ctx.strokeStyle = blink ? 'rgba(230,50,40,.9)' : 'rgba(150,30,25,.6)'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); circ(ctx, m.tx, m.ty, R); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = `rgba(200,40,30,${0.12 + 0.18 * k})`; circ(ctx, m.tx, m.ty, R * k); ctx.fill();   // fills in (faintly) as the time runs out
    ctx.strokeStyle = 'rgba(120,20,15,.8)'; ctx.lineWidth = 1.5; ctx.beginPath();
    ctx.moveTo(m.tx - 9, m.ty); ctx.lineTo(m.tx + 9, m.ty); ctx.moveTo(m.tx, m.ty - 9); ctx.lineTo(m.tx, m.ty + 9); ctx.stroke();
    ctx.restore();
  }
}
// The boss's missile: the Lancer's rocket scaled up, with fins and a red nose cap. Pointing +x, about 40 px long.
function drawBossRocket(c) {
  c.fillStyle = rand() < 0.5 ? '#ffb347' : '#ffe08a'; c.beginPath(); c.moveTo(-15, -4); c.lineTo(-27 - rand() * 8, 0); c.lineTo(-15, 4); c.fill();   // flame
  c.fillStyle = '#fff6d6'; c.beginPath(); c.moveTo(-15, -2); c.lineTo(-21 - rand() * 3, 0); c.lineTo(-15, 2); c.fill();
  c.fillStyle = '#5e4129'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(-14, s * 4.5); c.lineTo(-5, s * 4.5); c.lineTo(-11, s * 11); c.lineTo(-17, s * 11); c.closePath(); c.fill(); }   // swept fins
  c.fillStyle = '#7a5a3a'; c.beginPath(); c.moveTo(-16, -7); c.lineTo(-8, -4); c.lineTo(-8, 4); c.lineTo(-16, 7); c.closePath(); c.fill();   // the Lancer's tail
  const g = c.createLinearGradient(0, -5.5, 0, 5.5); g.addColorStop(0, '#fffaf0'); g.addColorStop(0.5, '#ffd88a'); g.addColorStop(1, '#c08f34');
  c.lineWidth = 1.3; c.strokeStyle = OUTLINE; c.lineJoin = 'round';
  rr(c, -15, -5.5, 24, 11, 4); c.fillStyle = g; c.fill(); c.stroke();                                 // body
  c.fillStyle = '#b0503a'; rr(c, 5, -5.6, 2.2, 11.2, 0.8); c.fill();                                   // band under the cap
  const n = c.createLinearGradient(0, -5.5, 0, 5.5); n.addColorStop(0, '#e9826a'); n.addColorStop(0.5, '#c0392b'); n.addColorStop(1, '#7d241a');
  c.beginPath(); c.moveTo(7, -5.5); c.quadraticCurveTo(14, -5, 19, 0); c.quadraticCurveTo(14, 5, 7, 5.5); c.closePath(); c.fillStyle = n; c.fill(); c.stroke();   // nose cap
  c.fillStyle = 'rgba(255,255,255,.75)'; rr(c, -11, -3.6, 14, 1.8, 0.9); c.fill();                     // gloss
}
// the missiles themselves: climbing out of the hatch, and falling onto the marker
function drawMissiles() {
  for (const m of missiles) {
    const xy = missileXY(m); if (!xy) continue; const [x, y] = xy;
    const up = m.phase === 'rise';
    ctx.save(); ctx.globalAlpha = 1; ctx.translate(x, y); ctx.rotate(up ? -Math.PI / 2 : Math.PI / 2); ctx.scale(1.25, 1.25); drawBossRocket(ctx);   // a touch bigger (full opacity: smoke drawn just before can leave it faded)
    ctx.restore();
  }
}
// The train whistle when the boss rages: a recorded factory/train whistle (the 2nd of the 4 blasts in
// "factory-whistle-train-whistle-67127" by freesound_community, from Pixabay under the Pixabay Content License,
// which allows use in games). Cut a little past 3.5 s (the fade-out happens as it plays), mono, 64 kbps, embedded so the game stays one file.
let whistleBuf = null, whistleLoading = false;
function prepWhistle() {   // decode it once, ahead of time (needs the audio context, made on the first click)
  const a = audio(); if (!a || whistleBuf || whistleLoading) return; whistleLoading = true;
  try { const bin = atob(WHISTLE_MP3), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    a.decodeAudioData(u.buffer).then(b => { whistleBuf = b; }, () => {}); } catch (e) {}
}
function trainWhistle() {
  const a = audio(); if (!a || muted) return;
  prepWhistle();
  if (!whistleBuf) { synthWhistle(); return; }   // (still decoding: the synthesized one stands in)
  // plays 3.5 s; over the last whistleFade s it fades out and its pitch sinks (running out of steam)
  const src = a.createBufferSource(), g = a.createGain(), t0 = a.currentTime, d = BOSS.whistleLen, f = BOSS.whistleFade;
  src.buffer = whistleBuf;
  g.gain.setValueAtTime(0.9, t0); g.gain.setValueAtTime(0.9, t0 + d - f); g.gain.linearRampToValueAtTime(0, t0 + d);
  src.playbackRate.setValueAtTime(1, t0 + d - f); src.playbackRate.linearRampToValueAtTime(BOSS.whistleDrop, t0 + d);
  src.connect(g).connect(sfxOut(a)); src.start(t0); src.stop(t0 + d + 0.02);
}
// Backup whistle (original synthesis), only if the recording hasn't decoded: three pipes in a slightly sour chord. Each starts low, slides up to
// its note and holds it, breathy and wavering a little, with a hiss of steam; fades away at the end.
function synthWhistle(d = BOSS.whistleTime) {
  const a = audio(); if (!a || muted) return;
  const t0 = a.currentTime + 0.02, out = sfxOut(a), rise = Math.min(0.75, d * 0.2), end = t0 + d;
  const bus = a.createGain(), body = a.createBiquadFilter();                       // hollow, pipe-like tone
  body.type = 'bandpass'; body.frequency.value = 900; body.Q.value = 0.8; bus.connect(body).connect(out);
  bus.gain.setValueAtTime(0.0001, t0); bus.gain.exponentialRampToValueAtTime(0.16, t0 + 0.12);
  bus.gain.setValueAtTime(0.16, end - 0.45); bus.gain.linearRampToValueAtTime(0, end);   // holds right up to a short fade at 4 s
  const wob = a.createOscillator(), wobG = a.createGain(); wob.frequency.value = 5.5; wobG.gain.value = 0.006; wob.connect(wobG);   // a slight waver
  for (const [hz, v] of [[311, 0.5], [370, 0.45], [466, 0.35]]) {                 // E♭4, F♯4, B♭4: the sour steam-whistle chord
    for (const [type, mul, vol] of [['triangle', 1, 1], ['sawtooth', 1.004, 0.35]]) {   // a soft core plus a little buzz, a hair out of tune
      const o = a.createOscillator(), g = a.createGain(), f = hz * mul;
      o.type = type; o.frequency.setValueAtTime(f * 0.55, t0);                   // starts low...
      o.frequency.exponentialRampToValueAtTime(f * 0.97, t0 + rise);              // ...slides up...
      o.frequency.exponentialRampToValueAtTime(f, t0 + rise + 0.25);              // ...and settles on its note
      const pm = a.createGain(); pm.gain.value = f; wobG.connect(pm).connect(o.frequency);
      g.gain.value = v * vol; o.connect(g).connect(bus); o.start(t0); o.stop(end + 0.05);
    }
  }
  wob.start(t0); wob.stop(end + 0.05);
  if (!noiseBuf) boom(0, 0.01);                                                   // makes the shared noise buffer
  const n = a.createBufferSource(), nf = a.createBiquadFilter(), ng = a.createGain(); n.buffer = noiseBuf; n.loop = true;   // the steam
  nf.type = 'bandpass'; nf.frequency.value = 2400; nf.Q.value = 0.6;
  ng.gain.setValueAtTime(0.0001, t0); ng.gain.exponentialRampToValueAtTime(0.07, t0 + 0.08); ng.gain.exponentialRampToValueAtTime(0.025, t0 + 0.8);
  ng.gain.setValueAtTime(0.025, end - 0.45); ng.gain.linearRampToValueAtTime(0, end);
  n.connect(nf).connect(ng).connect(out); n.start(t0); n.stop(end + 0.05);
}
let bossFlashAt = null, cosLater = 0;   // cosLater: a boss mission's cosmetic unlocks, shown once the finale's over   // gameTime the death flash started (screen space white)
function bossDeathFx(t) {
  shake = 26; boom(1, 2.2); beep(45, 1.4, 'sine', 0.3, 25);
  for (let i = 0; i < 5; i++) { const a = rand() * 6.283, r = rand() * 50; ring(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, 60 + rand() * 50); }
  puff(t.x, t.y, 60, '#ffd36a', 320, 0.7, 9, { z: 20, glow: true });
  puff(t.x, t.y, 40, '#ff8a3c', 220, 0.9, 10, { z: 20, glow: true });
  puff(t.x, t.y, 40, '#e9e1d4', 90, 2.2, 14, { z: 24, grow: 40, vz: 40 });
  for (let i = 0; i < 40; i++) { const a = rand() * 6.283, s = 120 + rand() * 260; parts.push({ x: t.x, y: t.y, z: 30, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.8, vz: 160 + rand() * 220, grav: true, life: 1.6, max: 1.6, color: i % 3 ? t.cfg.color : (t.cfg.barrel || '#2a2f35'), size: 5 + rand() * 6, chip: true, rot: rand() * 6 }); }
  scorch(t.x, t.y, 95);
  dctx.save(); dctx.translate(t.x, t.y); dctx.strokeStyle = 'rgba(90,50,25,.6)'; dctx.lineWidth = 16; dctx.lineCap = 'round';   // the X: much larger than a tank's
  dctx.beginPath(); dctx.moveTo(-48, -48); dctx.lineTo(48, 48); dctx.moveTo(48, -48); dctx.lineTo(-48, 48); dctx.stroke(); dctx.restore();
}
function bossDeathTick(t, dt) {
  t.dyingT += dt; t.spin = 0;
  const D = BOSS.deathShake;
  if (t.dyingT < D) {   // small explosions popping all over it, faster as it goes
    t.popT = (t.popT || 0) - dt;
    if (t.popT <= 0) {
      t.popT = 0.22 - 0.15 * (t.dyingT / D);
      const a = rand() * 6.283, r = 20 + rand() * 60, x = t.x + Math.cos(a) * r, y = t.y + Math.sin(a) * r * 0.8;
      puff(x, y, 8, '#ffd36a', 110, 0.3, 4, { z: 20 + rand() * 40, glow: true }); puff(x, y, 5, '#e9e1d4', 30, 0.8, 6, { z: 30, grow: 10, vz: 30 });
      boom(0.12, 0.3); shake = Math.max(shake, 4);
    }
  } else if (bossFlashAt === null) bossFlashAt = gameTime;   // the screen starts going white
  if (!t.finalBlow && t.dyingT >= D + BOSS.flashIn) {        // fully white: it blows up
    t.finalBlow = true; killTank(t, t.killer);
  }
}
function bossThink(t, dt) {
  if (t.dyingT !== undefined) { bossDeathTick(t, dt); return; }
  if (t.phase2) bossPhase2(t, dt);
  if (t.phase2 && t.invulnT > 0) { t.spin = 0; return; }   // the rage: stands still, steaming
  const step = Math.PI * 2 / BOSS.guns;
  if (!t.atk) { t.atk = BOSS.script[0]; t.atkT = 0; t.dir = 1; t.spin = 0; t.next = 0; t.fireT = BOSS.revFireSlow; }
  t.atkT += dt;
  let want = 0;                                                                // ring speed this frame (rad/s, unsigned)
  if (t.atk === 'rev') {
    const k = t.atkT;
    want = k < BOSS.revUp ? BOSS.revSlow + (BOSS.revFast - BOSS.revSlow) * ease(k / BOSS.revUp)
         : k < BOSS.revUp + BOSS.revHold ? BOSS.revFast
         : BOSS.revFast - (BOSS.revFast - BOSS.revSlow) * ease(Math.min(1, (k - BOSS.revUp - BOSS.revHold) / BOSS.revDown));
    t.fireT -= dt;
    // fires faster the faster it spins: the gap goes from revFireSlow (at revSlow) to revFireFast (at revFast)
    const sp = clamp((want - BOSS.revSlow) / Math.max(0.01, BOSS.revFast - BOSS.revSlow), 0, 1), fast = t.phase2 ? BOSS.revFireFast2 : BOSS.revFireFast, gap = BOSS.revFireSlow + (fast - BOSS.revFireSlow) * sp;
    t.fireT = Math.min(t.fireT, gap);   // revving up: don't sit on an old, longer wait
    if (t.fireT <= 0 && player.alive) { t.fireT += gap; bossVolley(t); }
    if (k >= BOSS.revUp + BOSS.revHold + BOSS.revDown) {
      const script = t.phase2 ? BOSS.script2 : BOSS.script, nx = (t.next + 1) % script.length;
      if (script[nx] === 'rev') { t.next = nx; t.dir = -t.dir; t.atkT = 0; t.fireT = BOSS.revFireSlow; }   // another rev: straight into it, the other way
      else bossHalt(t);
    }
  } else if (t.atk === 'steady') {
    want = BOSS.steadySpeed * ease(Math.min(1, t.atkT / BOSS.steadyRamp));
    t.half = (t.half || 0) + Math.abs(t.spin) * dt;                            // how far it's turned since the last volley
    if (t.half >= step / 2) { t.half -= step / 2; if (player.alive) bossVolley(t); }
    if (t.atkT >= BOSS.steadyTime) bossHalt(t);
  } else {   // halt: slow to a stop, then straight into the next attack, turning the other way
    want = t.haltFrom * (1 - Math.min(1, t.atkT / BOSS.halt));
    if (t.atkT >= BOSS.halt) {
      const script = t.phase2 ? BOSS.script2 : BOSS.script;
      t.dir = -t.dir; t.next = (t.next + 1) % script.length; t.atk = script[t.next]; t.atkT = 0;
      t.fireT = BOSS.revFireSlow; t.half = 0; want = 0;
    }
  }
  t.spin = t.dir * want; t.turret += t.spin * dt;
}
// ---------- Boss intro ----------
// Staged on a fresh arrival at the boss mission: a decoy Sentry where the boss will land, a 3-wide brick wall one tile
// above and below it, the real boss hidden. Then a shadow grows over the Sentry, a blur falls, impact: dust covers
// everything, the Sentry and walls are gone and the boss is there. Then the usual Get ready.
let bossIntroPending = false, bossIntro = null, noReadyBar = false;   // noReadyBar: the wait after the boss lands has no bar   // { boss, decoy, walls: [[c, r]], impact }
function stageBossIntro() {
  const boss = tanks.find(t => t.cfg.boss); if (!boss) return;
  const c = Math.floor(boss.x / CELL), r = Math.floor(boss.y / CELL), walls = [];
  for (const dr of [-2, 2]) for (let dc = -1; dc <= 1; dc++) { const cc = c + dc, rr_ = r + dr; if (cc >= 0 && rr_ >= 0 && cc < COLS && rr_ < ROWS && !grid[rr_][cc]) { grid[rr_][cc] = 1; walls.push([cc, rr_]); } }
  const decoy = makeTank(boss.x, boss.y, TYPES[1], false); decoy.decoy = true; tanks.push(decoy);
  boss.hidden = true; wallsDirty = true;
  bossIntro = { boss, decoy, walls, impact: false };
}
const introImpactAt = () => BOSS.introCalm + BOSS.introShadow;
function bossLands(I) {   // the decoy and its walls are crushed and the boss is there
  tanks = tanks.filter(t => t !== I.decoy);
  for (const [c, r] of I.walls) { grid[r][c] = 0; crateDebrisFx(c * CELL + CELL / 2, r * CELL + CELL / 2); }
  wallsDirty = true; gridVersion++; I.boss.hidden = false;
}
// a falling bomb's whistle over d seconds: starts quiet and high, ends loud and low (stopped early by the crash)
function bombWhistle(d) {
  const a = audio(); if (!a || muted || d <= 0) return null;
  const t = a.currentTime, o = a.createOscillator(), g = a.createGain(), v = a.createOscillator(), vg = a.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(1700, t); o.frequency.exponentialRampToValueAtTime(330, t + d);
  v.frequency.value = 7; vg.gain.value = 12; v.connect(vg).connect(o.frequency);                 // a slight warble, like air rushing past
  g.gain.setValueAtTime(0.0015, t); g.gain.exponentialRampToValueAtTime(0.11, t + d);
  o.connect(g).connect(sfxOut(a)); o.start(t); v.start(t); o.stop(t + d + 0.05); v.stop(t + d + 0.05);
  return { o, v, g, a };
}
function stopWhistle(I) {
  const w = I && I.osc; if (!w) return; I.osc = null;
  const t = w.a.currentTime; try { w.g.gain.cancelScheduledValues(t); w.g.gain.setValueAtTime(0, t); w.o.stop(t + 0.01); w.v.stop(t + 0.01); } catch (e) {}
}
function bossIntroTick(dt) {   // state 'bossIntro': stateT counts up
  const I = bossIntro; if (!I) { state = 'intro'; stateT = PREVIEW_S; return; }
  stateT += dt;
  const T = introImpactAt();
  if (!I.whistle && stateT >= BOSS.introCalm) { I.whistle = true; I.osc = bombWhistle(T - stateT); }   // something coming down
  if (!I.impact && stateT >= T) {
    I.impact = true; stopWhistle(I); bossLands(I);
    shake = 22; boom(0.7, 1.6); beep(55, 0.9, 'sine', 0.25, 30);
    for (let i = 0; i < 70; i++) { const a = rand() * 6.283, d = rand() * 90; puff(I.boss.x + Math.cos(a) * d, I.boss.y + Math.sin(a) * d * 0.8, 1, '#e7cf9f', 160 + rand() * 160, 1.2 + rand() * 1.2, 14 + rand() * 12, { z: 6, grow: 40, vz: 20 }); }
  }
  if (stateT >= T + BOSS.dustHold + BOSS.dustFade) { bossIntro = null; state = 'intro'; stateT = PREVIEW_S; noReadyBar = true; wantFire = wantMine = false; }
}
// drawn over the board (in board space): the growing shadow, then the falling blur just before impact
function drawBossIntroWorld() {
  const I = bossIntro; if (!I || I.impact) return;
  const X = I.boss.x, Y = I.boss.y, k = clamp((stateT - BOSS.introCalm) / BOSS.introShadow, 0, 1);
  if (k > 0) {
    const g = k * k, rx = 0.5 + 108 * g, ry = 0.5 + 100 * g;                                      // a dot that grows faster and faster, to cover the walls
    const sh = ctx.createRadialGradient(X, Y, 0, X, Y, rx); sh.addColorStop(0, `rgba(30,18,8,${0.25 + 0.4 * k})`); sh.addColorStop(0.7, `rgba(30,18,8,${0.2 + 0.35 * k})`); sh.addColorStop(1, 'rgba(30,18,8,0)');
    ctx.fillStyle = sh; ctx.beginPath(); ctx.ellipse(X, Y, rx, ry, 0, 0, 6.283); ctx.fill();
  }
  const left = introImpactAt() - stateT;
  if (left < BOSS.introBlur) {   // a blurred brick-red mass dropping onto the spot, streaked by its speed
    const f = 1 - left / BOSS.introBlur, y = Y - 70 - (1 - f) * 520;
    ctx.save(); ctx.filter = 'blur(10px)';
    const g = ctx.createLinearGradient(0, y - 260, 0, y); g.addColorStop(0, 'rgba(176,80,58,0)'); g.addColorStop(1, 'rgba(150,64,46,.9)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(X, y - 110, 70, 150, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = 'rgba(120,48,34,.95)'; ctx.beginPath(); ctx.ellipse(X, y, 85, 55, 0, 0, 6.283); ctx.fill();
    ctx.restore();
  }
}
function drawBossFlash() {   // the death flash: in, hold, out
  if (bossFlashAt === null) return;
  const e = gameTime - bossFlashAt, a = e < BOSS.flashIn ? e / BOSS.flashIn : e < BOSS.flashIn + BOSS.flashHold ? 1 : 1 - (e - BOSS.flashIn - BOSS.flashHold) / BOSS.flashOut;
  if (a <= 0) { if (e > 1) bossFlashAt = null; return; }
  ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, CW, CH); ctx.restore();
}
// drawn over the whole screen (canvas space): dust that hides everything, then clears
function drawBossIntroDust() {
  const I = bossIntro; if (!I || !I.impact) return;
  const t = stateT - introImpactAt(), a = t < BOSS.dustHold ? 1 : 1 - clamp((t - BOSS.dustHold) / BOSS.dustFade, 0, 1);
  if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = '#d9bf8e'; ctx.fillRect(0, 0, CW, CH);
  for (let i = 0; i < 14; i++) {   // big drifting billows so the cloud has some shape as it thins
    const bx = (i * 173 % CW) + Math.sin(gameTime * 0.7 + i) * 40, by = (i * 97 % CH) + Math.cos(gameTime * 0.5 + i * 2) * 30, br = 120 + (i % 4) * 40;
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, br); g.addColorStop(0, i % 2 ? 'rgba(240,222,186,.8)' : 'rgba(190,160,112,.6)'); g.addColorStop(1, 'rgba(217,191,142,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, br, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}
function bossHalt(t) { t.haltFrom = Math.abs(t.spin); t.atk = 'halt'; t.atkT = 0; }
function bossVolley(t) {   // all ten cannons at once
  const step = Math.PI * 2 / BOSS.guns;
  for (let i = 0; i < BOSS.guns; i++) fireCannon(t, t.turret + i * step, i);
  boom(0.22, 0.4); shake = Math.max(shake, 4);
}
function fireCannon(t, a, i) {
  (t.gunAt || (t.gunAt = []))[i] = gameTime;   // that cannon shows an empty mouth while it reloads (looks only)
  // starts where the cannon mouth appears on screen (it's raised, so up by its height less a bullet's), so the ball you see is its hitbox
  const d = (BOSS.tip + 1) * (t.cfg.scale || 1), x = t.x + Math.cos(a) * d, y = t.y + Math.sin(a) * d - ((18 - BOSS.drop) * 4 - 11), sp = BOSS.ballSpeed * SHOT_SPEED_SCALE;
  if (bulletSolid(x, y)) return;                                // that cannon is pointing into a wall
  bullets.push({ id: ++entitySeq, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, bounces: BOSS.ballBounces, owner: t, rocket: false, cannon: true, age: 0, dead: false });
  puff(x, y - 23, 6, '#e9e1d4', 50, 0.5, 6, { z: 10, grow: 10 }); t.recoil = 1;   // smoke at the mouth (y is already raised)
}
// Boss health bar across the top of the screen, shown once the fight is on. Phase 1 is dark red; as it drains it
// uncovers phase 2's brighter red; in phase 2 that drains to show translucent black. Damage eases down smoothly.
function drawBossBars() {
  const t = tanks.find(t => t.alive && t.cfg.boss && !t.hidden);
  if (!t || !(state === 'play' || state === 'dying' || state === 'clear' || (mp.active && mp.phase !== 'lobby'))) return;
  const hp = Math.max(0, t.hp ?? (t.phase2 ? BOSS.hp2 : BOSS.hp));
  const p1 = t.phase2 ? 0 : hp / BOSS.hp, p2 = t.phase2 ? hp / BOSS.hp2 : 1;
  const glide = (v, to) => v === undefined || Math.abs(to - v) < 0.002 ? to : v + (to - v) * 0.12;   // slowly reveals what's underneath
  t.barP1 = glide(t.barP1, p1); t.barP2 = glide(t.barP2, p2);
  const x = 60, w = CW - 120, y = 11, h = 22, r = 11;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(ctx, x + 2, y + 3, w, h, r); ctx.fill();      // drop shadow
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rr(ctx, x, y, w, h, r); ctx.fill();             // empty: translucent black
  ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip();
  ctx.fillStyle = '#d23b2a'; ctx.fillRect(x, y, w * t.barP2, h);                     // phase 2: brighter red
  ctx.fillStyle = '#7a1a12'; ctx.fillRect(x, y, w * t.barP1, h);                     // phase 1: dark red
  ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(x, y, w, h * 0.4);           // a little gloss on top
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 2; rr(ctx, x, y, w, h, r); ctx.stroke();
  if (t.invulnT > 0) { ctx.strokeStyle = '#f2c230'; ctx.lineWidth = 3; rr(ctx, x - 2.5, y - 2.5, w + 5, h + 5, r + 2.5); ctx.stroke(); }   // invincible: yellow outline
  ctx.font = `700 16px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.strokeText(t.cfg.title || t.cfg.name, CW / 2, y + h / 2 + 1);
  ctx.fillStyle = '#fff'; ctx.fillText(t.cfg.title || t.cfg.name, CW / 2, y + h / 2 + 1);
  ctx.restore();
}
