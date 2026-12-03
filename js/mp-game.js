'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------------------------------------------------------------- arenas (original layouts, new one every round)
function genArena(seed) {
  const R = mulberry32(seed), spawns = [[1, 1], [COLS - 2, ROWS - 2], [COLS - 2, 1], [1, ROWS - 2]];
  for (let attempt = 0; attempt < 60; attempt++) {
    const g = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    // 4-way mirrored so every spawn corner gets the same cover
    const set4 = (c, r, v) => { for (const [cc, rw] of [[c, r], [COLS - 1 - c, r], [c, ROWS - 1 - r], [COLS - 1 - c, ROWS - 1 - r]]) if (cc >= 0 && rw >= 0 && cc < COLS && rw < ROWS) g[rw][cc] = v; };
    const style = Math.floor(R() * 4);   // 0 blocks, 1 boxes, 2 holes, 3 mixed
    const pick = () => { const x = R(); return style === 0 ? (x < 0.85 ? 1 : 2) : style === 1 ? (x < 0.6 ? 2 : 1) : style === 2 ? (x < 0.45 ? 3 : x < 0.8 ? 1 : 2) : (x < 0.5 ? 1 : x < 0.8 ? 2 : 3); };
    const segs = 4 + Math.floor(R() * 4);
    for (let i = 0; i < segs; i++) {
      const v = pick(), c = 2 + Math.floor(R() * 9), r = 1 + Math.floor(R() * 5), len = 2 + Math.floor(R() * 3);
      if (R() < 0.5) for (let k = 0; k < len; k++) set4(c + k, r, v); else for (let k = 0; k < len; k++) set4(c, r + k, v);
    }
    if (R() < 0.65) { const v = pick(), w = 1 + Math.floor(R() * 2); for (let dc = 0; dc < w; dc++) for (let dr = 0; dr < 2; dr++) set4(10 - dc, 5 + dr, v); }
    for (const [sc, sr] of spawns) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const c = sc + dc, r = sr + dr; if (c >= 0 && r >= 0 && c < COLS && r < ROWS) g[r][c] = 0; }
    const reach = reachable(g, spawns[0][0], spawns[0][1]);
    if (!spawns.every(([c, r]) => reach.has(r * COLS + c)) || reach.size < 170) continue;
    return { grid: g, spawns };
  }
  return { grid: Array.from({ length: ROWS }, () => Array(COLS).fill(0)), spawns };
}
const encodeGrid = () => grid.map(r => r.join('')).join('');
function decodeGrid(s) {
  if (typeof s !== 'string' || s.length !== COLS * ROWS || /[^0-3]/.test(s)) return null;
  return Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => +s[r * COLS + c]));
}
function mpMakeTank(pid, slot, name, x, y) {
  const t = makeTank(x, y, mpCfg(slot), false);
  t.pid = pid; t.slot = slot; t.name = name; t.human = true; t.isLocal = pid === mp.localPid; t.fireCd = 0; t.cos = mpCosFor(pid);
  t.body = t.turret = Math.atan2(H / 2 - y, W / 2 - x);   // spawn facing the middle
  return t;
}
function mpResetWorld() {
  tanks = []; bullets = []; mines = []; parts = []; fields = []; missiles = []; player = null; dctx.clearRect(0, 0, W, H);
  mp.tankById = new Map(); mp.cBullets = new Map(); mp.cMines = new Map();
}

