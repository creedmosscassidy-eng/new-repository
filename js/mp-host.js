'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Multiplayer host: lobby, players, bots, rounds, co-op missions, snapshots ----------
function mpOnClientConn(conn) {
  const rec = { conn, pid: 0 };
  conn.onmessage = d => mpHostMsg(rec, d);
  conn.onclose = () => { if (rec.pid) mpDropPlayer(rec.pid, 'disconnected'); };
  setTimeout(() => { if (!rec.pid && mp.active) { try { conn.close(); } catch (e) {} } }, 6000);   // never said hello
}
function mpReject(conn, reason) { mpSend(conn, { t: 'reject', reason }); setTimeout(() => { try { conn.close(); } catch (e) {} }, 300); }
function mpHostMsg(rec, d) {
  if (!mp.active || mp.role !== 'host' || !d || typeof d !== 'object') return;
  mp.stats.in++;
  const p = rec.pid ? mp.players.get(rec.pid) : null;
  if (p) p.lastMsgAt = mpNow();
  switch (d.t) {
    case 'hello': {
      if (rec.pid) return;
      if (d.v !== MP_VERSION) return mpReject(rec.conn, 'You and the host have different versions of the game. Both refresh the page.');
      if (mp.phase !== 'lobby') return mpReject(rec.conn, 'That match has already started. Try again when it returns to the lobby.');
      if (mp.players.size >= MP_MAX) return mpReject(rec.conn, 'That lobby is full (4/4 players).');
      const np = mpAddPlayer({ name: d.name, conn: rec.conn, cos: d.cos }); rec.pid = np.pid;
      mpSend(rec.conn, { t: 'welcome', pid: np.pid, code: mp.code, c: np.color, by: np.colorTakenBy });
      beep(660, 0.08, 'triangle', 0.04, 990);
      mpBroadcastLobby(); mpRenderLobby(); return;
    }
    case 'in': if (!p) return; {
      const i = p.input;
      i.mx = clamp(+d.mx || 0, -1, 1); i.my = clamp(+d.my || 0, -1, 1);
      if (Number.isFinite(+d.aim)) i.aim = +d.aim;
      if (Number.isInteger(d.f) && d.f >= i.f) i.f = d.f;
      if (Number.isInteger(d.m) && d.m >= i.m) i.m = d.m;
      return;
    }
    case 'cos': if (!p || mp.phase !== 'lobby') return; {   // a player changed their look in the lobby: first come keeps a colour
      const want = cleanColor(d.cos && d.cos.color), owner = want ? mpColorOwner(want, p.pid) : null;
      p.cos = cleanCos(d.cos);
      if (want && !owner) p.color = want;
      mpSend(rec.conn, { t: 'cosr', ok: owner ? 0 : 1, by: owner ? owner.name : '', c: p.color });
      mpBroadcastLobby(); mpRenderLobby(); return;
    }
    case 'name': if (!p) return; p.name = cleanName(d.name); if (p.tank) p.tank.name = p.name; mpBroadcastLobby(); mpRenderLobby(); return;
    case 'ping': if (p) mpSend(rec.conn, { t: 'pong', ts: d.ts }); return;
    case 'hpong': if (p && Number.isFinite(d.ts)) p.ping = Math.round((mpNow() - d.ts) * 1000); return;
    case 'bye': if (p) mpDropPlayer(p.pid, 'left'); return;
  }
}
function mpDropPlayer(pid, why) {
  const p = mp.players.get(pid); if (!p || !mp.active) return;
  mp.players.delete(pid);
  if (p.conn) { p.conn.onclose = null; try { p.conn.close(); } catch (e) {} }
  if (mp.phase !== 'lobby') {
    if (p.tank && p.tank.alive) { p.tank.alive = false; puff(p.tank.x, p.tank.y, 18, '#e9e1d4', 60, 0.9, 7, { z: 12, grow: 14 }); }
    mp.feed.push({ id: ++mp.feedSeq, dc: 1, v: pid, vn: p.name, vs: p.slot, why });
    mpMusic();
  }
  mpBroadcastLobby(); mpRenderLobby();
}
function mpLobbyPayload() {
  return { t: 'lobby', code: mp.code, bo: mp.bestOf, md: mp.mode, phase: mp.phase, transport: mp.transport, lv: mp.customLevel ? mp.customLevel.name : '',
    players: [...mp.players.values()].sort((a, b) => a.slot - b.slot).map(p => ({ pid: p.pid, name: p.name, slot: p.slot, host: !!p.local, bot: p.bot, ping: p.ping, wins: p.wins, c: p.color, cs: { pattern: p.cos.pattern, trail: p.cos.trail, boom: p.cos.boom, tread: p.cos.tread } })) };
}
function mpBroadcastLobby() { if (mp.role !== 'host') return; const l = mpLobbyPayload(); mpBroadcast(l); if (mp.roomHost) roomHostOut(l); }
function mpAddBot() {
  if (mp.role !== 'host' || mp.phase !== 'lobby' || mp.players.size >= MP_MAX) return;
  const n = [...mp.players.values()].filter(p => p.bot).length + 1;
  mpAddPlayer({ name: 'Test bot ' + n, bot: true }); mpBroadcastLobby(); mpRenderLobby();
}
const mpMinPlayers = () => mp.mode === 'coop' ? 1 : 2;
function mpStartMatch() {
  if (mp.role !== 'host' || mp.players.size < mpMinPlayers()) return;
  mp.matchSeed = (Math.random() * 1e9) | 0; mp.round = 0; mp.feed = []; mp.lb = {}; mp.matchWinner = 0; mp.endShown = false;
  for (const p of mp.players.values()) p.wins = 0;
  if (mp.mode === 'coop') { mp.mission = 1; mp.redos = COOP_START_REDOS; mp.coopScore = 0; mp.coopNextFresh = true; mp.coopResult = ''; }
  mpStartRound();
}

