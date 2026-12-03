'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Customization: cosmetic only ----------
// Never touches stats, AI, combat, missions or networking rules: it only changes how a player's tank, shots,
// mine blasts and tread marks LOOK. Every item is data; to add a reward, add an entry here and its art in COS_ART.
// unlock = the campaign mission to clear (0 = available from the start). Colours are separate and never locked.
const COS_CATS = [['pattern', 'Tank pattern'], ['trail', 'Bullet trail'], ['boom', 'Mine explosion'], ['tread', 'Tread marks']];
const COSMETICS = [
  { cat: 'pattern', id: 'none', name: 'Plain', unlock: 0 },
  { cat: 'pattern', id: 'stripes', name: 'Stripes', unlock: 5 },
  { cat: 'pattern', id: 'zebra', name: 'Zebra', unlock: 10 },
  { cat: 'pattern', id: 'camo', name: 'Camo', unlock: 15 },
  { cat: 'pattern', id: 'leopard', name: 'Leopard', unlock: 20 },
  { cat: 'pattern', id: 'smiley', name: 'Smiley Faces', unlock: 25 },
  { cat: 'pattern', id: 'trophies', name: 'Trophy Cabinet', unlock: 30 },
  { cat: 'trail', id: 'classic', name: 'Sand Puffs', unlock: 0 },
  { cat: 'trail', id: 'neon', name: 'Neon', unlock: 5 },
  { cat: 'trail', id: 'magic', name: 'Magical', unlock: 10 },
  { cat: 'trail', id: 'electric', name: 'Electric', unlock: 15 },
  { cat: 'trail', id: 'binary', name: 'Binary', unlock: 20 },
  { cat: 'trail', id: 'smiley', name: 'Smiley Faces', unlock: 25 },
  { cat: 'trail', id: 'trophy', name: 'Trophies', unlock: 30 },
  { cat: 'boom', id: 'classic', name: 'Sand Blast', unlock: 0 },
  { cat: 'boom', id: 'plasma', name: 'Plasma', unlock: 5 },
  { cat: 'boom', id: 'firework', name: 'Firework', unlock: 10 },
  { cat: 'boom', id: 'mushroom', name: 'Mushroom Cloud', unlock: 15 },
  { cat: 'boom', id: 'binary', name: 'Binary', unlock: 20 },
  { cat: 'boom', id: 'smiley', name: 'Smiley Faces', unlock: 25 },
  { cat: 'boom', id: 'confetti', name: 'Confetti', unlock: 30 },
  { cat: 'tread', id: 'classic', name: 'Sand Divots', unlock: 0 },
  { cat: 'tread', id: 'slash', name: 'Slashes', unlock: 5 },
  { cat: 'tread', id: 'arrows', name: 'Arrows', unlock: 10 },
  { cat: 'tread', id: 'blocks', name: 'Blocks', unlock: 15 },
  { cat: 'tread', id: 'diamonds', name: 'Diamonds', unlock: 20 },
  { cat: 'tread', id: 'ribs', name: 'Ribs', unlock: 25 },
  { cat: 'tread', id: 'trophy', name: 'Trophies', unlock: 30 },
];
const COS_DEFAULT = { color: '#2f86e0', pattern: 'none', trail: 'classic', boom: 'classic', tread: 'classic' };
const cosItem = (cat, id) => COSMETICS.find(c => c.cat === cat && c.id === id) || null;
const cleanColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null;
function cleanCos(c) {   // anything from storage or the network: known items only, else the defaults
  const o = { ...COS_DEFAULT }; if (!c || typeof c !== 'object') return o;
  o.color = cleanColor(c.color) || o.color;
  for (const [cat] of COS_CATS) if (cosItem(cat, c[cat])) o[cat] = c[cat];
  return o;
}
// Saved: equipped look (mt_cos), unlocked item ids (mt_unlocks) and the furthest campaign mission cleared (mt_cosBest).
let cosUnlockAll = false;   // developer testing only, never saved
let cosUnlocked = (() => { try { const a = JSON.parse(store.get('mt_unlocks') || '[]'); return new Set(Array.isArray(a) ? a.map(String) : []); } catch (e) { return new Set(); } })();
let cosBest = Math.max(0, parseInt(store.get('mt_cosBest') || '0', 10) || 0);
const cosKey = it => it.cat + ':' + it.id;
const cosIsUnlocked = it => cosUnlockAll || it.unlock <= 0 || cosUnlocked.has(cosKey(it)) || it.unlock <= cosBest;
let myCos = cleanCos((() => { try { return JSON.parse(store.get('mt_cos') || '{}'); } catch (e) { return {}; } })());
for (const [cat] of COS_CATS) if (!cosIsUnlocked(cosItem(cat, myCos[cat]))) myCos[cat] = COS_DEFAULT[cat];
function cosSave() {
  const keep = { ...myCos };
  for (const [cat] of COS_CATS) { const it = cosItem(cat, keep[cat]); if (!it || !(it.unlock <= 0 || cosUnlocked.has(cosKey(it)) || it.unlock <= cosBest)) keep[cat] = COS_DEFAULT[cat]; }   // a test-unlocked item isn't saved
  store.set('mt_cos', JSON.stringify(keep)); PLAYER.color = myCos.color;
}
PLAYER.color = myCos.color;
// a campaign mission was cleared: unlock its rewards and say so
function cosMissionCleared(n) {
  if (!(n > cosBest)) return;
  const was = cosBest; cosBest = n; store.set('mt_cosBest', String(n));
  const fresh = COSMETICS.filter(it => it.unlock > was && it.unlock <= n && !cosUnlocked.has(cosKey(it)));
  for (const it of fresh) cosUnlocked.add(cosKey(it));
  store.set('mt_unlocks', JSON.stringify([...cosUnlocked]));
  if (fresh.length) cosAnnounce(fresh);
}
const cosOf = t => (t && t.cos) || null;