// ---------------------------------------------------------------- enter / exit multiplayer
function mpEnter(role) {
  Object.assign(mp, { active: true, role, phase: 'lobby', phaseT: 0, players: new Map(), localPid: 0, nextPid: 1, round: 0, feed: [], feedSeq: 0, lastFeedSeen: 0,
    mode: 'lts', mission: 1, redos: COOP_START_REDOS, coopScore: 0, coopResult: '', coopSpawn: null, coopDeaths: 0, coopNextFresh: true, paused: false,
    roundWinner: 0, matchWinner: 0, pendingEnd: -1, lb: {}, customLevel: null, levelName: '', colorNote: '', tick: 0, fireCount: 0, mineCount: 0, rtt: 0, corr: null, lobby: null, exiting: false, endShown: false, reconnecting: 0 });
  mp.lastMsgAt = mpNow();
  state = 'mp'; gameStarted = false; paused = false; TankMusic.stop(0.4);
  showDebug(false); showTankDebug(false);
  mpResetWorld();
  grid = genArena((Math.random() * 1e9) | 0).grid; wallsDirty = true;   // empty arena preview behind the lobby
  ['title', 'over', 'mpMenu', 'mpJoin'].forEach(id => $(id).classList.add('hidden'));
  $('hud').classList.add('hidden');
  if (role === 'host' && bldHostPick) { mp.customLevel = levelById(bldHostPick); bldHostPick = ''; }   // came from the builder's Host button
}
function mpCloseNet() {
  if (mp.roomHost) { mp.roomHost.close(); mp.roomHost = null; }
  if (mp.localHub) { mp.localHub.close(); mp.localHub = null; }
  if (mp.online) { mp.online.close(); mp.online = null; }
  if (mp.relay) { mp.relay.close(); mp.relay = null; }
  if (mp.conn) { const c = mp.conn; mp.conn = null; c.onclose = null; c.onmessage = null; try { c.close(); } catch (e) {} }
  for (const p of mp.players.values()) if (p.conn) { p.conn.onclose = null; try { p.conn.close(); } catch (e) {} }
}
// Leave multiplayer. screen: 'menu' (multiplayer menu) | 'join' (join screen) | 'title'
function mpExit(msg, screen = 'menu') {
  if (!mp.active || mp.exiting) return;
  mp.exiting = true;
  if (mp.role === 'host') mpBroadcast({ t: 'bye', reason: 'host-left' });
  else if (mp.conn) mpSend(mp.conn, { t: 'bye' });
  setTimeout(mpCloseNet, 150);
  TankMusic.stop(0.4);
  mp.active = false; mp.role = null; mp.confetti = []; applyLevelTweaks(null);
  ['mpLobby', 'mpEnd', 'mpRoundBoard', 'mpSpec', 'mpHud'].forEach(id => $(id).classList.add('hidden'));
  $('mpFeed').innerHTML = ''; $('hud').classList.remove('hidden');
  state = 'title'; loadMission(1, true); state = 'title';
  if (screen === 'join') mpShowScreen('mpJoin', msg, true);
  else if (screen === 'menu') mpShowScreen('mpMenu', msg, !!msg);
  else $('title').classList.remove('hidden');
}
function mpShowScreen(id, msg, isErr) {
  ['title', 'mpMenu', 'mpJoin'].forEach(s => $(s).classList.add('hidden'));
  $(id).classList.remove('hidden');
  const m = $(id === 'mpJoin' ? 'mpJoinStatus' : 'mpMenuMsg'); m.textContent = msg || ''; m.classList.toggle('err', !!isErr);
}
addEventListener('beforeunload', () => { if (mp.active) { if (mp.role === 'host') mpBroadcast({ t: 'bye', reason: 'host-left' }); else mpSend(mp.conn, { t: 'bye' }); } });

