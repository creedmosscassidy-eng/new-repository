'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------------------------------------------------------------- UI: menus, lobby, HUD, feed, boards
function mpDot(slot) { const d = document.createElement('span'); d.className = 'dot'; d.style.background = mpColor(slot); return d; }
function mpEl(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function mpShowLobby() { $('mpLobby').classList.remove('hidden'); $('lbName').value = cleanName(store.get('rb_name') || $('mpName').value); mpRenderLobby(); }
function mpLobbyStatus(msg, err) { const e = $('lbStatus'); e.textContent = msg || ''; e.classList.toggle('err', !!err); }
function mpRenderLobby() {
  if (!mp.active) return;
  const host = mp.role === 'host', list = mpPlayers();
  $('lbCode').textContent = mp.code || '----';
  $('lbTransport').textContent = `${host ? 'You are hosting' : 'Connected'} · ${host ? mp.transport : (mp.lobby && mp.lobby.transport ? 'Host: ' + mp.lobby.transport : mp.transport)}`;
  $('lbCount').textContent = `${list.length}/${MP_MAX} Players`;
  if (document.activeElement !== $('lbColor')) $('lbColor').value = mpColor((list.find(p => p.pid === mp.localPid) || { slot: 0 }).slot);
  const ul = $('lbPlayers'); ul.innerHTML = '';
  for (const p of list) {
    const look = mpCosFor(p.pid), pat = look && cosItem('pattern', look.pattern);
    const li = mpEl('li'); li.append(mpDot(p.slot), mpEl('span', 'nm', p.name), mpEl('span', 'muted', `${pat ? pat.name : 'Plain'} pattern`));
    if (p.host) li.append(mpEl('span', 'tag', '★ Host'));
    if (p.bot) li.append(mpEl('span', 'tag', 'Bot'));
    if (p.pid === mp.localPid) li.append(mpEl('span', 'tag you', 'You'));
    if (!p.host && !p.bot && p.ping) li.append(mpEl('span', 'muted', p.ping + ' ms'));
    if (host && p.bot) { const b = mpEl('button', 'ghostBtn', 'Remove'); b.onclick = () => mpDropPlayer(p.pid, 'removed'); li.append(b); }
    ul.append(li);
  }
  for (let i = list.length; i < MP_MAX; i++) ul.append(mpEl('li', 'open', 'Open slot'));
  $('lbHostCtl').classList.toggle('hidden', !host);
  $('lbMode').value = mp.mode;
  $('lbBestOfWrap').classList.toggle('hidden', mp.mode === 'coop');
  $('lbBestOf').value = String(mp.bestOf);
  mpRenderLevelPick();
  const lvName = host ? (mp.customLevel ? mp.customLevel.name : '') : (mp.lobby && mp.lobby.lv ? cleanLevelName(mp.lobby.lv) : '');
  if (lvName) $('lbModeInfo').textContent = mp.mode === 'coop'
    ? `Co-op on "${lvName}": clear every enemy tank together. ${COOP_START_REDOS} redos if the whole team is knocked out.`
    : `Battle on "${lvName}": last tank standing, best of ${mp.bestOf}. The level's enemy tanks attack everyone.`;
  else $('lbModeInfo').textContent = mp.mode === 'coop'
    ? `Co-op campaign: clear the missions together. ${COOP_START_REDOS} redos (max ${COOP_MAX_REDOS}); a mission with nobody knocked out earns +1.`
    : `Battle: last tank standing, best of ${mp.bestOf}. Every shot hits everyone.`;
  $('lbStart').classList.toggle('hidden', !host);
  $('lbStart').disabled = list.length < mpMinPlayers();
  $('lbStart').title = list.length < mpMinPlayers() ? 'Needs at least 2 players' : '';
  if (!host && $('lbStatus').textContent.startsWith('Connected')) mpLobbyStatus('Waiting for the host to start the match…');
  if (mp.colorNote) mpLobbyStatus(mp.colorNote, true);   // a colour clash stays explained until it's fixed
}
function mpHudTick() {
  if (!mp.active || mp.phase === 'lobby') return;
  $('mpPauseBtn').classList.toggle('hidden', mp.role !== 'host');
  const list = mpPlayers(), need = Math.ceil(mp.bestOf / 2);
  const aliveCount = tanks.filter(t => t.alive && t.human).length, enemiesLeft = tanks.filter(t => t.alive && t.enemy).length, coop = mp.mode === 'coop';
  const key = list.map(p => `${p.pid}:${p.name}:${p.wins}:${mp.tankById.get(p.pid) ? mp.tankById.get(p.pid).alive : 1}`).join('|') + `|${mp.round}|${aliveCount}|${mp.phase}|${enemiesLeft}|${mp.redos}|${mp.coopScore}`;
  if (key !== mp.hudKey) {
    mp.hudKey = key;
    const chips = $('mpChips'); chips.innerHTML = '';
    for (const p of list) {
      const t = mp.tankById.get(p.pid), out = t && !t.alive;
      const c = mpEl('div', 'pchip' + (out ? ' out' : '') + (p.pid === mp.localPid ? ' me' : ''));
      c.append(mpDot(p.slot), mpEl('span', 'nm', p.name + (p.pid === mp.localPid ? ' (You)' : '')));
      if (!coop) c.append(mpEl('span', 'pips', '●'.repeat(Math.min(p.wins, need)) + '○'.repeat(Math.max(0, need - p.wins))));
      chips.append(c);
    }
    $('mpRoundInfo').textContent = coop
      ? `${mp.levelName || `Mission ${mp.round}`} · Redos ${mp.redos}/${COOP_MAX_REDOS} · ${enemiesLeft} enem${enemiesLeft === 1 ? 'y' : 'ies'} left · Score ${mp.coopScore}`
      : `Round ${mp.round} · Best of ${mp.bestOf} · ${aliveCount} left`;
  }
  const spectating = player && !player.alive && (mp.phase === 'fight' || mp.phase === 'roundEnd');
  $('mpSpec').classList.toggle('hidden', !spectating);
  $('mpSpec').textContent = coop ? "Knocked out: spectating. You're back next mission." : "Eliminated: spectating. You're back in next round.";
  if (mp.phase === 'roundEnd') {
    const ft = $('mpBoardFoot'), s = Math.max(1, Math.ceil(mp.phaseT));
    if (ft) ft.textContent = coop ? (mp.coopResult === 'redo' ? `Retrying in ${s}…` : `Next mission in ${s}…`) : `Next round in ${s}… · First to ${need} wins`;
  }
}
function mpFeedShow(f) {
  const row = mpEl('div');
  // players are coloured by slot; enemy tanks (co-op) by their own colour
  const nm = (n, s, c) => { const b = mpEl('b', '', n); b.style.color = shade(/^#[0-9a-f]{6}$/i.test(c || '') ? c : mpColor(s), -0.3); return b; };
  if (f.dc) row.append(nm(f.vn, f.vs), document.createTextNode(` ${f.why === 'timed out' ? 'timed out' : 'disconnected'}`));
  else if (f.self) row.append(nm(f.vn, f.vs, f.vc), document.createTextNode(' destroyed themselves'));
  else if (f.k) row.append(nm(f.kn, f.ks, f.kc), document.createTextNode(' ✕ '), nm(f.vn, f.vs, f.vc));
  else row.append(nm(f.vn, f.vs, f.vc), document.createTextNode(' was destroyed'));
  $('mpFeed').append(row);
  setTimeout(() => { row.style.opacity = '0'; setTimeout(() => row.remove(), 700); }, 4500);
  while ($('mpFeed').children.length > 5) $('mpFeed').firstChild.remove();
}
function mpRenderRoundBoard() {
  if (mp.mode === 'coop') {   // co-op: mission result + redo change
    const box = $('mpBoardInner'); box.innerHTML = '';
    const r = mp.coopResult, ok = r !== 'redo';
    const what = mp.levelName || `Mission ${mp.round}`, h = mpEl('h2', '', ok ? `${what} clear!` : `${what} failed`);
    box.append(h);
    const line = {
      flawless: `Flawless! +1 redo (${mp.redos}/${COOP_MAX_REDOS})`,
      'flawless-max': `Flawless! Redos already full (${mp.redos}/${COOP_MAX_REDOS})`,
      pass: `Passed, but someone was knocked out: no extra redo (${mp.redos}/${COOP_MAX_REDOS})`,
      redo: `Everyone was knocked out. Using a redo: ${mp.redos} left. Destroyed tanks stay destroyed.`,
    }[r] || '';
    box.append(mpEl('div', 'row', line), mpEl('div', 'row', `Team score: ${mp.coopScore}`));
    const ft = mpEl('div', 'foot'); ft.id = 'mpBoardFoot'; box.append(ft);
    return;
  }
  const list = mpPlayers().sort((a, b) => b.wins - a.wins), need = Math.ceil(mp.bestOf / 2);
  const w = list.find(p => p.pid === mp.roundWinner), box = $('mpBoardInner'); box.innerHTML = '';
  const h = mpEl('h2', '', w ? `${w.name} wins round ${mp.round}!` : `Round ${mp.round}: draw!`); if (w) h.style.color = shade(mpColor(w.slot), -0.25);
  box.append(h);
  const top = list.length ? list[0].wins : 0;
  for (const p of list) {
    const row = mpEl('div', 'row'); row.append(mpDot(p.slot), mpEl('span', 'nm', p.name), mpEl('span', 'pips', '●'.repeat(Math.min(p.wins, need)) + '○'.repeat(Math.max(0, need - p.wins))));
    if (p.wins === top && top > 0) row.append(mpEl('span', 'tag', 'Leader'));
    box.append(row);
  }
  const ft = mpEl('div', 'foot'); ft.id = 'mpBoardFoot'; box.append(ft);
}
function mpRenderEnd() {
  const sc = mp.role === 'host' ? mpPlayers().map(p => [p.pid, p.name, p.slot, p.wins]) : (mp.finalScores && mp.finalScores.length ? mp.finalScores : mpPlayers().map(p => [p.pid, p.name, p.slot, p.wins]));
  const box = $('mpEndScores'); box.innerHTML = '';
  if (mp.mode === 'coop') box.append(mpEl('span', '', mp.coopResult === 'won' ? (mp.levelName ? `Level cleared: ${mp.levelName} · Team score ${mp.coopScore}` : `Campaign complete! All ${CAMPAIGN_LENGTH} missions · Team score ${mp.coopScore}`)
    : mp.levelName ? `Out of redos on ${mp.levelName} · Team score ${mp.coopScore}` : `Your team reached mission ${mp.mission} · Team score ${mp.coopScore}`));
  else for (const [pid, name, slot, wins] of [...sc].sort((a, b) => b[3] - a[3])) { const s = mpEl('span'); s.append(mpDot(slot), document.createTextNode(` ${cleanName(name)}: ${wins | 0} round${wins === 1 ? '' : 's'}`)); box.append(s); }
  const btns = $('mpEndBtns'); btns.innerHTML = '';
  if (mp.role === 'host') {
    const re = mpEl('button', '', mp.mode === 'coop' ? 'Play again' : 'Rematch'); re.onclick = () => { if (mp.players.size >= mpMinPlayers()) mpStartMatch(); };
    const lb = mpEl('button', 'ghostBtn', 'Back to lobby'); lb.onclick = mpBackToLobby;
    btns.append(re, lb);
  } else btns.append(mpEl('span', 'muted', 'Waiting for the host to pick a rematch or return to the lobby…'));
  const lv = mpEl('button', 'ghostBtn', 'Leave'); lv.onclick = () => mpExit('', 'title'); btns.append(lv);
}

// ---------------------------------------------------------------- canvas overlays: name tags, countdown, podium
function mpDrawOverlay() {
  ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.translate(OX, OY);
  if (mp.phase === 'countdown' || mp.phase === 'fight') {
    ctx.font = `600 11px ${FONT}`; ctx.textAlign = 'center';
    for (const t of tanks) {
      if (!t.alive || !t.human) continue;
      if (mp.phase === 'countdown') {   // spawn marker
        const pulse = 26 + Math.sin(gameTime * 6) * 3;
        ctx.strokeStyle = mpColor(t.slot); ctx.lineWidth = 3; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.ellipse(t.x, t.y, pulse, pulse * 0.9, 0, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
      }
      const label = t.isLocal ? 'You' : t.name, w = ctx.measureText(label).width + 12, y = t.y - 40;
      ctx.fillStyle = mpColor(t.slot); rr(ctx, t.x - w / 2, y - 10, w, 15, 7); ctx.fill();
      ctx.fillStyle = lum(mpColor(t.slot)) > 0.62 ? '#3a2a1e' : '#fff'; ctx.fillText(label, t.x, y + 1);
    }
  }
  ctx.restore();
  if (mp.phase === 'countdown' && mp.mode === 'coop') {
    const n = tanks.filter(t => t.alive && t.enemy).length;
    banner(mp.levelName || `Mission ${mp.round}`, `${Math.max(1, Math.ceil(mp.phaseT))}…  ·  ${n} enemy tank${n === 1 ? '' : 's'}  ·  ${mp.redos} redo${mp.redos === 1 ? '' : 's'} left`);
  } else if (mp.phase === 'countdown') banner(mp.levelName ? `${mp.levelName}: round ${mp.round}` : `Round ${mp.round}`, `${Math.max(1, Math.ceil(mp.phaseT))}…  ·  first to ${Math.ceil(mp.bestOf / 2)} round wins takes the match`);
  if (mp.phase === 'fight' && mp.fightT < 0.7 && !mp.paused) banner('GO!', 'Every shot and mine can hit anyone, including you');
  if (mp.paused) banner(mp.role === 'host' ? 'Paused' : 'Paused by the host',
    mp.role === 'host' ? 'Paused for everyone · press P, click, or tap Resume to continue' : 'The game will continue when the host resumes');
  if (mp.phase === 'matchEnd') mpDrawPodium();
}
function mpDrawTrophy(x, y, s, name, color) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const gold = ctx.createLinearGradient(-50, -60, 50, 60); gold.addColorStop(0, '#fff1a8'); gold.addColorStop(0.4, '#f2c230'); gold.addColorStop(1, '#a9761a');
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(6, 112, 70, 12, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#6b4a2e'; rr(ctx, -62, 78, 124, 34, 8); ctx.fill();                       // wooden plinth
  ctx.fillStyle = '#8a6038'; rr(ctx, -62, 78, 124, 8, 4); ctx.fill();
  ctx.fillStyle = gold; rr(ctx, -54, 88, 108, 20, 5); ctx.fill();                            // name plate
  ctx.fillStyle = '#4a300c'; ctx.textAlign = 'center'; let fs = 15; ctx.font = `700 ${fs}px ${FONT}`;
  while (ctx.measureText(name).width > 100 && fs > 8) { fs--; ctx.font = `700 ${fs}px ${FONT}`; }
  ctx.fillText(name, 0, 103);
  ctx.fillStyle = gold; rr(ctx, -30, 62, 60, 16, 6); ctx.fill();                              // foot
  ctx.fillRect(-7, 26, 14, 38);                                                              // stem
  ctx.strokeStyle = gold; ctx.lineWidth = 8; ctx.lineCap = 'round';                          // handles
  ctx.beginPath(); ctx.arc(-46, -18, 20, Math.PI * 0.45, Math.PI * 1.5); ctx.stroke();
  ctx.beginPath(); ctx.arc(46, -18, 20, -Math.PI * 0.5, Math.PI * 0.55); ctx.stroke();
  ctx.fillStyle = gold; ctx.beginPath(); ctx.moveTo(-46, -44); ctx.lineTo(46, -44); ctx.quadraticCurveTo(46, 24, 0, 30); ctx.quadraticCurveTo(-46, 24, -46, -44); ctx.fill();   // cup
  ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.ellipse(0, -44, 46, 9, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#c99a2a'; ctx.beginPath(); ctx.ellipse(0, -43, 38, 6, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath();                                                    // star in the winner's colour
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? 7 : 16; ctx.lineTo(Math.cos(a) * rad, -8 + Math.sin(a) * rad); }
  ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-26, -14, 6, 20, 0.2, 0, 6.283); ctx.fill();
  ctx.restore();
}
function mpDrawPodium() {
  if (mp.mode === 'coop') {   // campaign over: no single winner, show how far the team got
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = 'rgba(30,18,8,.55)'; ctx.fillRect(0, 0, CW, CH);
    ctx.restore();
    if (mp.coopResult === 'won') banner(mp.levelName ? 'Level cleared!' : 'Campaign complete!', `${mp.levelName || 'All ' + CAMPAIGN_LENGTH + ' missions'}  ·  team score ${mp.coopScore}`);
    else if (mp.levelName) banner('Out of redos', `${mp.levelName}  ·  team score ${mp.coopScore}`);
    else banner('Campaign over', `Your team reached mission ${mp.mission}  ·  team score ${mp.coopScore}`);
    return;
  }
  const list = mpPlayers(), w = list.find(p => p.pid === mp.matchWinner) || (mp.finalScores || []).map(([pid, name, slot, wins]) => ({ pid, name, slot, wins })).find(p => p.pid === mp.matchWinner);
  if (!w) return;
  ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = 'rgba(30,18,8,.6)'; ctx.fillRect(0, 0, CW, CH);
  const sp = ctx.createRadialGradient(CW / 2, CH * 0.42, 20, CW / 2, CH * 0.42, CW * 0.45); sp.addColorStop(0, 'rgba(255,240,200,.35)'); sp.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = sp; ctx.fillRect(0, 0, CW, CH);
  ctx.textAlign = 'center'; ctx.font = `700 46px ${FONT}`; ctx.fillStyle = '#2a1a0e'; ctx.fillText(`${w.name} wins the match!`, CW / 2, 84);
  ctx.fillStyle = mpColor(w.slot); ctx.fillText(`${w.name} wins the match!`, CW / 2, 80);
  // winner's tank, big, slowly turning
  ctx.save(); ctx.translate(CW * 0.33, CH * 0.48); ctx.scale(3, 3);
  drawTank({ cfg: mpCfg(w.slot), cos: mpCosFor(w.pid), x: 0, y: 0, body: gameTime * 0.5, turret: gameTime * 0.5 + Math.sin(gameTime * 1.3) * 0.6, trackPhase: gameTime * 20, recoil: 0, alive: true, isLocal: w.pid === mp.localPid, r: 15 });
  ctx.restore();
  mpDrawTrophy(CW * 0.66, CH * 0.36, 1.35, w.name, mpColor(w.slot));
  for (const c of mp.confetti) { ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.scale(1, Math.cos(c.flip)); ctx.fillStyle = c.color; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore(); }
  ctx.restore();
}
function mpStartConfetti() {
  mp.confetti = []; mp.confettiT = 5;
  for (let i = 0; i < 160; i++) mpConfettiPiece(rand() * CH * -1);
}
function mpConfettiPiece(y) {
  const cols = [...MP_COLORS, '#ffffff', '#f2c230', '#e86fb3'];
  mp.confetti.push({ x: rand() * CW, y, vx: (rand() - 0.5) * 60, vy: 60 + rand() * 90, rot: rand() * 6, vr: (rand() - 0.5) * 8, flip: rand() * 6, w: 6 + rand() * 6, h: 4 + rand() * 4, color: cols[Math.floor(rand() * cols.length)] });
}
function mpConfettiTick(dt) {
  if (!mp.confetti.length) return;
  if ((mp.confettiT -= dt) > 0) for (let i = 0; i < 3; i++) mpConfettiPiece(-10);
  for (const c of mp.confetti) { c.x += (c.vx + Math.sin(gameTime * 2 + c.rot) * 25) * dt; c.y += c.vy * dt; c.rot += c.vr * dt; c.flip += dt * 6; }
  mp.confetti = mp.confetti.filter(c => c.y < CH + 20);
}
// short original fanfare for the match winner
function mpFanfare() {
  const a = audio(); if (!a || muted) return;
  const t0 = a.currentTime + 0.05;
  const note = (f, at, d, type, v) => { const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(v, t0 + at + 0.02); g.gain.setValueAtTime(v, t0 + at + d * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + d); o.connect(g).connect(sfxOut(a)); o.start(t0 + at); o.stop(t0 + at + d + 0.05); };
  [[523, 0, 0.14], [659, 0.14, 0.14], [784, 0.28, 0.14], [1047, 0.42, 0.34], [880, 0.8, 0.14], [988, 0.94, 0.14], [1047, 1.08, 0.7]].forEach(([f, at, d]) => { note(f, at, d, 'square', 0.05); note(f * 2, at, d, 'triangle', 0.02); });
  [[131, 0, 0.42], [175, 0.42, 0.38], [196, 0.8, 0.28], [131, 1.08, 0.7]].forEach(([f, at, d]) => note(f, at, d, 'triangle', 0.09));
  [1.08, 1.2, 1.32].forEach(at => note(2093, at, 0.25, 'sine', 0.03));
}

// ---------------------------------------------------------------- net debug panel
function mpShowNetDebug(force) { const el = $('ndbg'), show = force === undefined ? el.classList.contains('hidden') : force; el.classList.toggle('hidden', !show); mpRenderNetDebug(); }
function mpRenderNetDebug() {
  if ($('ndbg').classList.contains('hidden')) return;
  const kv = $('nKv'); kv.innerHTML = '';
  const add = (k, v) => kv.append(mpEl('span', '', k), mpEl('span', '', v));
  if (!mp.active) { add('Status', 'Not in a multiplayer game'); $('nPlayers').textContent = '—'; return; }
  const now = mpNow();
  add('Role', mp.role === 'host' ? 'Host (authoritative)' : 'Client');
  add('Room code', mp.code || '—');
  add('Transport', mp.transport);
  if (mp.role === 'client' && mp.conn && (mp.conn.kind === 'online' || mp.conn.kind === 'relay')) add('Route', mp.conn.route || 'checking…');
  add('Relay server', RELAY_URL ? (mp.role === 'host' ? (mp.relay ? 'connected' : 'not connected') : RELAY_URL.replace(/^wss?:\/\//, '')) : 'not configured');
  add('Relay', mpRelay() ? 'your relay + shared' : 'shared only');
  add('Phase', `${mp.phase}${mp.round ? ' · round ' + mp.round : ''}`);
  add('Ping', mp.role === 'host' ? 'see players' : `${mp.rtt} ms`);
  add('Packets in/out', `${mp.stats.inRate}/s · ${mp.stats.outRate}/s`);
  add('Snapshot rate', `${SNAP_HZ}/s (inputs ${INPUT_HZ}/s)`);
  if (mp.role === 'client') {
    const age = mp.lastSnapAt ? Math.round((now - mp.lastSnapAt) * 1000) : 0;
    add('Sync', mp.phase === 'lobby' ? 'in lobby' : age < 250 ? `in sync (last update ${age} ms ago)` : `delayed (${age} ms)`);
    add('Tick / prediction', `${mp.tick} · ${mp.predErr || 0} px off`);
    add('Interpolation', `${Math.round(INTERP_DELAY * 1000)} ms buffer`);
  } else add('Tick', String(mp.tick));
  const pl = mpPlayers(); $('nPlayers').innerHTML = '';
  for (const p of pl) {
    const rec = mp.role === 'host' ? mp.players.get(p.pid) : null, route = rec && rec.conn && (rec.conn.kind === 'online' || rec.conn.kind === 'relay') ? ` · ${rec.conn.route || 'checking…'}` : rec && rec.conn && rec.conn.kind === 'room' ? ' · Claude room' : rec && rec.conn ? ' · same browser' : '';
    const d = mpEl('div'); d.append(mpDot(p.slot), document.createTextNode(` ${p.name}${p.host ? ' (host)' : ''}${p.bot ? ' (simulated)' : ''}${!p.host && !p.bot && p.ping ? ' · ' + p.ping + ' ms' : ''}${route}`)); $('nPlayers').append(d);
  }
  $('nBot').disabled = !(mp.role === 'host' && mp.phase === 'lobby' && mp.players.size < MP_MAX);
}
setInterval(mpRenderNetDebug, 300);

// ---------------------------------------------------------------- wiring
$('mpName').value = cleanName(store.get('rb_name') || 'Player');
$('mpBtn').onclick = () => { audio(); mpShowScreen('mpMenu', '', false); };
$('mpBackBtn').onclick = () => { ['mpMenu', 'mpJoin'].forEach(id => $(id).classList.add('hidden')); $('title').classList.remove('hidden'); };
$('mpName').onchange = () => store.set('rb_name', cleanName($('mpName').value));
$('mpHostBtn').onclick = () => { audio(); mpHost(); };
$('mpJoinBtn').onclick = () => { store.set('rb_name', cleanName($('mpName').value)); mpShowScreen('mpJoin', '', false); $('mpCode').value = ''; setTimeout(() => $('mpCode').focus(), 50); };
$('mpJoinBack').onclick = () => mpShowScreen('mpMenu', '', false);

// ---- connection settings + test ----
function mpFillRelayForm() {
  const r = mpRelay();
  $('mpTurnUrls').value = r ? r.urls.join(', ') : ''; $('mpTurnUser').value = r ? r.username || '' : ''; $('mpTurnPass').value = r ? r.credential || '' : '';
  $('mpTurnMsg').textContent = r ? 'Relay saved on this laptop.' : 'No relay set (using the free shared one).';
}
$('mpConnBtn').onclick = () => { $('mpConn').classList.toggle('hidden'); mpFillRelayForm(); };
$('mpTurnSave').onclick = () => {
  const urls = $('mpTurnUrls').value.split(',').map(s => s.trim()).filter(Boolean);
  if (!urls.length || !urls.every(u => /^(turns?|stun):[^\s]+$/i.test(u))) { $('mpTurnMsg').textContent = 'Each URL should start with turn: or turns:'; return; }
  store.set('rb_turn', JSON.stringify({ urls, username: $('mpTurnUser').value.trim(), credential: $('mpTurnPass').value }));
  mpFillRelayForm(); $('mpTurnMsg').textContent = 'Relay saved. Run the test to check it works.';
};
$('mpTurnClear').onclick = () => { store.set('rb_turn', ''); mpFillRelayForm(); };
async function mpConnTest() {
  const out = $('mpTestOut'); out.style.display = 'block'; out.innerHTML = '';
  const line = (ok, text) => { const d = mpEl('div', '', `${ok === null ? '…' : ok ? '✅' : '❌'} ${text}`); out.append(d); return d; };
  $('mpTestBtn').disabled = true;
  try {
    // 1. online library
    const lib = await loadPeerJS();
    line(lib, lib ? 'Online play library loaded' : "Couldn't download the online play library (no internet, or it's blocked)");
    // 2. matchmaking server
    let signal = false, sigErr = '';
    if (lib) {
      const l = line(null, 'Contacting the matchmaking server…');
      signal = await new Promise(res => {
        let p; try { p = new window.Peer(peerOptions()); } catch (e) { sigErr = 'error'; res(false); return; }
        const done = v => { try { p.destroy(); } catch (e) {} res(v); };
        p.on('open', () => done(true)); p.on('error', e => { sigErr = e.type || 'error'; done(false); }); setTimeout(() => { sigErr = sigErr || 'timeout'; done(false); }, 9000);
      });
      l.textContent = `${signal ? '✅' : '❌'} ${signal ? 'Matchmaking server reachable' : `Matchmaking server blocked or down (${sigErr})`}`;
    }
    // 3. what kinds of connection routes this network allows
    const l2 = line(null, 'Checking which connection routes your network allows (about 8 s)…');
    const types = new Set(); let relayErr = false;
    await new Promise(async res => {
      let pc; try { pc = new RTCPeerConnection({ iceServers: mpIceServers() }); } catch (e) { res(); return; }
      pc.createDataChannel('test');
      pc.onicecandidate = e => { if (e.candidate) { const m = / typ (\w+)/.exec(e.candidate.candidate); if (m) types.add(m[1]); } else { pc.close(); res(); } };
      pc.onicecandidateerror = e => { if (/^turns?:/.test(e.url || '')) relayErr = true; };
      try { await pc.setLocalDescription(await pc.createOffer()); } catch (e) { res(); }
      setTimeout(() => { try { pc.close(); } catch (e) {} res(); }, 8000);
    });
    const direct = types.has('srflx'), relay = types.has('relay');
    l2.textContent = `${direct ? '✅' : '❌'} ${direct ? 'Your public address was found (direct connections are possible)' : "Your network hides your public address (UDP may be blocked)"}`;
    line(relay, relay ? `Relay works${mpRelay() ? ' (your relay)' : ' (shared relay)'}: online play should connect even through strict firewalls`
      : mpRelay() ? 'Your relay did not respond. Double-check the URL, username and password.' : 'No working relay. The free shared one is busy or blocked; add your own below if joining fails.');
    // verdict
    const v = mpEl('div', '', ''); v.style.marginTop = '6px'; v.style.fontWeight = '700';
    v.textContent = !signal ? 'Verdict: this network blocks online play. Try another network (home Wi-Fi), or turn off any VPN.'
      : relay ? 'Verdict: this laptop is ready. If joining still fails, run the test on the other laptop too.'
      : direct ? 'Verdict: direct connections may work. If joining fails with "blocked", both laptops need the same relay set up.'
      : 'Verdict: direct connections will likely fail here. Set up a relay on both laptops.';
    out.append(v);
  } finally { $('mpTestBtn').disabled = false; }
}
$('mpTestBtn').onclick = mpConnTest;
$('mpCode').oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); };
$('mpCode').onkeydown = e => { if (e.key === 'Enter') $('mpJoinGo').click(); };
$('mpJoinGo').onclick = () => { audio(); mpJoin($('mpCode').value); };
$('lbCopy').onclick = () => {
  const done = t => { $('lbCopy').textContent = t; setTimeout(() => $('lbCopy').textContent = 'Copy', 1400); };
  try { navigator.clipboard.writeText(mp.code).then(() => done('Copied!'), () => done('Copy it: ' + mp.code)); } catch (e) { done('Copy it: ' + mp.code); }
};
$('lbName').onchange = () => {
  const n = cleanName($('lbName').value); $('lbName').value = n; store.set('rb_name', n); $('mpName').value = n;
  if (mp.role === 'host') { const p = mp.players.get(mp.localPid); if (p) p.name = n; mpBroadcastLobby(); mpRenderLobby(); }
  else mpSend(mp.conn, { t: 'name', name: n });
};
$('lbBestOf').onchange = () => { if (mp.role !== 'host') return; mp.bestOf = +$('lbBestOf').value || 3; mpBroadcastLobby(); mpRenderLobby(); };
$('lbMode').onchange = () => { if (mp.role !== 'host') return; mp.mode = $('lbMode').value === 'coop' ? 'coop' : 'lts'; mpBroadcastLobby(); mpRenderLobby(); };
$('lbBot').onclick = mpAddBot; $('nBot').onclick = mpAddBot;
$('lbStart').onclick = () => { audio(); mpStartMatch(); };
$('lbLeave').onclick = () => mpExit('', 'menu');
// two-step leave (pop-up dialogs don't work inside a published Artifact)
let leaveArmed = 0;
$('mpLeaveBtn').onclick = () => {
  if (Date.now() - leaveArmed < 3000) { leaveArmed = 0; mpExit('', 'menu'); return; }
  leaveArmed = Date.now();
  $('mpLeaveBtn').textContent = mp.role === 'host' ? 'Click again: ends match for all' : 'Click again to leave';
  setTimeout(() => { if (Date.now() - leaveArmed >= 2900) $('mpLeaveBtn').textContent = 'Leave'; }, 3000);
};
$('mpNetBtn').onclick = () => mpShowNetDebug();
$('mpPauseBtn').onclick = () => mpSetPaused(!mp.paused);

// Keep-alive while this tab is hidden: browsers stop the game loop in background tabs, so without this
// a host who tabs out (game paused) or a player in another tab would look disconnected after a few seconds.
setInterval(() => {
  if (!document.hidden || !mp.active || mp.exiting) return;
  const now = mpNow();
  if (mp.role === 'host') {
    roomHostPoll(now);
    for (const p of mp.players.values()) if (p.conn) p.lastMsgAt = Math.max(p.lastMsgAt, now - 1);   // don't time anyone out while we can't run
    if (mp.phase === 'lobby') mpBroadcastLobby(); else mpBroadcast(mpSnapshot());
    roomHostFlush(now + 1);
  } else if (mp.conn) {
    if (mp.conn.poll) mp.conn.poll(now);
    mpSend(mp.conn, { t: 'ping', ts: now });
  }
}, 1000);
$('nClose').onclick = () => mpShowNetDebug(false);

loadMission(1, true); state = 'title';
