'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Level Builder ----------
// Dev tools > Level Builder: paint bricks, sandcastles, holes, the player start and enemy tanks on the board, tweak each
// tank type for this level only, then test it solo or host it (co-op or battle). Levels live in this browser's storage;
// the host sends the layout and tweaks to everyone, so friends don't need a copy.
const BLD_MAX_TANKS = 20, LEVEL_CHARS = '.#xoP' + TANK_CHARS;
const BLD_TILES = [['.', 'Erase', '#e8cb93'], ['#', 'Lego brick', '#e0574f'], ['x', 'Sandcastle', '#d29a5c'], ['o', 'Hole', '#6b5440'], ['P', 'Your start', PLAYER.color]];
const cleanLevelName = s => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 24) || 'Untitled level';
function cleanLevelRows(rows) {   // exactly ROWS x COLS of known characters, at most one start
  let hasP = false;
  return Array.from({ length: ROWS }, (_, r) => {
    const src = String((Array.isArray(rows) && rows[r]) || ''); let o = '';
    for (let c = 0; c < COLS; c++) { let ch = src[c] || '.'; if (!LEVEL_CHARS.includes(ch) || (ch === 'P' && hasP)) ch = '.'; if (ch === 'P') hasP = true; o += ch; }
    return o;
  });
}
function cleanTweaks(tw) {   // only known stats, numbers kept in the Tank debug ranges (levels can arrive from other players)
  const out = {}; if (!tw || typeof tw !== 'object') return out;
  for (const k of Object.keys(TYPES)) {
    const src = tw[k], o = {}; if (!src || typeof src !== 'object') continue;
    for (const [f, , min, max] of STAT_FIELDS) if (typeof src[f] === 'number' && isFinite(src[f])) o[f] = clamp(src[f], min, max);
    for (const [f, , opts] of STAT_SELECTS) if (opts.includes(src[f])) o[f] = src[f];
    for (const [f] of STAT_FLAGS) if (typeof src[f] === 'boolean') o[f] = src[f];
    if (Object.keys(o).length) out[k] = o;
  }
  return out;
}
const newLevelId = () => 'L' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
const cleanLevel = l => ({ id: String((l && l.id) || '').slice(0, 24) || newLevelId(), name: cleanLevelName(l && l.name), rows: cleanLevelRows(l && l.rows), tweaks: cleanTweaks(l && l.tweaks) });
function loadLevels() { try { const a = JSON.parse(store.get('mt_levels') || '[]'); return Array.isArray(a) ? a.slice(0, 100).map(cleanLevel) : []; } catch (e) { return []; } }
const saveLevels = list => store.set('mt_levels', JSON.stringify(list));
const levelById = id => loadLevels().find(l => l.id === id) || null;

// A level's tank tweaks are applied on top of the normal stats while it is played, then put back.
let tweakBackup = null;
function applyLevelTweaks(tw) {
  if (tweakBackup) { for (const k in tweakBackup) { for (const f in TYPES[k]) if (!(f in tweakBackup[k])) delete TYPES[k][f]; Object.assign(TYPES[k], tweakBackup[k]); } tweakBackup = null; }
  tw = cleanTweaks(tw); if (!Object.keys(tw).length) return;
  tweakBackup = {};
  for (const k in tw) { tweakBackup[k] = { ...TYPES[k] }; Object.assign(TYPES[k], tw[k]); TYPES[k].rocket = TYPES[k].weapon === 'rocket'; }
}

// Battle on a built level: the first player at its start, the rest as far from each other (and from enemy tanks) as the map allows
function battleSpawnCells(def, n) {
  const sc = clamp(Math.floor(def.player.x / CELL), 0, COLS - 1), sr = clamp(Math.floor(def.player.y / CELL), 0, ROWS - 1);
  const seen = new Set([sr * COLS + sc]), q = [[sc, sr]], open = [];
  while (q.length) {
    const [c, r] = q.shift(); if (grid[r][c] === 0) open.push([c, r]);
    for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const nc = c + dc, nr = r + dr; if (tankBlockCell(nc, nr)) continue; const k = nr * COLS + nc; if (!seen.has(k)) { seen.add(k); q.push([nc, nr]); } }
  }
  const foe = (c, r) => def.enemies.reduce((m, e) => Math.min(m, Math.hypot(e.x / CELL - 0.5 - c, e.y / CELL - 0.5 - r)), Infinity);
  const safe = open.filter(([c, r]) => foe(c, r) >= 4), pool = safe.length >= n ? safe : open;
  const out = [grid[sr][sc] === 0 ? [sc, sr] : (pool[0] || [sc, sr])];
  while (out.length < n) {
    let best = null, bestD = -1;
    for (const [c, r] of pool) { const d = Math.min(...out.map(([oc, or]) => Math.hypot(oc - c, or - r))); if (d > bestD) { bestD = d; best = [c, r]; } }
    out.push(best && bestD > 0 ? best : out[0]);
  }
  return out;
}