// ---------------------------------------------------------------- HOST
function mpAddPlayer({ name, conn = null, bot = false, local = false, cos = null }) {
  const used = new Set([...mp.players.values()].map(p => p.slot));
  let slot = 0; while (used.has(slot)) slot++;
  const look = cleanCos(cos), want = cos ? cleanColor(cos.color) : null, taken = want ? mpColorOwner(want) : null;
  const p = { pid: mp.nextPid++, name: cleanName(name), slot, conn, bot, local, color: mpFreeColor(bot ? null : want), cos: look, colorTakenBy: taken ? taken.name : '', wins: 0, ping: 0, lastMsgAt: mpNow(),
    input: { mx: 0, my: 0, aim: 0, f: 0, m: 0 }, firesDone: 0, minesDone: 0, tank: null, ai: null };
  mp.players.set(p.pid, p);
  return p;
}
function mpTransportLabel() {
  const parts = [];
  if (mp.roomHost) parts.push('Claude room');
  if (mp.relay) parts.push('relay');
  if (mp.online) parts.push('online peer-to-peer');
  parts.push('this browser');
  return parts.join(' + ');
}
async function mpHost() {
  const name = cleanName($('mpName').value); store.set('rb_name', name);
  mpEnter('host');
  mp.localPid = mpAddPlayer({ name, local: true, cos: myCos }).pid;
  mp.code = mpNewCode();
  mpShowLobby();
  await roomReady;
  // 1. Claude room (when published as an Artifact): goes through Claude's servers, so firewalls don't matter
  if (roomApi) {
    mpLobbyStatus('Opening your room…');
    for (let attempt = 0; attempt < 4 && mp.active; attempt++) {
      const h = await roomHostOpen(mp.code);
      if (h && h.taken) { mp.code = mpNewCode(); continue; }
      if (h) mp.roomHost = h;
      break;
    }
    if (!mp.active) { if (mp.roomHost) mp.roomHost.close(); return; }
    if (mp.roomHost) { mpBroadcastLobby(); mpLobbyStatus('Share the code with your friends. Start when at least 2 players are here.'); }
  }
  // 2. relay server: forwards messages over a normal web connection, so firewalls don't matter
  if (!inArtifact && RELAY_URL) {
    mpLobbyStatus('Connecting to the relay server…');
    for (let attempt = 0; attempt < 4 && mp.active; attempt++) {
      try { mp.relay = await relayHost(mp.code, mpOnClientConn); break; }
      catch (e) { if (e && e.type === 'unavailable-id') { mp.code = mpNewCode(); mpRenderLobby(); continue; } break; }   // code taken: pick another
    }
    if (!mp.active) { if (mp.relay) { mp.relay.close(); mp.relay = null; } return; }
    if (mp.relay) mpLobbyStatus('Share the code with your friends. Start when at least 2 players are here.');
  }
  mp.localHub = makeLocalHost(mp.code, mpOnClientConn);
  mp.transport = mpTransportLabel(); mpRenderLobby();
  // 2. direct online (peer-to-peer) for copies opened as a plain file (an Artifact page can't make direct connections)
  if (inArtifact) {
    if (!mp.roomHost) mpLobbyStatus("Couldn't open a multiplayer room. Make sure you're signed in to Claude, then leave and host again.", true);
    mp.transport = mpTransportLabel(); mpRenderLobby(); return;
  }
  // 3. direct peer-to-peer (fallback; also lets older copies of the game join)
  const haveOther = () => mp.roomHost || mp.relay;
  if (!haveOther()) mpLobbyStatus('Registering your room online…');
  for (let attempt = 0; attempt < 4 && mp.active && mp.role === 'host'; attempt++) {
    try {
      mp.online = await onlineHost(mp.code, mpOnClientConn);
      if (!mp.active) { mp.online.close(); mp.online = null; return; }
      if (!haveOther()) mpLobbyStatus('Share the code with your friends. Start when at least 2 players are here.');
      break;
    } catch (e) {
      if (e && e.type === 'unavailable-id' && !haveOther()) {   // code already taken online: pick another
        mp.localHub.close(); mp.code = mpNewCode(); mp.localHub = makeLocalHost(mp.code, mpOnClientConn); mpRenderLobby(); continue;
      }
      if (!haveOther()) mpLobbyStatus(e && e.type === 'no-lib' ? "Online play couldn't load (no internet?). Only other windows in this browser can join." : "Couldn't register online. Only other windows in this browser can join.", true);
      break;
    }
  }
  mp.transport = mpTransportLabel(); mpRenderLobby();
}