// --- art: patterns are painted over the tank's colour, in the hull's or turret's own coordinates
const COS_SPOTS = [[-11, -7], [-3, -8], [6, -7], [12, -2], [-8, 1], [1, 0], [9, 6], [-12, 7], [-3, 8], [4, 9]];
function cosTrophy(c, x, y, s, fill) {
  c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = fill;
  c.beginPath(); c.moveTo(-3, -4); c.lineTo(3, -4); c.quadraticCurveTo(3, 1, 0, 1.5); c.quadraticCurveTo(-3, 1, -3, -4); c.fill();
  c.fillRect(-0.6, 1, 1.2, 2); c.fillRect(-2, 3, 4, 1.2);
  c.strokeStyle = fill; c.lineWidth = 0.8; c.beginPath(); c.arc(-3, -2.4, 1.3, 1.6, 4.7); c.stroke(); c.beginPath(); c.arc(3, -2.4, 1.3, -1.6, 1.6); c.stroke();
  c.restore();
}
function cosSmiley(c, x, y, r) {
  c.fillStyle = '#ffd23f'; circ(c, x, y, r); c.fill();
  c.strokeStyle = 'rgba(120,80,0,.6)'; c.lineWidth = r * 0.12; c.stroke();
  c.fillStyle = '#4a3000'; circ(c, x - r * 0.35, y - r * 0.25, r * 0.13); c.fill(); circ(c, x + r * 0.35, y - r * 0.25, r * 0.13); c.fill();
  c.strokeStyle = '#4a3000'; c.lineWidth = r * 0.14; c.beginPath(); c.arc(x, y + r * 0.05, r * 0.5, 0.3, Math.PI - 0.3); c.stroke();
}
const COS_ART = {
  pattern: {
    none: null,
    stripes: (c, col) => { c.fillStyle = shade(col, 0.55); c.globalAlpha = 0.85; for (let i = -40; i < 40; i += 8) { c.beginPath(); c.moveTo(i, -14); c.lineTo(i + 4, -14); c.lineTo(i + 14, 14); c.lineTo(i + 10, 14); c.fill(); } c.globalAlpha = 1; },
    zebra: (c, col) => { c.strokeStyle = '#1c1c1c'; c.lineWidth = 2.4; c.lineCap = 'round'; for (let i = -18; i <= 18; i += 6) { c.beginPath(); c.moveTo(i, -14); c.quadraticCurveTo(i + 4, -6, i - 1, 0); c.quadraticCurveTo(i - 5, 6, i + 2, 14); c.stroke(); } },
    camo: (c, col) => { const k = [shade(col, -0.42), shade(col, 0.32), '#4b5a33', shade(col, -0.2)]; COS_SPOTS.forEach(([x, y], i) => { c.fillStyle = k[i % 4]; c.globalAlpha = 0.85; c.beginPath(); c.ellipse(x, y, 4.5 + (i % 3), 2.8 + (i % 2), i * 0.9, 0, 6.283); c.fill(); }); c.globalAlpha = 1; },
    leopard: (c, col) => { COS_SPOTS.forEach(([x, y], i) => { c.fillStyle = '#d9a441'; c.beginPath(); c.ellipse(x, y, 2.6, 2.1, i, 0, 6.283); c.fill(); c.strokeStyle = '#2b1d12'; c.lineWidth = 1.3; for (let a = 0; a < 6.28; a += 1.6) { c.beginPath(); c.ellipse(x, y, 3.4, 2.9, i, a, a + 1); c.stroke(); } }); },
    smiley: () => { for (const [x, y] of COS_SPOTS.filter((_, i) => i % 2 === 0)) cosSmiley(c0(), x, y, 3.3); },
    trophies: () => { for (const [x, y] of COS_SPOTS.filter((_, i) => i % 2 === 1)) cosTrophy(c0(), x, y, 0.75, '#f2c230'); },
  },
  // shots: each returns the particles to leave behind this frame (trail: true keeps them depth-sorted with the shot)
  trail: {
    neon: b => [{ x: b.x, y: b.y, z: 10, vx: 0, vy: 0, vz: 0, life: 0.35, max: 0.35, color: (b.id | 0) % 2 ? '#00e5ff' : '#ff2bd6', size: 2.2, grow: 1, vivid: true, trail: true }],
    magic: b => rand() < 0.7 ? [{ x: b.x + (rand() - .5) * 6, y: b.y + (rand() - .5) * 6, z: 10, vx: (rand() - .5) * 24, vy: (rand() - .5) * 24, vz: 12, life: 0.6, max: 0.6, color: ['#ff6bd6', '#9b6bff', '#36c8ff', '#ffc93c'][Math.floor(rand() * 4)], size: 2.4 + rand() * 2, grow: 0, star: true, rot: rand() * 6, trail: true }] : [],
    electric: b => [{ x: b.x, y: b.y, z: 10, vx: 0, vy: 0, vz: 0, life: 0.16, max: 0.16, color: '#38b6ff', size: 3, grow: 0, bolt: true, ax: -b.vx * 0.045, ay: -b.vy * 0.045, trail: true }],
    binary: b => rand() < 0.5 ? [{ x: b.x, y: b.y, z: 10, vx: (rand() - .5) * 14, vy: (rand() - .5) * 14, vz: 8, life: 0.7, max: 0.7, color: '#12b84a', size: 8, grow: 0, glyph: rand() < 0.5 ? '0' : '1', trail: true }] : [],
    smiley: b => rand() < 0.3 ? [{ x: b.x, y: b.y, z: 10, vx: (rand() - .5) * 10, vy: (rand() - .5) * 10, vz: 6, life: 0.6, max: 0.6, color: '#ffd23f', size: 3.4, grow: 0, smile: true, trail: true }] : [],
    trophy: b => rand() < 0.25 ? [{ x: b.x, y: b.y, z: 10, vx: (rand() - .5) * 10, vy: (rand() - .5) * 10, vz: 6, life: 0.7, max: 0.7, color: '#000', size: 9, grow: 0, glyph: '\u{1F3C6}', emoji: true, trail: true }] : [],
  },
  // mine blasts: particles only (the blast radius, shake, scorch and sound are the same for every style)
  boom: {
    plasma: (x, y) => { parts.push({ x, y, z: 0, vx: 0, vy: 0, vz: 0, life: 0.5, max: 0.5, size: MINE_R + 24, ring: true, ringColor: '190,120,255' }, { x, y, z: 0, vx: 0, vy: 0, vz: 0, life: 0.7, max: 0.7, size: MINE_R - 10, ring: true, ringColor: '90,230,255' }); puff(x, y, 30, '#9b4dff', 200, 0.6, 5, { z: 8, vivid: true }); puff(x, y, 22, '#00d5ff', 140, 0.8, 6, { z: 8, vivid: true }); puff(x, y, 6, '#e9d6ff', 50, 0.3, 7, { z: 8, vivid: true }); },
    firework: (x, y) => { for (const col of ['#ff2d55', '#ffb300', '#1e90ff', '#2ecc40']) puff(x + (rand() - .5) * 30, y + (rand() - .5) * 20, 18, col, 210, 0.9 + rand() * 0.4, 2.6, { z: 24, vivid: true, vz: 40 }); puff(x, y, 14, '#fff6c8', 120, 0.35, 2, { z: 24, vivid: true }); },
    mushroom: (x, y) => { for (let i = 0; i < 16; i++) parts.push({ x: x + (rand() - .5) * 10, y, z: 4 + i * 4, vx: (rand() - .5) * 8, vy: 0, vz: 30 + i * 3, life: 1.6, max: 1.6, color: i < 6 ? '#ff9a4a' : '#bfae98', size: 5, grow: 8, trail: false }); for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; parts.push({ x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 8, z: 78 + Math.sin(a) * 6, vx: Math.cos(a) * 18, vy: Math.sin(a) * 6, vz: 22, life: 1.9, max: 1.9, color: i % 3 ? '#d9c3a5' : '#ff8a3c', size: 7, grow: 14 }); } puff(x, y, 18, '#ece4d6', 90, 1.2, 8, { z: 6, grow: 14 }); puff(x, y, 10, '#ffe08a', 120, 0.4, 6, { z: 8, glow: true }); },
    binary: (x, y) => { for (let i = 0; i < 44; i++) { const a = rand() * 6.283, sp = 60 + rand() * 170; parts.push({ x, y, z: 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8, vz: 20 + rand() * 30, life: 0.8 + rand() * 0.5, max: 1.3, color: '#12b84a', size: 9 + rand() * 5, grow: 0, glyph: rand() < 0.5 ? '0' : '1' }); } puff(x, y, 10, '#2ee86a', 90, 0.3, 5, { z: 8, vivid: true }); },
    smiley: (x, y) => { for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, sp = 90 + rand() * 90; parts.push({ x, y, z: 12, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8, vz: 40 + rand() * 30, life: 1.1, max: 1.1, color: '#ffd23f', size: 5 + rand() * 2, grow: 0, smile: true }); } puff(x, y, 14, '#fff1a0', 110, 0.4, 6, { z: 8, glow: true }); },
    confetti: (x, y) => { const k = ['#ff4d6d', '#ffd23f', '#4dd2ff', '#7dff6a', '#c77dff', '#ff9a4a']; for (let i = 0; i < 70; i++) { const a = rand() * 6.283, sp = 50 + rand() * 150; parts.push({ x, y, z: 18, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8, vz: 150 + rand() * 170, grav: true, life: 1.5 + rand() * 0.7, max: 2.2, color: k[i % k.length], size: 4 + rand() * 3, chip: true, rot: rand() * 6 }); } puff(x, y, 12, '#ffffff', 90, 0.3, 6, { z: 8, glow: true }); },
  },
  // tread marks: one stamp per side of the tank, in the tank's own (rotated) coordinates
  tread: {
    slash: (c, ty, a) => { c.lineCap = 'round'; c.lineWidth = 2; for (const [o, col] of [[0.9, `rgba(255,246,220,${a})`], [0, `rgba(112,78,36,${a})`]]) { c.strokeStyle = col; c.beginPath(); c.moveTo(-1.6 + o, ty - 4 + o); c.lineTo(1.6 + o, ty + 4 + o); c.stroke(); } },
    arrows: (c, ty, a) => { c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 1.8; for (const [o, col] of [[0.9, `rgba(255,246,220,${a})`], [0, `rgba(112,78,36,${a})`]]) { c.strokeStyle = col; c.beginPath(); c.moveTo(-2.2 + o, ty - 4 + o); c.lineTo(1.6 + o, ty + o); c.lineTo(-2.2 + o, ty + 4 + o); c.stroke(); } },
    blocks: (c, ty, a) => { for (const [o, col] of [[0.9, `rgba(255,246,220,${a})`], [0, `rgba(112,78,36,${a})`]]) { c.fillStyle = col; c.fillRect(-2.6 + o, ty - 4.6 + o, 3.4, 4); c.fillRect(-0.8 + o, ty + 0.8 + o, 3.4, 4); } },
    diamonds: (c, ty, a) => { for (const [o, col] of [[0.9, `rgba(255,246,220,${a})`], [0, `rgba(112,78,36,${a})`]]) { c.fillStyle = col; c.beginPath(); c.moveTo(o, ty - 4.4 + o); c.lineTo(2.6 + o, ty + o); c.lineTo(o, ty + 4.4 + o); c.lineTo(-2.6 + o, ty + o); c.fill(); } },
    ribs: (c, ty, a) => { for (const [o, col] of [[0.9, `rgba(255,246,220,${a})`], [0, `rgba(112,78,36,${a})`]]) { c.fillStyle = col; for (const dx of [-2.4, -0.4, 1.6]) c.fillRect(dx + o, ty - 4 + o, 1.2, 8); } },
    trophy: (c, ty, a) => { c.save(); c.globalAlpha = Math.min(1, a * 3.2); cosTrophy(c, 0.8, ty + 0.8, 0.85, 'rgba(255,246,220,.9)'); cosTrophy(c, 0, ty, 0.85, 'rgba(112,78,36,.9)'); c.restore(); },
  },
};
let cosCtxNow = null; const c0 = () => cosCtxNow;   // the pattern painters that reuse shared shape helpers draw on this
// paint the equipped pattern over a tank part (called while the part's path is the current shape)
function cosPaint(t, part, x, y, ang) {
  const cos = cosOf(t), art = cos && COS_ART.pattern[cos.pattern]; if (!art) return;
  ctx.save();
  if (part === 'hull') rr(ctx, -16, -12, 32, 24, 6); else { circ(ctx, x, y, 10); }
  ctx.clip();
  if (part === 'turret') { ctx.translate(x, y); ctx.rotate(ang); ctx.scale(0.7, 0.7); }
  cosCtxNow = ctx; art(ctx, t.cfg.color); cosCtxNow = null;
  ctx.restore();
}
function trailFx(b) {   // one frame of a shot's trail
  const cos = cosOf(b.owner), art = cos && COS_ART.trail[cos.trail];
  if (art) { for (const p of art(b)) parts.push(p); return; }
  if (b.rocket) { if (rand() < 0.9) parts.push({ x: b.x, y: b.y, z: 10, vx: (rand() - .5) * 10, vy: (rand() - .5) * 10, vz: 0, life: 0.5, max: 0.5, color: '#efe9e0', size: 3, grow: 7, trail: true }); }
  else if (rand() < 0.35) parts.push({ x: b.x, y: b.y, z: 10, vx: 0, vy: 0, vz: 0, life: 0.3, max: 0.3, color: bulletColor(b), size: 1.8, grow: 2, trail: true });
}
function boomFx(x, y, owner) {   // the blast's particles (default: hot sand)
  const cos = cosOf(owner), art = cos && COS_ART.boom[cos.boom];
  if (art) { ring(x, y, MINE_R + 10); art(x, y); return; }
  ring(x, y, MINE_R + 10);
  puff(x, y, 34, '#ffe08a', 220, 0.5, 6, { z: 8, glow: true });
  puff(x, y, 20, '#ff7a35', 130, 0.7, 8, { z: 8, glow: true });
  puff(x, y, 22, '#ece4d6', 70, 1.5, 10, { z: 10, grow: 22, vz: 25 });
}
function treadStamp(c, t, a) {   // one pair of tread marks under tank t, on canvas c
  const cos = cosOf(t), art = cos && COS_ART.tread[cos.tread];
  c.save(); c.translate(t.x, t.y); c.rotate(t.body);
  for (const ty of [-11.5, 11.5]) {
    if (art) { art(c, ty, a); continue; }
    c.fillStyle = `rgba(255,246,220,${a * 1.1})`; c.beginPath(); c.ellipse(1.3, ty + 0.9, 2.8, 4.2, 0, 0, 6.283); c.fill();
    c.fillStyle = `rgba(112,78,36,${a})`; c.beginPath(); c.ellipse(0, ty, 2.5, 3.8, 0, 0, 6.283); c.fill();
  }
  c.restore();
}