// ---- Co-op campaign: everyone plays the single-player missions together against the enemy tanks ----
function missionDef(n) { return campaignMap(n); }
// open squares nearest the mission's player start, one per player
function coopSpawnCells(px, py, n, enemies = []) {
  // Spread the team out from the mission's start: the nearest open squares (walking distance, so nobody starts behind
  // a wall) that are 3 squares from each other and no nearer the enemies than the start. Cramped maps relax the gap.
  const sc = clamp(Math.floor(px / CELL), 0, COLS - 1), sr = clamp(Math.floor(py / CELL), 0, ROWS - 1);
  const seen = new Set([sr * COLS + sc]), q = [[sc, sr]], open = [];
  while (q.length) {
    const [c, r] = q.shift(); if (grid[r][c] === 0) open.push([c, r]);
    for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const nc = c + dc, nr = r + dr; if (tankBlockCell(nc, nr)) continue; const k = nr * COLS + nc; if (!seen.has(k)) { seen.add(k); q.push([nc, nr]); } }
  }
  const foeDist = (c, r) => enemies.reduce((m, e) => Math.min(m, Math.hypot(e.x / CELL - 0.5 - c, e.y / CELL - 0.5 - r)), Infinity);
  const startFoe = foeDist(sc, sr);
  for (const gap of [3, 2, 1]) {
    const out = [];
    for (const [c, r] of open) {
      if (out.length >= n) break;
      if (out.some(([oc, or]) => Math.hypot(oc - c, or - r) < gap)) continue;
      if (gap > 1 && foeDist(c, r) < Math.min(startFoe, 5)) continue;
      out.push([c, r]);
    }
    if (out.length >= n) return out;
  }
  const out = open.slice(0, n);
  while (out.length < n) out.push([sc, sr]);
  return out;
}
function mpStartCoopMission(fresh) {
  const def = mp.customLevel ? parseMap(mp.customLevel.rows) : missionDef(mp.mission);
  applyLevelTweaks(mp.customLevel ? mp.customLevel.tweaks : null); mp.levelName = mp.customLevel ? mp.customLevel.name : '';
  if (fresh || !mp.coopSpawn) { mp.coopSpawn = def.enemies.map(e => ({ ...e, dead: false })); mp.coopDeaths = 0; }   // a redo keeps destroyed tanks destroyed
  grid = def.grid; wallsDirty = true; gridVersion++; mp.lastGv = gridVersion;
  mpResetWorld();
  const list = [...mp.players.values()].sort((a, b) => a.slot - b.slot), cells = coopSpawnCells(def.player.x, def.player.y, list.length, mp.coopSpawn.filter(e => !e.dead));
  const sp = [], en = [];
  list.forEach((p, i) => {
    const [c, r] = cells[i], t = mpMakeTank(p.pid, p.slot, p.name, c * CELL + CELL / 2, r * CELL + CELL / 2);
    t.isPlayer = true; t.body = t.turret = 0;          // enemy AI targets anything marked isPlayer
    p.tank = t; tanks.push(t); mp.tankById.set(p.pid, t); p.firesDone = p.input.f; p.minesDone = p.input.m;
    sp.push([p.pid, p.slot, p.name, t.x, t.y, 0]);
  });
  let id = 0;
  for (const s of mp.coopSpawn) {
    if (s.dead) continue;
    const t = makeTank(s.x, s.y, TYPES[s.type], false, s);
    t.pid = -(++id); t.enemy = true; t.name = t.cfg.name;
    tanks.push(t); mp.tankById.set(t.pid, t); en.push([t.pid, s.type, t.x, t.y, r2(t.body)]);
  }
  player = mp.tankById.get(mp.localPid) || null;
  mp.round = mp.mission; mp.roundWinner = 0; mp.pendingEnd = -1; mp.coopResult = '';
  mpBroadcast({ t: 'rd', md: 'coop', rd: mp.round, mi: mp.mission, rx: mp.redos, g: encodeGrid(), gv: gridVersion, sp, en, ln: mp.levelName, tw: mp.customLevel ? mp.customLevel.tweaks : null, bo: mp.bestOf, wins: list.map(p => [p.pid, p.wins]) });
  mpSetPhase('countdown', 3);
}
function mpEndCoopMission(passed) {
  if (passed && (mp.customLevel || mp.mission >= CAMPAIGN_LENGTH)) {   // a built level is a single stage, and the campaign ends at CAMPAIGN_LENGTH: clearing it wins
    mp.coopResult = 'won';
    mpBroadcast({ t: 'end', coop: 1, won: 1, mi: mp.mission, cs: mp.coopScore, sc: [...mp.players.values()].map(p => [p.pid, p.name, p.slot, 0]) });
    mpSetPhase('matchEnd', 0); return;
  }
  if (passed) {
    const flawless = mp.coopDeaths === 0, gain = flawless && mp.redos < COOP_MAX_REDOS;
    if (gain) mp.redos++;
    mp.coopResult = gain ? 'flawless' : flawless ? 'flawless-max' : 'pass';
    mp.mission++; mp.coopNextFresh = true;
    mpSetPhase('roundEnd', 3.6);
  } else if (mp.redos > 0) {
    mp.redos--; mp.coopResult = 'redo'; mp.coopNextFresh = false;
    mpSetPhase('roundEnd', 3.6);
  } else {
    mp.coopResult = 'over';
    mpBroadcast({ t: 'end', coop: 1, mi: mp.mission, cs: mp.coopScore, sc: [...mp.players.values()].map(p => [p.pid, p.name, p.slot, 0]) });
    mpSetPhase('matchEnd', 0);
  }
}