// ---------------------------------------------------------------- CLIENT
async function mpJoin(code, isRetry = false) {
  code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { mpShowScreen('mpJoin', 'Room codes are 4 letters (A–Z).', true); return false; }
  const name = cleanName(store.get('rb_name') || $('mpName').value);
  if (!isRetry) mpShowScreen('mpJoin', 'Looking for the game…', false);
  const forceOnline = /[?&]online=1/.test(location.search);
  let conn = null;
  await roomReady;
  if (roomApi && !forceOnline) conn = await roomJoin(code);          // Claude room first: works through any firewall
  if (!conn && !forceOnline) conn = await localJoin(code);
  if (!conn && inArtifact) {
    if (!isRetry) mpShowScreen('mpJoin', roomApi ? `No game found with code ${code}. Check the code, and that the host is still in the lobby of this same game page.` : "Couldn't reach the multiplayer room. Make sure you're signed in to Claude.", true);
    return false;
  }
  // relay server next: works through any firewall
  let relayErr = null;
  if (!conn && RELAY_URL) {
    if (!isRetry) mpShowScreen('mpJoin', 'Connecting through the relay server…', false);
    try { conn = await relayJoin(code); }
    catch (e) { relayErr = e; if (e.type === 'relay-full') { if (!isRetry) mpShowScreen('mpJoin', joinErrorText(e, code), true); return false; } }
  }
  // direct peer-to-peer last (hosts on older copies of the game, or no relay configured)
  if (!conn) {
    if (!isRetry) mpShowScreen('mpJoin', 'Trying a direct connection…', false);
    try { conn = await onlineJoin(code); }
    catch (e) {
      // "no game" from either route means no game; otherwise prefer the relay's reason when it was the problem
      const shown = e.type === 'peer-unavailable' || (relayErr && relayErr.type === 'peer-unavailable') ? { type: 'peer-unavailable' } : relayErr && e.type !== 'ice-failed' ? relayErr : e;
      if (!isRetry) mpShowScreen('mpJoin', joinErrorText(shown, code), true);
      return false;
    }
  }
  if (!isRetry) mpEnter('client');
  mp.code = code; mp.conn = conn;
  mp.transport = conn.kind === 'room' ? 'Claude room (through Claude\'s servers)' : conn.kind === 'relay' ? 'Relay server' : conn.kind === 'local' ? 'This browser' : 'Online (peer-to-peer)';
  mp.lastMsgAt = mpNow(); mp.welcomed = false;
  conn.onmessage = mpClientMsg; conn.onclose = mpClientLost;
  mpSend(conn, { t: 'hello', v: MP_VERSION, name, cos: myCos });
  if (!isRetry) { mpShowLobby(); mpLobbyStatus('Connected. Waiting for the lobby…'); }
  setTimeout(() => { if (mp.active && mp.conn === conn && !mp.welcomed && !mp.exiting) mpExit("The host didn't respond. Try again.", 'join'); }, 6000);
  return true;
}
async function mpClientLost() {
  if (!mp.active || mp.exiting || mp.role !== 'client') return;
  if (mp.phase !== 'lobby') { mpExit('Lost connection to the host.', 'menu'); return; }
  // in the lobby: try to reconnect a few times
  mp.conn = null;
  for (let i = 1; i <= RECONNECT_TRIES && mp.active; i++) {
    mpLobbyStatus(`Lost connection. Reconnecting (${i}/${RECONNECT_TRIES})…`, true);
    await new Promise(r => setTimeout(r, 1500));
    if (!mp.active) return;
    if (await mpJoin(mp.code, true)) { mpLobbyStatus('Reconnected.'); return; }
  }
  mpExit(`Failed to reconnect to the host after ${RECONNECT_TRIES} attempts.`, 'menu');
}
function mpClientMsg(d) {
  if (!mp.active || !d || typeof d !== 'object') return;
  mp.stats.in++; mp.lastMsgAt = mpNow();
  switch (d.t) {
    case 'welcome': mp.welcomed = true; mp.localPid = d.pid | 0;
      if (d.by) mp.colorNote = `Your color was already taken by ${cleanName(d.by)}, so you were given another one. Pick a new color below.`;
      break;
    case 'cosr': if (!d.ok) { mp.colorNote = `That color is unavailable: it's too close to ${cleanName(d.by)}'s. Pick a different one.`; mpLobbyStatus(mp.colorNote, true); } else { mp.colorNote = ''; mpLobbyStatus('Color changed. Waiting for the host to start the match…'); } mpRenderLobby(); break;
    case 'reject': mpExit(String(d.reason || 'The host turned down the connection.').slice(0, 200), 'join'); break;
    case 'lobby': mp.lobby = d; mp.bestOf = d.bo | 0 || 3; mp.mode = d.md === 'coop' ? 'coop' : 'lts'; if (d.phase === 'lobby' && mp.phase !== 'lobby') { const prev = mp.phase; mp.phase = 'lobby'; mpResetWorld(); grid = genArena((Math.random() * 1e9) | 0).grid; wallsDirty = true; mpPhaseChanged(prev, 'lobby'); } mpRenderLobby(); break;
    case 'rd': mpClientRound(d); break;
    case 's': mpClientSnap(d); break;
    case 'end': mp.finalScores = Array.isArray(d.sc) ? d.sc : []; mp.matchWinner = d.w | 0; if (d.coop) { mp.mission = d.mi | 0; mp.coopScore = d.cs | 0; mp.coopResult = d.won ? 'won' : 'over'; } break;
    case 'pong': if (Number.isFinite(d.ts)) mp.rtt = Math.round((mpNow() - d.ts) * 1000); break;
    case 'hping': mpSend(mp.conn, { t: 'hpong', ts: d.ts }); break;
    case 'bye': mpExit('The host left, so the game has ended.', 'menu'); break;
  }
}
function mpClientRound(d) {
  const g = decodeGrid(d.g); if (!g || !Array.isArray(d.sp)) return;
  mpResetWorld(); grid = g; wallsDirty = true; mp.lastGv = d.gv;
  mp.mode = d.md === 'coop' ? 'coop' : 'lts';
  mp.levelName = d.ln ? cleanLevelName(d.ln) : ''; applyLevelTweaks(d.tw || null);
  const withEnemies = Array.isArray(d.en) && d.en.length > 0;
  for (const [pid, slot, name, x, y, a] of d.sp) {
    const t = mpMakeTank(pid | 0, clamp(slot | 0, 0, 3), cleanName(name), +x, +y); t.body = t.turret = +a || 0;
    if (mp.mode === 'coop' || withEnemies) t.isPlayer = true;
    t.buf = [{ time: mpNow(), x: t.x, y: t.y, body: t.body, turret: t.turret, vx: 0, vy: 0, tp: 0, rec: 0 }];
    tanks.push(t); mp.tankById.set(t.pid, t);
  }
  for (const [id, type, x, y, a] of (Array.isArray(d.en) ? d.en : [])) {   // co-op enemy tanks
    if (!TYPES[type]) continue;
    const t = makeTank(+x, +y, TYPES[type], false);
    t.pid = id | 0; t.enemy = true; t.name = t.cfg.name; t.body = t.turret = +a || 0;
    t.buf = [{ time: mpNow(), x: t.x, y: t.y, body: t.body, turret: t.turret, vx: 0, vy: 0, tp: 0, rec: 0 }];
    tanks.push(t); mp.tankById.set(t.pid, t);
  }
  player = mp.tankById.get(mp.localPid) || null;
  if (mp.mode === 'coop') { mp.mission = d.mi | 0 || 1; mp.redos = d.rx | 0; }
  mp.round = d.rd | 0; mp.bestOf = d.bo | 0 || 3; mp.roundWinner = 0; mp.corr = null;
  mp.wins = new Map((d.wins || []).map(([p, w]) => [p, w]));
  const prev = mp.phase; mp.phase = 'countdown'; mp.phaseT = 3; mpPhaseChanged(prev, 'countdown');
}
function mpApplyGrid(gs, gv) {
  const g = decodeGrid(gs); if (!g) return;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c] === 2 && g[r][c] === 0) crateDebrisFx(c * CELL + 20, r * CELL + 20);
  grid = g; wallsDirty = true; mp.lastGv = gv;
}
function mpClientSnap(s) {
  const now = mpNow(); mp.lastSnapAt = now; mp.tick = s.k;
  mp.wins = new Map((s.w || []).map(([p, w]) => [p, w]));
  if (s.lb && typeof s.lb === 'object') mp.lb = s.lb;
  const pz = !!s.pz;
  if (pz !== mp.paused) { mp.paused = pz; if (pz) TankMusic.pause(); else TankMusic.resume(); }
  mp.phaseT = +s.pt || 0; mp.round = s.rd | 0; mp.roundWinner = s.rw | 0; mp.matchWinner = s.mw | 0; mp.bestOf = s.bo | 0 || mp.bestOf;
  if (s.md === 'coop') { mp.mode = 'coop'; mp.mission = s.mi | 0; mp.redos = s.rx | 0; mp.coopResult = String(s.cr || ''); mp.coopScore = s.cs | 0; }
  if (s.ph !== mp.phase && s.ph !== 'lobby') { const prev = mp.phase; mp.phase = s.ph; mpPhaseChanged(prev, s.ph); }
  // crates destroyed
  if (typeof s.g === 'string' && s.gv !== mp.lastGv) mpApplyGrid(s.g, s.gv);
  // tanks
  let deaths = false;
  for (const a of s.tk || []) {
    const t = mp.tankById.get(a[0]); if (!t) continue;
    const st = { time: now, x: a[1], y: a[2], body: a[3], turret: a[4], vx: a[5], vy: a[6], tp: a[8], rec: a[9] };
    t.fuse = a[10] === 1 ? 1 : 0;   // Kamikaze about to go off (flashing light)
    if (t.alive && !a[7]) { t.alive = false; t.x = st.x; t.y = st.y; tankDeathFx(t); if (a[10] === 2) mineBlastFx(st.x, st.y, t); deaths = true; }
    else if (!t.alive && a[7]) t.alive = true;
    (t.buf || (t.buf = [])).push(st); if (t.buf.length > 8) t.buf.shift();
    if (t !== player) t.recoil = Math.max(t.recoil, st.rec);
    if (t === player) mpReconcile(t, st);
  }
  if (deaths) mpMusic();
  // Taser beams and shock patches
  const zaps = new Map((s.zp || []).map(a => [a[0], a[1]]));
  for (const t of mp.tankById.values()) { const v = zaps.get(t.pid); t.zap = v ? mp.tankById.get(v) || null : null; }
  fields = (s.fd || []).map(a => ({ x: +a[0], y: +a[1], t: +a[2] }));
  { const was = missiles.length, now = (s.ms || []).map(a => ({ x: +a[0], y: +a[1], tx: +a[2], ty: +a[3], phase: ['rise', 'wait', 'fall'][a[4]] || 'wait', t: +a[5] }));
    for (const m of missiles) if (m.phase === 'fall' && !now.some(n => n.tx === m.tx && n.ty === m.ty)) { shake = Math.max(shake, 8); ring(m.tx, m.ty, BOSS.missileRadius + 6); puff(m.tx, m.ty, 20, '#ffe08a', 150, 0.45, 5, { z: 8, glow: true }); boom(0.35, 0.8); }   // landed
    missiles = now; }
  for (const [pid, h, inv, dy] of s.bp || []) { const t = mp.tankById.get(pid); if (t) { if (!t.phase2) trainWhistle(); t.phase2 = true; t.hatch = +h; t.invulnT = inv ? 1 : 0; t.dyingT = dy >= 0 ? +dy : undefined; } }
  if (typeof s.bf === 'number') bossFlashAt = s.bf >= 0 ? gameTime - s.bf : (bossFlashAt !== null && gameTime - bossFlashAt > 3 ? null : bossFlashAt);
  for (const [pid, hp] of s.bh || []) { const t = mp.tankById.get(pid); if (t) { if (t.hp !== undefined && hp < t.hp) t.hitAt = gameTime; t.hp = hp; } }   // boss health
  const heats = new Map((s.rh || []).map(a => [a[0], +a[1] || 0]));
  for (const t of mp.tankById.values()) t.heat = heats.get(t.pid) || 0;
  // railguns: aim lines and beams (a beam appearing gets its flash and sound)
  const rails = new Map((s.rg || []).map(a => [a[0], a]));
  for (const t of mp.tankById.values()) {
    const a = rails.get(t.pid); if (!a) { t.rail = null; continue; }
    const old = t.rail, was = old && old.phase; t.rail = { phase: a[1] === 2 ? 'beam' : 'aim', ang: +a[2] || 0, t: +a[3] || 0, beeps: old ? old.beeps || 0 : 0 };
    if (t.rail.phase === 'beam' && was !== 'beam') railFireFx(t);
  }
  // bullets (diff gives muzzle flashes, ricochet sparks, fizzles)
  const seenB = new Set();
  for (const a of s.bl || []) {
    seenB.add(a[0]);
    let b = mp.cBullets.get(a[0]);
    if (!b) {
      const owner = mp.tankById.get(a[6]) || null;
      b = { id: a[0], owner, rocket: !!a[7], cannon: !!a[8], dead: false, bounces: a[5] };
      mp.cBullets.set(a[0], b);
      puff(a[1], a[2], 4, '#fff0b0', 70, 0.15, 3, { z: 15, glow: true });
      if (owner && owner !== player) { owner.recoil = 1; beep(b.rocket ? 900 : 380, b.rocket ? 0.18 : 0.07, b.rocket ? 'sawtooth' : 'square', 0.03, b.rocket ? 200 : 180); }
    } else if (a[5] < b.bounces) { puff(a[1], a[2], 3, '#fff3c0', 50, 0.12, 2, { z: 10, glow: true }); beep(260, 0.04, 'triangle', 0.02); }
    Object.assign(b, { x: a[1], y: a[2], vx: a[3], vy: a[4], bounces: a[5], sx: a[1], sy: a[2], st: now });
  }
  for (const [id, b] of mp.cBullets) if (!seenB.has(id)) { puff(b.x, b.y, 5, '#efe7da', 40, 0.35, 3, { z: 10, grow: 6 }); mp.cBullets.delete(id); }
  bullets = [...mp.cBullets.values()];
  // mines (a mine vanishing = it went off)
  const seenM = new Set();
  for (const a of s.mn || []) {
    seenM.add(a[0]);
    let m = mp.cMines.get(a[0]);
    if (!m) { m = { id: a[0], owner: mp.tankById.get(a[3]) || null, dead: false }; mp.cMines.set(a[0], m); beep(260, 0.1, 'triangle', 0.04, 330); }
    Object.assign(m, { x: a[1], y: a[2], age: a[4], fuse: a[5] });
  }
  for (const [id, m] of mp.cMines) if (!seenM.has(id)) { mineBlastFx(m.x, m.y, m.owner); mp.cMines.delete(id); }
  mines = [...mp.cMines.values()];
  // kill feed
  for (const f of s.fe || []) if (f.id > mp.lastFeedSeen) { mp.lastFeedSeen = f.id; mpFeedShow(f); }
}
// own tank: keep the locally predicted position, nudged toward where the host says it is
function mpReconcile(t, st) {
  if (mp.phase !== 'fight' || !t.alive) return;
  const lead = (mp.rtt / 1000) / 2, hx = st.x + st.vx * lead, hy = st.y + st.vy * lead;
  const ex = hx - t.x, ey = hy - t.y, e = Math.hypot(ex, ey); mp.predErr = Math.round(e);
  if (e > 60) { t.x = hx; t.y = hy; mp.corr = null; } else mp.corr = { x: ex, y: ey };
}
function mpClientTick(dt, now) {
  if (mp.conn && mp.conn.poll) mp.conn.poll(now);    // Claude room: read the host's shared state
  if (!mp.active) return;
  // a paused host may be in a background tab where browsers slow its timers right down, so allow much longer
  if (now - mp.lastMsgAt > (mp.paused ? 120 : TIMEOUT_S)) { mpExit('Connection timed out. The host stopped responding.', 'menu'); return; }
  mp.pingAcc += dt; if (mp.pingAcc >= 1) { mp.pingAcc = 0; mpSend(mp.conn, { t: 'ping', ts: now }); }
  if (mp.phase === 'lobby' || !mp.conn) { wantFire = wantMine = false; return; }
  if (mp.paused) { wantFire = wantMine = false; mp.corr = null; return; }   // frozen by the host: don't move or shoot locally
  const rt = now - (mp.conn && mp.conn.kind === 'room' ? 0.15 : INTERP_DELAY);
  for (const t of tanks) {
    if (t === player && t.alive && mp.phase === 'fight') continue;      // predicted below
    const b = t.buf; if (!b || !b.length) continue;
    let s0 = b[b.length - 1], s1 = s0;
    for (let i = 0; i < b.length - 1; i++) if (b[i].time <= rt && b[i + 1].time >= rt) { s0 = b[i]; s1 = b[i + 1]; break; }
    const span = s1.time - s0.time, k = span > 0 ? clamp((rt - s0.time) / span, 0, 1) : 1;
    const ox = t.x, oy = t.y;
    t.x = s0.x + (s1.x - s0.x) * k; t.y = s0.y + (s1.y - s0.y) * k;
    t.body = s0.body + angDiff(s1.body, s0.body) * k; t.turret = s0.turret + angDiff(s1.turret, s0.turret) * k;
    t.trackPhase = s1.tp; t.vx = s1.vx; t.vy = s1.vy;
    if (t.alive) treadMarks(t, Math.hypot(t.x - ox, t.y - oy));
  }
  if (player) {
    if (mp.phase === 'fight' && player.alive) {
      const inp = localInput(player);
      if (inp.fire) { mp.fireCount++; if (bullets.filter(b => b.owner === player).length < PLAYER.maxBullets && player.fireCd <= 0) { player.recoil = 1; player.fireCd = 0.12; beep(520, 0.07, 'square', 0.035, 180); } }
      if (inp.mine) mp.mineCount++;
      player.fireCd -= dt;
      if (tanks.some(t => t.alive && t.zap === player) || fields.some(f => Math.hypot(player.x - f.x, player.y - f.y) < MINE_R)) player.slowT = 0.15;   // match the host's shock slow
      drive(player, inp.mx, inp.my, dt);
      player.turret = inp.aim;
      if (mp.corr) { const f = Math.min(1, dt * 6); player.x += mp.corr.x * f; player.y += mp.corr.y * f; mp.corr.x *= 1 - f; mp.corr.y *= 1 - f; collideGrid(player); }
    } else if (mp.phase === 'countdown' && player.alive) player.turret = localInput(player).aim;
    mp.inputAcc += dt;
    if (mp.inputAcc >= 1 / INPUT_HZ) {
      mp.inputAcc = 0;
      const live = mp.phase === 'fight' && player.alive, li = localInput(player);
      mpSend(mp.conn, { t: 'in', mx: live ? r2(li.mx) : 0, my: live ? r2(li.my) : 0, aim: r3(player.turret), f: mp.fireCount, m: mp.mineCount });
    }
  }
  wantFire = wantMine = false;
  for (const b of bullets) {
    const e = Math.min(0.12, now - b.st); b.x = b.sx + b.vx * e; b.y = b.sy + b.vy * e;
    trailFx(b);
  }
  for (const m of mines) m.age += dt;
}

