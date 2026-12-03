'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Customization screen ----------
function hsvHex(h, sat, v) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * sat * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
function hexHsv(hex) {
  const [r, g, b] = hexRgb(hex).map(x => x / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}
const withCtx = (c, fn) => { const saved = ctx; ctx = c; try { fn(); } finally { ctx = saved; } };   // draw with the game's own code on another canvas
const withParts = (arr, fn) => { const saved = parts; parts = arr; try { fn(); return parts; } finally { parts = saved; } };
let custTab = 'pattern', custHSV = hexHsv(myCos.color), custRot = 330 * Math.PI / 180, custRaf = 0, custCycle = 0, custLast = 0;
const custSim = { parts: [], bullets: [], mine: null, t: 0, shotT: 0.4, mineT: 1.2, x: 70, dir: 1, decal: null };
function custSetColor(hex, fromHsv) {
  const c = cleanColor(hex); if (!c) return;
  myCos.color = c; if (!fromHsv) custHSV = hexHsv(c); cosSave();
  custSyncColorUi(); custRenderItems(); custRenderDev();
}
function custSyncColorUi() {
  const [h, sat, v] = custHSV, [r, g, b] = hexRgb(myCos.color);
  for (const [id, val] of [['cH', Math.round(h)], ['cS', Math.round(sat * 100)], ['cV', Math.round(v * 100)], ['cR', r], ['cG', g], ['cB', b]]) { if (document.activeElement !== $(id)) $(id).value = val; if ($(id + 'n') && document.activeElement !== $(id + 'n')) $(id + 'n').value = val; }
  if (document.activeElement !== $('cHex')) $('cHex').value = myCos.color;
  $('cSwatch').style.background = myCos.color;
  custDrawWheel();
}
function custDrawWheel() {
  const cv2 = $('cWheel'), c = cv2.getContext('2d'), R = cv2.width / 2, img = c.createImageData(cv2.width, cv2.height), v = custHSV[2];
  for (let y = 0; y < cv2.height; y++) for (let x = 0; x < cv2.width; x++) {
    const dx = x - R, dy = y - R, d = Math.hypot(dx, dy) / R, i = (y * cv2.width + x) * 4; if (d > 1) continue;
    const [r, g, b] = hexRgb(hsvHex((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, d, v));
    img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  const a = custHSV[0] * Math.PI / 180, mx = R + Math.cos(a) * custHSV[1] * R, my = R + Math.sin(a) * custHSV[1] * R;
  c.lineWidth = 4; c.strokeStyle = '#fff'; circ(c, mx, my, 10); c.stroke(); c.lineWidth = 2; c.strokeStyle = '#3a2a1e'; circ(c, mx, my, 12); c.stroke();
}
function custWheelPick(e) {
  const r = $('cWheel').getBoundingClientRect(), dx = (e.clientX - r.left) / r.width * 2 - 1, dy = (e.clientY - r.top) / r.height * 2 - 1;
  custHSV = [(Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, Math.min(1, Math.hypot(dx, dy)), custHSV[2] || 0.85];
  custSetColor(hsvHex(...custHSV), true);
}
let wheelDrag = false;
$('cWheel').addEventListener('pointerdown', e => { wheelDrag = true; $('cWheel').setPointerCapture(e.pointerId); custWheelPick(e); });
$('cWheel').addEventListener('pointermove', e => { if (wheelDrag) custWheelPick(e); });
$('cWheel').addEventListener('pointerup', () => { wheelDrag = false; });
const hsvFromUi = () => { custHSV = [+$('cH').value, +$('cS').value / 100, +$('cV').value / 100]; custSetColor(hsvHex(...custHSV), true); };
for (const k of ['cH', 'cS', 'cV']) { $(k).oninput = hsvFromUi; $(k + 'n').oninput = () => { $(k).value = $(k + 'n').value; hsvFromUi(); }; }
for (const k of ['cR', 'cG', 'cB']) $(k).oninput = () => custSetColor('#' + ['cR', 'cG', 'cB'].map(id => clamp(+$(id).value | 0, 0, 255).toString(16).padStart(2, '0')).join(''));
$('cHex').oninput = e => { const v = e.target.value.trim(); custSetColor(v.startsWith('#') ? v : '#' + v); };

// item browser: every item shows its name, whether it's unlocked and when, and a live-drawn preview
function custItemPreview(cv2, it) {
  const dpr2 = 2, w = 120, h = 70; cv2.width = w * dpr2; cv2.height = h * dpr2;
  const c = cv2.getContext('2d'); c.setTransform(dpr2, 0, 0, dpr2, 0, 0); c.fillStyle = '#e8cb93'; c.fillRect(0, 0, w, h);
  const look = { ...myCos, [it.cat]: it.id }, tank = { cfg: { ...PLAYER, color: myCos.color }, cos: look, x: 0, y: 0, body: -0.35, turret: -0.35, trackPhase: 0, recoil: 0, alive: true, isPlayer: true };
  if (it.cat === 'pattern') { withCtx(c, () => { c.save(); c.translate(60, 44); c.scale(1.5, 1.5); drawTank(tank); c.restore(); }); return; }
  if (it.cat === 'tread') { for (let x = 8; x < 116; x += 7) treadStamp(c, { ...tank, x, y: 35, body: 0 }, 0.4); return; }
  // trails and blasts: run the real effect for a moment, then draw what it left
  let arr = [];
  if (it.cat === 'trail') { const b = { id: 1, x: 10, y: 42, vx: 210, vy: -40, owner: tank, rocket: false }; for (let i = 0; i < 26; i++) { b.x += 3.8; b.y -= 0.7; arr = withParts(arr, () => { trailFx(b); updateParticles(1 / 120); }); } }
  else { arr = withParts(arr, () => { boomFx(60, 46, tank); for (let i = 0; i < 14; i++) updateParticles(1 / 60); }); }
  withCtx(c, () => { c.save(); if (it.cat === 'boom') { c.translate(60, 40); c.scale(0.42, 0.42); c.translate(-60, -46); } for (const p of arr) drawParticle(p); c.restore(); });
  if (it.cat === 'trail') withCtx(c, () => drawBullet({ id: 1, x: 108, y: 37, vx: 210, vy: -40, owner: tank }));
}
function custRenderTabs() { $('cTabs').innerHTML = COS_CATS.map(([cat, label]) => `<button data-cat="${cat}" class="${cat === custTab ? 'on' : ''}">${label}</button>`).join(''); }
function custRenderItems() {
  const box = $('cItems'); box.innerHTML = '';
  for (const it of COSMETICS.filter(c => c.cat === custTab)) {
    const ok = cosIsUnlocked(it), el = document.createElement('div');
    el.className = 'cItem' + (myCos[it.cat] === it.id ? ' on' : '') + (ok ? '' : ' locked'); el.dataset.id = it.id;
    const cv2 = document.createElement('canvas'); custItemPreview(cv2, it);
    el.append(cv2, Object.assign(document.createElement('b'), { textContent: it.name }),
      Object.assign(document.createElement('span'), { className: 'st', textContent: it.unlock <= 0 ? 'Unlocked · starter' : ok ? `Unlocked · Mission ${it.unlock}` : `🔒 Unlocked at Mission ${it.unlock}` }));
    box.append(el);
  }
}
$('cTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; custTab = b.dataset.cat; custRenderTabs(); custRenderItems(); };
$('cItems').onclick = e => {
  const el = e.target.closest('.cItem'); if (!el) return;
  const it = cosItem(custTab, el.dataset.id);
  if (!cosIsUnlocked(it)) { $('cMsg').textContent = `${it.name} unlocks when you clear mission ${it.unlock} in the campaign (solo or co-op).`; return; }
  myCos[custTab] = it.id; cosSave(); $('cMsg').textContent = ''; custRenderItems(); custRenderDev();
};
// developer testing: what's equipped, every item's status, unlock-all, quick combinations
function custRenderDev() {
  if (!$('cDev').open) return;
  const [r, g, b] = hexRgb(myCos.color), [h, sat, v] = hexHsv(myCos.color);
  $('cDevInfo').innerHTML = [['Color', `${myCos.color} · RGB ${r}, ${g}, ${b} · HSB ${Math.round(h)}°, ${Math.round(sat * 100)}%, ${Math.round(v * 100)}%`],
    ...COS_CATS.map(([cat, label]) => [label, `${cosItem(cat, myCos[cat]).name} (${myCos[cat]})`]), ['Furthest mission cleared', String(cosBest)]]
    .map(([k, val]) => `<span>${k}</span><span>${lbEsc(val)}</span>`).join('');
  $('cDevList').innerHTML = COSMETICS.map(it => `<div>${cosIsUnlocked(it) ? '✅' : '🔒'} ${COS_CATS.find(c => c[0] === it.cat)[1]}: ${it.name} <span class="muted">(${it.unlock ? 'Mission ' + it.unlock : 'starter'})</span></div>`).join('');
}
$('cDev').addEventListener('toggle', custRenderDev);
$('cUnlockAll').onchange = e => {
  cosUnlockAll = e.target.checked;
  if (!cosUnlockAll) for (const [cat] of COS_CATS) if (!cosIsUnlocked(cosItem(cat, myCos[cat]))) myCos[cat] = COS_DEFAULT[cat];   // test-only items come off again
  cosSave(); custRenderItems(); custRenderDev();
};
function custRandom() {
  for (const [cat] of COS_CATS) { const opts = COSMETICS.filter(it => it.cat === cat && cosIsUnlocked(it)); myCos[cat] = opts[Math.floor(rand() * opts.length)].id; }
  custHSV = [rand() * 360, 0.5 + rand() * 0.5, 0.55 + rand() * 0.45]; myCos.color = hsvHex(...custHSV); cosSave();
  custSyncColorUi(); custRenderItems(); custRenderDev();
}
$('cRandom').onclick = custRandom;
$('cCycle').onclick = () => { if (custCycle) { clearInterval(custCycle); custCycle = 0; $('cCycle').textContent = 'Cycle combinations'; } else { custCycle = setInterval(custRandom, 1600); $('cCycle').textContent = 'Stop cycling'; } };

// live previews: the big rotating tank, and the tank "in action" at real game size
let custDrag = null;
$('cBig').addEventListener('pointerdown', e => { custDrag = { x: e.clientX, r: custRot }; $('cSpin').checked = false; $('cBig').setPointerCapture(e.pointerId); });
$('cBig').addEventListener('pointermove', e => { if (!custDrag) return; custRot = custDrag.r + (e.clientX - custDrag.x) * 0.012; $('cRot').value = Math.round(((custRot * 180 / Math.PI) % 360 + 360) % 360); });
$('cBig').addEventListener('pointerup', () => { custDrag = null; });
$('cRot').oninput = e => { custRot = +e.target.value * Math.PI / 180; $('cSpin').checked = false; };
function custFrame(now) {
  if ($('cust').classList.contains('hidden')) { custRaf = 0; return; }
  const dt = Math.min(0.05, (now - (custLast || now)) / 1000); custLast = now;
  if ($('cSpin').checked) { custRot += dt * 0.6; $('cRot').value = Math.round(((custRot * 180 / Math.PI) % 360 + 360) % 360); }
  const look = { cfg: { ...PLAYER, color: myCos.color }, cos: myCos, alive: true, isPlayer: true, recoil: 0 };
  // big tank
  const big = $('cBig'), d2 = Math.min(2, devicePixelRatio || 1), bw = 420, bh = 260;
  if (big.width !== bw * d2) { big.width = bw * d2; big.height = bh * d2; }
  const bc = big.getContext('2d'); bc.setTransform(d2, 0, 0, d2, 0, 0); bc.fillStyle = '#e8cb93'; bc.fillRect(0, 0, bw, bh);
  const gr = bc.createRadialGradient(bw / 2, bh * 0.6, 20, bw / 2, bh * 0.6, bw * 0.6); gr.addColorStop(0, 'rgba(255,240,210,.5)'); gr.addColorStop(1, 'rgba(120,80,40,.18)'); bc.fillStyle = gr; bc.fillRect(0, 0, bw, bh);
  withCtx(bc, () => { bc.save(); bc.translate(bw / 2, bh * 0.62); bc.scale(4.2, 4.2); drawTank({ ...look, x: 0, y: 0, body: custRot, turret: custRot + Math.sin(now / 900) * 0.5, trackPhase: now / 60 }); bc.restore(); });
  // in action
  const act = $('cAct'), aw = 420, ah = 170, S = 1.25, W2 = aw / S, H2 = ah / S, sim = custSim;
  if (act.width !== aw * d2) { act.width = aw * d2; act.height = ah * d2; }
  if (!sim.decal) [sim.decal] = [mkCanvas(W2, H2)[0]];
  const dc = sim.decal.getContext('2d');
  sim.t += dt; const tank = sim.tank || (sim.tank = { ...look, x: 60, y: H2 * 0.62, body: 0, turret: 0, trackPhase: 0, trackAcc: 0 });
  Object.assign(tank, { cfg: look.cfg, cos: myCos });
  const ox = tank.x; tank.x += sim.dir * 46 * dt; if (tank.x > 120 || tank.x < 34) { sim.dir *= -1; tank.x = clamp(tank.x, 34, 120); }
  tank.body = sim.dir > 0 ? 0 : Math.PI; tank.turret = -0.12; tank.trackPhase += Math.abs(tank.x - ox) * (sim.dir > 0 ? 1 : -1);
  tank.trackAcc = (tank.trackAcc || 0) + Math.abs(tank.x - ox); if (tank.trackAcc > 7) { tank.trackAcc = 0; treadStamp(dc, tank, 0.22); }
  dc.globalCompositeOperation = 'destination-out'; dc.fillStyle = `rgba(0,0,0,${dt * 0.25})`; dc.fillRect(0, 0, W2, H2); dc.globalCompositeOperation = 'source-over';
  tank.recoil = Math.max(0, (tank.recoil || 0) - dt * 6);
  sim.shotT -= dt; if (sim.shotT <= 0) { sim.shotT = 1.1; tank.recoil = 1; sim.bullets.push({ id: Math.floor(sim.t * 10), x: tank.x + Math.cos(tank.turret) * 26, y: tank.y + Math.sin(tank.turret) * 26, vx: Math.cos(tank.turret) * 210, vy: Math.sin(tank.turret) * 210, owner: tank, rocket: false }); }
  sim.mineT -= dt; if (sim.mineT <= 0 && !sim.mine) { sim.mine = { x: W2 - 70, y: H2 * 0.55, owner: tank, age: 0, fuse: 1.6, dead: false }; sim.mineT = 3.4; }
  sim.parts = withParts(sim.parts, () => {
    for (const b of sim.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; trailFx(b); }
    sim.bullets = sim.bullets.filter(b => b.x < W2 + 20);
    if (sim.mine) { sim.mine.age += dt; if (sim.mine.age >= sim.mine.fuse) { boomFx(sim.mine.x, sim.mine.y, tank); sim.mine = null; } }
    updateParticles(dt);
  });
  const ac = act.getContext('2d'); ac.setTransform(d2 * S, 0, 0, d2 * S, 0, 0); ac.fillStyle = '#e8cb93'; ac.fillRect(0, 0, W2, H2); ac.drawImage(sim.decal, 0, 0, W2, H2);
  withCtx(ac, () => {
    if (sim.mine) drawMine(sim.mine);
    for (const p of sim.parts) if (p.trail) drawParticle(p);
    drawTank(tank);
    for (const b of sim.bullets) drawBullet(b);
    for (const p of sim.parts) if (!p.trail) drawParticle(p);
  });
  custRaf = requestAnimationFrame(custFrame);
}
function custOpen() {
  audio(); custHSV = hexHsv(myCos.color);
  $('title').classList.add('hidden'); $('cust').classList.remove('hidden'); $('cMsg').textContent = '';
  custRenderTabs(); custSyncColorUi(); custRenderItems(); custRenderDev();
  custLast = 0; if (!custRaf) custRaf = requestAnimationFrame(custFrame);
}
function custClose() {
  if (custCycle) $('cCycle').click();
  $('cust').classList.add('hidden'); $('title').classList.remove('hidden'); cosSave();
}
$('custBtn').onclick = custOpen; $('cDone').onclick = custClose;

// unlock announcement (over the board, while the "mission clear" banner shows)
let cosNoteTimer = 0;
function cosAnnounce(items) {
  $('cosNoteList').innerHTML = items.map(it => `<li><b>${lbEsc(it.name)}</b> ${COS_CATS.find(c => c[0] === it.cat)[1].toLowerCase()}</li>`).join('');
  $('cosNote').classList.remove('hidden'); beep(784, 0.12, 'triangle', 0.05); setTimeout(() => beep(1046, 0.2, 'triangle', 0.05), 130);
  clearTimeout(cosNoteTimer); cosNoteTimer = setTimeout(() => $('cosNote').classList.add('hidden'), 8000);
}
$('cosNote').onclick = () => $('cosNote').classList.add('hidden');

// lobby: change your colour; the host keeps colours distinct (first come keeps it)
$('lbColor').onchange = e => {
  const c = cleanColor(e.target.value); if (!c || !mp.active) return;
  myCos.color = c; cosSave();
  if (mp.role === 'host') {
    const me = mp.players.get(mp.localPid), owner = mpColorOwner(c, mp.localPid);
    if (owner) { mp.colorNote = `That color is unavailable: it's too close to ${owner.name}'s. Pick a different one.`; mpLobbyStatus(mp.colorNote, true); }
    else { if (me) me.color = c; mp.colorNote = ''; mpLobbyStatus(''); }
    mpBroadcastLobby(); mpRenderLobby();
  } else mpSend(mp.conn, { t: 'cos', cos: myCos });
};