function mpStartRound() {
  if (mp.mode === 'coop') { mpStartCoopMission(mp.coopNextFresh); return; }
  mp.round++;
  const custom = mp.customLevel, def = custom ? parseMap(custom.rows) : null;   // battle on a built level: its layout, and its enemy tanks fight everyone
  const arena = custom ? { grid: def.grid } : genArena((mp.matchSeed + mp.round * 7919) >>> 0);
  grid = arena.grid; wallsDirty = true; gridVersion++; mp.lastGv = gridVersion;
  mpResetWorld();
  applyLevelTweaks(custom ? custom.tweaks : null); mp.levelName = custom ? custom.name : '';
  const list = [...mp.players.values()].sort((a, b) => a.slot - b.slot);
  const spawns = custom ? battleSpawnCells(def, list.length) : arena.spawns;
  const sp = [], en = [];
  list.forEach((p, i) => {
    const [c, r] = spawns[i], t = mpMakeTank(p.pid, p.slot, p.name, c * CELL + CELL / 2, r * CELL + CELL / 2);
    if (custom && def.enemies.length) t.isPlayer = true;   // enemy AI targets anything marked isPlayer
    p.tank = t; tanks.push(t); mp.tankById.set(p.pid, t); p.firesDone = p.input.f; p.minesDone = p.input.m;
    sp.push([p.pid, p.slot, p.name, t.x, t.y, r2(t.body)]);
  });
  player = mp.tankById.get(mp.localPid) || null;
  if (custom) { let id = 0; for (const s of def.enemies) {
    const t = makeTank(s.x, s.y, TYPES[s.type], false, { ...s, dead: false });
    t.pid = -(++id); t.enemy = true; t.name = t.cfg.name;
    tanks.push(t); mp.tankById.set(t.pid, t); en.push([t.pid, s.type, t.x, t.y, r2(t.body)]);
  } }
  mp.roundWinner = 0; mp.pendingEnd = -1;
  mpBroadcast({ t: 'rd', rd: mp.round, g: encodeGrid(), gv: gridVersion, sp, en, ln: mp.levelName, tw: custom ? custom.tweaks : null, bo: mp.bestOf, wins: list.map(p => [p.pid, p.wins]) });
  mpSetPhase('countdown', 3);
}
// Round/match over: every shot fizzles and every mine is defused (no blast), so nothing lingers.
function mpClearShots() {
  for (const b of bullets) if (!b.dead) puff(b.x, b.y, 5, '#efe7da', 40, 0.35, 3, { z: 10, grow: 6 });
  for (const m of mines) if (!m.dead) puff(m.x, m.y, 8, '#e9e1d4', 30, 0.6, 5, { z: 4, grow: 8 });
  bullets = []; mines = [];
  mp.cBullets = new Map(); mp.cMines = new Map();   // clients: forget them too, so their removal isn't shown as an explosion
}
const MP_SHOTS_OVER = new Set(['roundEnd', 'matchEnd', 'lobby']);
function mpSetPhase(ph, t = 0) {
  const prev = mp.phase; mp.phase = ph; mp.phaseT = t;
  if (MP_SHOTS_OVER.has(ph)) mpClearShots();          // before the snapshot, so clients get empty lists
  if (mp.role === 'host') mpBroadcast(mpSnapshot());
  mpPhaseChanged(prev, ph);
}
function mpOnKill(t, by) {
  const k = by && by.pid ? by : null;
  // leaderboard: { pid: { d: deaths, k: { tankName or 'Players': kills } } }
  const lbRec = pid => mp.lb[pid] || (mp.lb[pid] = { d: 0, k: {} });
  if (t.human) lbRec(t.pid).d++;
  if (k && k.human && k !== t) { const r = lbRec(k.pid), n = t.human ? 'Players' : t.cfg.name; r.k[n] = (r.k[n] || 0) + 1; }
  if (mp.mode === 'coop') {
    if (t.human) mp.coopDeaths++;
    else if (t.enemy) { if (t.spawn) t.spawn.dead = true; if (by !== t) mp.coopScore += t.cfg.score || 0; }
  }
  mp.feed.push({ id: ++mp.feedSeq, k: k ? k.pid : 0, kn: k ? k.name : '', ks: k && k.human ? k.slot : -1, kc: k && !k.human ? k.cfg.color : '',
    v: t.pid, vn: t.name, vs: t.human ? t.slot : -1, vc: t.human ? '' : t.cfg.color, self: !!(k && k === t) });
  if (mp.feed.length > 30) mp.feed.shift();
  mpMusic();
}
function mpEndRound(winnerPid) {
  const mode = MP_MODES[mp.mode], w = mp.players.get(winnerPid);
  mode.onRoundWon(w); mp.roundWinner = w ? winnerPid : 0;
  let mw = mode.matchWinner([...mp.players.values()], mp.bestOf);
  if (!mw && mp.players.size < 2) mw = (w && w.pid) || ([...mp.players.keys()][0] || 0);   // everyone else left
  if (mw) { mp.matchWinner = mw; mpBroadcast({ t: 'end', w: mw, sc: [...mp.players.values()].map(p => [p.pid, p.name, p.slot, p.wins]) }); mpSetPhase('matchEnd', 0); }
  else mpSetPhase('roundEnd', 3.6);
}
// simple computer player for testing (aims at the nearest tank, fires when it has a straight line)
function mpClearLine(a, b) { const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 8); for (let i = 3; i < n; i++) { const k = i / n; if (bulletSolid(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k)) return false; } return true; }
function mpBotInput(p, t, dt) {
  const ai = p.ai || (p.ai = { wT: 0, mx: 0, my: 0, fireT: 1 + rand() });
  const foes = tanks.filter(o => o.alive && o !== t && (mp.mode !== 'coop' || o.enemy));   // co-op bots fight the enemy tanks
  if (!foes.length) return { mx: 0, my: 0, aim: t.turret };
  const f = foes.reduce((a, b) => dist(a, t) < dist(b, t) ? a : b);
  ai.wT -= dt;
  if (ai.wT <= 0) { ai.wT = 0.6 + rand() * 1.2; const a = dist(t, f) > 220 ? Math.atan2(f.y - t.y, f.x - t.x) + (rand() - 0.5) * 1.4 : rand() * 6.283; ai.mx = Math.cos(a); ai.my = Math.sin(a); }
  ai.fireT -= dt; let fireNow = false;
  if (ai.fireT <= 0 && mpClearLine(t, f)) { fireNow = true; ai.fireT = 0.8 + rand(); }
  return { mx: ai.mx, my: ai.my, aim: Math.atan2(f.y - t.y, f.x - t.x) + (rand() - 0.5) * 0.12, fire: fireNow, mine: rand() < 0.002 };
}
function mpSnapshot() {
  const s = { t: 's', k: ++mp.tick, ph: mp.phase, pt: r1(mp.phaseT), rd: mp.round, rw: mp.roundWinner, mw: mp.matchWinner, bo: mp.bestOf, gv: gridVersion,
    md: mp.mode, mi: mp.mission, rx: mp.redos, cr: mp.coopResult, cs: mp.coopScore, pz: mp.paused ? 1 : 0,
    w: [...mp.players.values()].map(p => [p.pid, p.wins]),
    tk: tanks.filter(t => t.pid).map(t => [t.pid, r1(t.x), r1(t.y), r2(t.body), r2(t.turret), r1(t.vx), r1(t.vy), t.alive ? 1 : 0, r1(t.trackPhase), r1(t.recoil), t.boomed ? 2 : t.fuse > 0 ? 1 : 0]),
    zp: tanks.filter(t => t.pid && t.alive && t.zap && t.zap.pid).map(t => [t.pid, t.zap.pid]),   // Taser beams: [taser, target]
    fd: fields.map(f => [r1(f.x), r1(f.y), r1(f.t)]),                                        // shock patches
    ms: missiles.map(m => [r1(m.x), r1(m.y), r1(m.tx), r1(m.ty), m.phase === 'rise' ? 0 : m.phase === 'wait' ? 1 : 2, r2(m.t)]),   // boss missiles
    bp: tanks.filter(t => t.pid && t.phase2).map(t => [t.pid, r2(t.hatch || 0), t.invulnT > 0 ? 1 : 0, t.dyingT !== undefined ? r2(t.dyingT) : -1]),
    bf: bossFlashAt === null ? -1 : r2(gameTime - bossFlashAt),   // boss death flash   // boss phase 2
    rh: tanks.filter(t => t.pid && t.alive && t.heat > 0).map(t => [t.pid, r2(t.heat)]),   // railgun barrel heat (looks only)
    rg: tanks.filter(t => t.pid && t.alive && t.rail).map(t => [t.pid, t.rail.phase === 'beam' ? 2 : 1, r2(t.rail.ang), r2(t.rail.t)]),   // railgun aim lines / beams
    bl: bullets.filter(b => !b.dead).map(b => [b.id, r1(b.x), r1(b.y), r1(b.vx), r1(b.vy), b.bounces, b.owner.pid || 0, b.rocket ? 1 : 0, b.cannon ? 1 : 0]),
    bh: tanks.filter(t => t.pid && t.alive && t.cfg.hp).map(t => [t.pid, t.hp ?? t.cfg.hp]),   // boss health
    mn: mines.filter(m => !m.dead).map(m => [m.id, r1(m.x), r1(m.y), m.owner.pid || 0, r2(m.age), r2(m.fuse)]),
    fe: mp.feed.slice(-8), lb: mp.lb };
  if (gridVersion !== mp.lastGv) { s.g = encodeGrid(); mp.lastGv = gridVersion; }
  return s;
}
function mpHostTick(dt, now) {
  roomHostPoll(now);
  for (const p of [...mp.players.values()]) if (p.conn && now - p.lastMsgAt > TIMEOUT_S) mpDropPlayer(p.pid, 'timed out');
  mp.pingAcc += dt; if (mp.pingAcc >= 1) { mp.pingAcc = 0; mpBroadcast({ t: 'hping', ts: now }); }
  if (mp.phase === 'lobby') { mp.lobbyAcc += dt; if (mp.lobbyAcc >= 2) { mp.lobbyAcc = 0; mpBroadcastLobby(); mpRenderLobby(); } wantFire = wantMine = false; roomHostFlush(now); return; }
  if (mp.paused) {   // host paused: nothing moves, timers stand still; inputs made during the pause are discarded
    for (const p of mp.players.values()) { p.firesDone = p.input.f; p.minesDone = p.input.m; }
    wantFire = wantMine = false;
    mp.snapAcc += dt; if (mp.snapAcc >= 0.25) { mp.snapAcc = 0; mpBroadcast(mpSnapshot()); }
    roomHostFlush(now); return;
  }
  if (mp.phase === 'countdown') {
    if (player && player.alive) player.turret = localInput(player).aim;
    mp.phaseT -= dt; if (mp.phaseT <= 0) mpSetPhase('fight', 0);
  } else if (mp.phase === 'fight' || mp.phase === 'roundEnd') {
    if (mp.phase === 'fight') {
      mp.fightT += dt;
      for (const p of mp.players.values()) {
        const t = p.tank; if (!t || !t.alive) continue;
        let inp;
        if (p.local) inp = localInput(t);
        else if (p.bot) inp = mpBotInput(p, t, dt);
        else { const i = p.input; inp = { mx: i.mx, my: i.my, aim: i.aim, fire: i.f > p.firesDone, mine: i.m > p.minesDone }; p.firesDone = i.f; p.minesDone = i.m; }
        controlTank(t, inp, dt);
      }
      if (mp.mode === 'coop' || mp.customLevel) {   // enemy tanks: the normal single-player AI, each one targeting its nearest player
        const local = player;
        for (const t of tanks) {
          if (!t.alive || !t.enemy) continue;
          const humans = tanks.filter(h => h.alive && h.human); if (!humans.length) break;
          player = humans.reduce((a, b) => dist(a, t) < dist(b, t) ? a : b);
          updateEnemy(t, dt);
        }
        player = local;
      }
      separateTanks();
    }
    updateBullets(dt); updateMines(dt);    // (both lists are emptied when the round ends)
    if (mp.phase === 'fight' && mp.mode === 'coop') {
      const humansAlive = tanks.some(t => t.alive && t.human), enemiesAlive = tanks.some(t => t.alive && t.enemy);
      if (!humansAlive || !enemiesAlive) {   // short grace so a last-second trade counts
        if (mp.pendingEnd < 0) mp.pendingEnd = 0.8;
        mp.pendingEnd -= dt;
        if (mp.pendingEnd <= 0) mpEndCoopMission(tanks.some(t => t.alive && t.human));
      }
    } else if (mp.phase === 'fight') {
      const alive = [...mp.players.values()].filter(p => p.tank && p.tank.alive).map(p => p.pid);
      const res = MP_MODES[mp.mode].roundResult(alive);
      if (res.over) { if (mp.pendingEnd < 0) mp.pendingEnd = 1.0; mp.pendingEnd -= dt; if (mp.pendingEnd <= 0) mpEndRound(res.winner); }   // short grace for trades
    } else { mp.phaseT -= dt; if (mp.phaseT <= 0) mpStartRound(); }
  }
  wantFire = wantMine = false;
  mp.snapAcc += dt;
  if (mp.snapAcc >= 1 / SNAP_HZ) { mp.snapAcc = 0; mpBroadcast(mpSnapshot()); }
  roomHostFlush(now);
}
function mpBackToLobby() {
  if (mp.role !== 'host') return;
  applyLevelTweaks(null);
  mpResetWorld(); grid = genArena((Math.random() * 1e9) | 0).grid; wallsDirty = true;
  for (const p of mp.players.values()) { p.wins = 0; p.tank = null; }
  mpSetPhase('lobby', 0); mpBroadcastLobby();
}