// ---------------------------------------------------------------- shared tick / phases / music
function mpTick(dt) {
  const now = mpNow();
  if (now - mp.stats.at >= 1) { const s = mp.stats; s.inRate = s.in - s.lastIn; s.outRate = s.out - s.lastOut; s.lastIn = s.in; s.lastOut = s.out; s.at = now; }
  if (mp.role === 'host') mpHostTick(dt, now); else mpClientTick(dt, now);
  if (mp.phase === 'fight') mp.fightT += mp.role === 'host' ? 0 : dt;
  mpConfettiTick(dt);
  mpHudTick();
}
// ---- host pause: freezes the match for every player ----
const MP_PAUSABLE = new Set(['countdown', 'fight', 'roundEnd']);
function mpSetPaused(v) {
  if (!mp.active || mp.role !== 'host') return;
  v = !!v && MP_PAUSABLE.has(mp.phase);
  if (v === mp.paused) return;
  mp.paused = v;
  if (v) TankMusic.pause(); else TankMusic.resume();
  for (const k in keys) keys[k] = false;
  mpBroadcast(mpSnapshot()); roomHostFlush(mpNow() + 1);
  $('mpPauseBtn').textContent = v ? 'Resume' : 'Pause';
}
function mpPhaseChanged(prev, ph) {
  if (!MP_PAUSABLE.has(ph) && mp.paused) { mp.paused = false; TankMusic.resume(); $('mpPauseBtn').textContent = 'Pause'; }
  if (mp.role === 'client' && MP_SHOTS_OVER.has(ph)) mpClearShots();   // clients learn the phase from the host's snapshot
  const lobbyShown = ph === 'lobby';
  $('mpLobby').classList.toggle('hidden', !lobbyShown);
  $('mpHud').classList.toggle('hidden', lobbyShown);
  $('mpRoundBoard').classList.toggle('hidden', ph !== 'roundEnd');
  $('mpEnd').classList.toggle('hidden', ph !== 'matchEnd');
  if (ph !== 'matchEnd') { mp.confetti = []; mp.endShown = false; }
  if (ph === 'countdown') { beep(440, 0.1, 'triangle', 0.04); mpMusic(); }
  if (ph === 'fight') { mp.fightT = 0; beep(660, 0.12, 'square', 0.04); beep(990, 0.18, 'square', 0.03); mpMusic(); }
  if (ph === 'roundEnd' && mp.mode === 'coop' && !mp.levelName && mp.coopResult && mp.coopResult !== 'redo') cosMissionCleared(mp.round);
  if (ph === 'roundEnd') { TankMusic.stop(1); mpRenderRoundBoard(); beep(523, 0.15, 'square', 0.04); setTimeout(() => beep(784, 0.25, 'square', 0.04), 160); }
  if (ph === 'matchEnd' && !mp.endShown) {
    mp.endShown = true; TankMusic.stop(0.6); mpRenderEnd();
    if (mp.mode === 'coop') { beep(523, 0.2, 'triangle', 0.05, 392); setTimeout(() => beep(392, 0.45, 'triangle', 0.05, 262), 220); }   // campaign over
    else { mpStartConfetti(); mpFanfare(); }
  }
  if (ph === 'lobby') { TankMusic.stop(0.6); $('mpFeed').innerHTML = ''; mpRenderLobby(); }
}
function mpMusic() {
  if (!(mp.phase === 'fight' || mp.phase === 'countdown')) return;
  let roles;
  if (mp.mode === 'coop') roles = tanks.filter(t => t.alive && t.enemy).map(t => t.cfg.music);   // same soundtrack as single-player: the enemies play it
  else {
    const alive = tanks.filter(t => t.alive && t.human); roles = alive.map(t => MP_MUSIC_SLOTS[t.slot]);
    if (alive.length <= 2 && tanks.length > 2) roles.push('black');   // final duel: cymbals
  }
  TankMusic.setEnemies(roles);
  if (mp.phase === 'fight') TankMusic.start();
}
const mpPlayers = () => mp.role === 'host'
  ? [...mp.players.values()].sort((a, b) => a.slot - b.slot).map(p => ({ pid: p.pid, name: p.name, slot: p.slot, host: !!p.local, bot: p.bot, ping: p.ping, wins: p.wins }))
  : ((mp.lobby && mp.lobby.players) || []).map(p => ({ ...p, name: cleanName(p.name), slot: clamp(p.slot | 0, 0, 3), wins: mp.wins && mp.wins.has(p.pid) ? mp.wins.get(p.pid) : (p.wins | 0) }));