let bldLevel = null, bldTool = '#', bldHover = null, bldPaint = null, bldTweakK = String(DIFFICULTY_ORDER[0]), bldHostPick = '';
const isTankTool = t => typeof t === 'string' && t.length === 1 && !!TYPES[t];
function bldDefaultRows() { const rows = Array.from({ length: ROWS }, () => '.'.repeat(COLS)); const r = Math.floor(ROWS / 2); rows[r] = '..P' + '.'.repeat(COLS - 3); return rows; }
function bldNewLevel() {
  const list = loadLevels(); let n = list.length + 1; while (list.some(l => l.name === `My level ${n}`)) n++;
  const l = { id: newLevelId(), name: `My level ${n}`, rows: bldDefaultRows(), tweaks: {} };
  list.push(l); saveLevels(list); return l;
}
function bldSave() {
  const list = loadLevels(), l = cleanLevel(bldLevel), i = list.findIndex(x => x.id === l.id);
  if (i >= 0) list[i] = l; else list.push(l);
  saveLevels(list); bldRenderPick();
}
function bldApply() {   // show the level on the board with every tank parked where it will start
  const def = parseMap(bldLevel.rows);
  grid = def.grid; wallsDirty = true;
  tanks = []; bullets = []; mines = []; parts = []; fields = []; missiles = [];
  player = makeTank(def.player.x, def.player.y, PLAYER, true); player.cos = myCos; tanks.push(player);
  for (const e of def.enemies) tanks.push(makeTank(e.x, e.y, TYPES[e.type], false, e));
}
function bldOpen(id) {
  TankMusic.stop(0.3); setPaused(false); lbClose();
  labMode = selectMode = customMode = false; freezeAI = godMode = false; gameStarted = false;
  applyLevelTweaks(null); showDebug(false); showTankDebug(false);
  ['title', 'over', 'levelSel'].forEach(i => $(i).classList.add('hidden')); $('menuBtn').classList.add('hidden');
  const list = loadLevels();
  bldLevel = list.find(l => l.id === id) || list[list.length - 1] || bldNewLevel();
  state = 'build'; dctx.clearRect(0, 0, W, H); bldApply(); bldRenderAll();
  $('bld').classList.remove('hidden'); document.body.classList.add('building');
}
function bldClose() { $('bld').classList.add('hidden'); document.body.classList.remove('building'); bldHover = null; bldPaint = null; }
function bldExit() { bldClose(); loadMission(1, true); state = 'title'; $('title').classList.remove('hidden'); }
function bldBackFromTest() {
  const id = customLevel && customLevel.id;
  customMode = false; customLevel = null; TankMusic.stop(0.5); bldOpen(id);
}
function bldPaintAt(c, r, tool) {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
  const cells = bldLevel.rows.map(row => row.split('')), cur = cells[r][c];
  if (cur === tool || (cur === 'P' && tool !== 'P')) return;   // the start can be moved, never erased
  if (isTankTool(tool) && !isTankTool(cur) && countTanks(bldLevel.rows) >= BLD_MAX_TANKS) { showToast(`A level can have up to ${BLD_MAX_TANKS} enemy tanks`, 2500); return; }
  if (tool === 'P') for (const row of cells) { const i = row.indexOf('P'); if (i >= 0) row[i] = '.'; }
  cells[r][c] = tool;
  bldLevel.rows = cells.map(a => a.join('')); bldApply(); bldSave(); bldRenderCount();
}
const bldCell = e => { const w = toWorld(e); return [Math.floor(w.x / CELL), Math.floor(w.y / CELL)]; };
cv.addEventListener('pointerdown', e => {
  if (state !== 'build') return;
  e.preventDefault(); audio();
  const tool = e.button === 2 ? '.' : bldTool, [c, r] = bldCell(e);
  bldPaint = tool === 'P' || isTankTool(tool) ? null : tool;   // tiles and erasing can be dragged; tanks and the start are placed one at a time
  bldHover = [c, r]; bldPaintAt(c, r, tool);
  try { cv.setPointerCapture(e.pointerId); } catch (err) {}
});
cv.addEventListener('pointermove', e => { if (state !== 'build') return; const [c, r] = bldCell(e); bldHover = [c, r]; if (bldPaint && e.buttons) bldPaintAt(c, r, bldPaint); });
addEventListener('pointerup', () => { bldPaint = null; });
cv.addEventListener('pointerleave', () => { if (!bldPaint) bldHover = null; });
function drawBuildOverlay() {
  ctx.save();
  ctx.strokeStyle = 'rgba(90,60,30,.13)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let c = 1; c < COLS; c++) { ctx.moveTo(c * CELL, 0); ctx.lineTo(c * CELL, H); }
  for (let r = 1; r < ROWS; r++) { ctx.moveTo(0, r * CELL); ctx.lineTo(W, r * CELL); }
  ctx.stroke();
  if (bldHover && bldHover[0] >= 0 && bldHover[1] >= 0 && bldHover[0] < COLS && bldHover[1] < ROWS) {
    const [c, r] = bldHover, col = isTankTool(bldTool) ? TYPES[bldTool].color : (BLD_TILES.find(t => t[0] === bldTool) || [])[2] || '#fff';
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(c * CELL + 2, r * CELL + 2, CELL - 4, CELL - 4);
    ctx.strokeStyle = bldTool === '.' ? '#c0392b' : col; ctx.lineWidth = 3; ctx.strokeRect(c * CELL + 2, r * CELL + 2, CELL - 4, CELL - 4);
  }
  ctx.restore();
}
function bldRenderPick() {
  const list = loadLevels();
  $('bPick').innerHTML = list.map(l => `<option value="${l.id}">${lbEsc(l.name)}</option>`).join('');
  $('bPick').value = bldLevel.id;
  if (document.activeElement !== $('bName')) $('bName').value = bldLevel.name;
}
function bldRenderCount() { const n = countTanks(bldLevel.rows); $('bCount').textContent = `${n}/${BLD_MAX_TANKS} placed`; }
function bldRenderTools() {
  $('bTools').innerHTML = BLD_TILES.map(([t, name, col]) => `<button data-t="${t}" class="${bldTool === t ? 'on' : ''}"><i style="background:${col}"></i>${name}</button>`).join('');
  $('bTanks').innerHTML = DIFFICULTY_ORDER.map(k => `<button data-t="${k}" class="${bldTool === String(k) ? 'on' : ''}" title="${TYPES[k].archetype}"><i style="background:${TYPES[k].color}"></i>${TYPES[k].name}${bldLevel.tweaks[k] ? '<em class="tw" title="Tweaked in this level">&#9998;</em>' : ''}</button>`).join('');
}
function bldRenderTweaks() {
  const k = bldTweakK, base = TYPES[k], tw = bldLevel.tweaks[k] || {};
  const val = (f, d) => f in tw ? tw[f] : base[f] === undefined ? d : base[f], cls = f => f in tw ? ' class="chg"' : '';
  $('bType').value = k;
  $('bEdit').innerHTML =
    STAT_SELECTS.map(([f, l, opts]) => `<span${cls(f)}>${l}</span><select data-f="${f}">${opts.map(o => `<option ${val(f, opts[0]) === o ? 'selected' : ''}>${o}</option>`).join('')}</select><span></span>`).join('') +
    STAT_FIELDS.map(([f, l, min, max, step]) => { const v = val(f, f === 'aimChance' || f === 'dodgeChance' ? 1 : 0); return `<span${cls(f)}>${l}</span><input type="range" data-f="${f}" min="${min}" max="${max}" step="${step}" value="${v}"><span id="bv-${f}">${v}</span>`; }).join('') +
    STAT_FLAGS.map(([f, l]) => `<span${cls(f)}>${l}</span><input type="checkbox" data-f="${f}" ${val(f, false) ? 'checked' : ''} style="justify-self:start"><span></span>`).join('');
}
function bldRenderAll() { bldRenderPick(); bldRenderCount(); bldRenderTools(); bldRenderTweaks(); }
$('bType').innerHTML = DIFFICULTY_ORDER.map(k => `<option value="${k}">${TYPES[k].name} — ${TYPES[k].archetype}</option>`).join('');
$('bType').onchange = e => { bldTweakK = e.target.value; bldRenderTweaks(); };
$('bEdit').oninput = e => {
  const el = e.target, f = el.dataset.f; if (!f) return;
  const k = bldTweakK, base = TYPES[k];
  const v = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : Number(el.value);
  const was = el.type === 'checkbox' ? !!base[f] : base[f];
  const tw = bldLevel.tweaks[k] || (bldLevel.tweaks[k] = {});
  if (v === was) delete tw[f]; else tw[f] = v;
  if (!Object.keys(tw).length) delete bldLevel.tweaks[k];
  if (el.type === 'range') $('bv-' + f).textContent = el.value;
  el.previousElementSibling.classList.toggle('chg', f in (bldLevel.tweaks[k] || {}));
  bldSave(); bldRenderTools();
};
$('bTweakReset').onclick = () => { delete bldLevel.tweaks[bldTweakK]; bldSave(); bldRenderTools(); bldRenderTweaks(); };
$('bTools').onclick = $('bTanks').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  bldTool = b.dataset.t; if (isTankTool(bldTool)) bldTweakK = bldTool;   // picking a tank also opens its tweaks
  bldRenderTools(); bldRenderTweaks();
};
$('bPick').onchange = e => { const l = levelById(e.target.value); if (!l) return; bldLevel = l; bldApply(); bldRenderAll(); };
$('bNew').onclick = () => { bldLevel = bldNewLevel(); bldApply(); bldRenderAll(); };
$('bName').oninput = e => { bldLevel.name = e.target.value.slice(0, 24); bldSave(); };
$('bName').onblur = () => { bldLevel.name = cleanLevelName(bldLevel.name); $('bName').value = bldLevel.name; bldSave(); };
$('bClear').onclick = () => {
  if (!confirm(`Clear everything off "${bldLevel.name}"? (Your start stays where it is.)`)) return;
  bldLevel.rows = bldLevel.rows.map(row => row.replace(/[^P]/g, '.')); bldApply(); bldSave(); bldRenderCount();
};
$('bDelete').onclick = () => {
  if (!confirm(`Delete "${bldLevel.name}"? This can't be undone.`)) return;
  const list = loadLevels().filter(l => l.id !== bldLevel.id); saveLevels(list);
  bldLevel = list[list.length - 1] || bldNewLevel(); bldApply(); bldRenderAll();
};
$('bTest').onclick = () => { bldSave(); customLevel = cleanLevel(bldLevel); begin('custom'); };
$('bHost').onclick = () => { bldSave(); bldHostPick = bldLevel.id; bldExit(); $('title').classList.add('hidden'); mpShowScreen('mpMenu', '', false); };
$('bExit').onclick = bldExit;
$('buildBtn').onclick = () => { audio(); bldOpen(); };

// Multiplayer lobby: the host picks campaign/random arenas or one of their built levels
function mpRenderLevelPick() {
  const sel = $('lbLevel'); if (!sel || mp.role !== 'host') return;
  const list = loadLevels(), key = mp.mode + '|' + list.map(l => l.id + l.name).join('|');
  if (sel.dataset.key !== key) {
    sel.dataset.key = key;
    sel.innerHTML = `<option value="">${mp.mode === 'coop' ? 'Campaign missions' : 'Random arenas'}</option>` + list.map(l => `<option value="${l.id}">${lbEsc(l.name)}</option>`).join('');
  }
  sel.value = mp.customLevel ? mp.customLevel.id : '';
}
$('lbLevel').onchange = e => { if (mp.role !== 'host') return; mp.customLevel = e.target.value ? levelById(e.target.value) : null; mpBroadcastLobby(); mpRenderLobby(); };
