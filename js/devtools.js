'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Pause + music debug panel ----------
// menu = false pauses without the pause menu (e.g. while the leaderboard is open over the game)
function setPaused(v, menu = true) {
  paused = v; Game.emit(v ? 'paused' : 'resumed');
  $('pauseMenu').classList.toggle('hidden', !(v && menu && !mp.active));
  if (v && menu && !mp.active) { pauseLook(false); $('pauseQuit').textContent = customMode ? 'Back to builder' : 'Main menu'; $('pauseHint').textContent = isTouch ? '' : `${keyList('pause')} to continue`; ctlShow(false); }
}
// Settings: the same card opened from the title screen, with only the volume sliders and Controls
let settingsOpen = false;
function pauseLook(settings) {
  $('pauseTitle').textContent = settings ? 'SETTINGS' : 'PAUSED';
  for (const id of ['pauseGo', 'pauseQuit']) $(id).classList.toggle('hidden', settings);
  $('pauseClose').classList.toggle('hidden', !settings);
}
function showSettings(on) {
  settingsOpen = on; pauseLook(on); ctlShow(false);
  $('pauseMenu').classList.toggle('hidden', !on);
  $('pauseHint').textContent = isTouch ? '' : `${keyList('pause')} to close`;
}
const titleShowing = () => state === 'title' && !$('title').classList.contains('hidden');
$('setBtn').onclick = e => { e.currentTarget.blur(); showSettings(true); };
$('pauseClose').onclick = () => showSettings(false);
$('pauseGo').onclick = () => setPaused(false);
$('pauseQuit').onclick = () => returnToMenu();
const DEBUG_ORDER = Object.keys(TYPES).sort((a, b) => Object.keys(TankMusic.ROLES).indexOf(TYPES[a].music) - Object.keys(TankMusic.ROLES).indexOf(TYPES[b].music));
$('mTable').innerHTML = DEBUG_ORDER.map(k => { const t = TYPES[k]; return `<tr><td><i style="background:${t.color}"></i></td><td>${t.name}</td><td class="r">${TankMusic.ROLES[t.music].label} &middot; ${TankMusic.ROLES[t.music].layers.map(l => TankMusic.LAYERS[l].label).join(', ')}</td><td class="n" id="mc${k}">0</td><td class="b"><button data-a="+" data-k="${k}" title="Spawn ${t.name}">+</button> <button data-a="-" data-k="${k}" title="Destroy a ${t.name}">&minus;</button></td></tr>`; }).join('');
$('mTable').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === '+') debugSpawn(b.dataset.k); else debugDestroy(b.dataset.k); };
$('mFreeze').onchange = e => { freezeAI = e.target.checked; };
$('mGod').onchange = e => { godMode = e.target.checked; };
$('mClose').onclick = () => showDebug(false);
function syncDebugToggles() { $('mFreeze').checked = $('tFreeze').checked = freezeAI; $('mGod').checked = $('tGod').checked = godMode; $('tStealth').checked = showStealth; $('tOverlay').checked = aiOverlay; }
$('mFreeze').addEventListener('change', syncDebugToggles); $('mGod').addEventListener('change', syncDebugToggles);

// ---------- Tank debug panel ----------
$('tSpawn').innerHTML = DIFFICULTY_ORDER.map(k => `<button data-k="${k}" style="--c:${TYPES[k].color}" title="${TYPES[k].archetype} (${TYPES[k].unlock > CAMPAIGN_LENGTH ? 'not in the campaign yet' : 'mission ' + TYPES[k].unlock + '+'})">${TYPES[k].name}</button>`).join('') + '<button id="tClear" style="--c:#c0392b">Destroy all</button>';
$('tSpawn').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'tClear') tanks.filter(t => t.alive && !t.isPlayer).forEach(killTank); else debugSpawn(b.dataset.k); };
$('tFreeze').onchange = e => { freezeAI = e.target.checked; syncDebugToggles(); };
$('tGod').onchange = e => { godMode = e.target.checked; syncDebugToggles(); };
$('tStealth').onchange = e => { showStealth = e.target.checked; };
$('tOverlay').onchange = e => { aiOverlay = e.target.checked; };
$('tClose').onclick = () => showTankDebug(false);
function showTankDebug(force) { const el = $('tdbg'), show = force === undefined ? el.classList.contains('hidden') : force; el.classList.toggle('hidden', !show); if (show) { syncDebugToggles(); renderTankDebug(); } }
const cellLabel = p => p ? `(${Math.floor(p.x / CELL)}, ${Math.floor(p.y / CELL)})` : '—';
function specialStatus(t) {
  const c = t.cfg, s = [];
  if (c.stealth) s.push(state === 'play' ? 'invisible' : 'visible (intro)');
  if (c.intercept) s.push((t.interceptCd || 0) > 0 ? `intercept in ${t.interceptCd.toFixed(1)}s` : 'intercept ready');
  return s.join(', ') || '—';
}
function renderTankDebug() {
  if ($('tdbg').classList.contains('hidden')) return;
  const live = tanks.filter(t => t.alive && !t.isPlayer);
  $('tList').innerHTML = live.length ? `<table><tr><th>Tank</th><th>Speed</th><th>Weapon</th><th>Shots</th><th>Mines left</th><th>Behaviour</th><th>Target</th><th>Special</th></tr>` + live.map(t => {
    const c = t.cfg;
    return `<tr><td><i style="background:${c.color}"></i><b>${c.name}</b><br><span class="muted">${c.archetype}</span></td><td>${c.speed}</td>`
      + `<td>${c.weapon}<br><span class="muted">${c.bounces} bounce${c.bounces === 1 ? '' : 's'}, ${c.bulletSpeed}px/s</span></td>`
      + `<td>${ownBullets(t)}/${c.maxBullets}</td><td>${c.mines ? `${c.mines - ownMines(t)}/${c.mines}` : '—'}</td>`
      + `<td>${t.behavior || (state === 'play' ? 'waiting' : 'mission not started')}</td>`
      + `<td>move ${cellLabel(t.target)}<br><span class="muted">aim ${cellLabel(t.aim !== null ? t.aimPoint : null)}</span></td><td>${specialStatus(t)}</td></tr>`;
  }).join('') + '</table>' : '<span class="muted">None. Use the buttons above to spawn some.</span>';
}
setInterval(renderTankDebug, 250);

const STAT_FIELDS = [
  ['speed', 'Move speed', 0, 250, 5], ['turnRate', 'Hull turn speed', 1, 10, 0.5], ['rethink', 'Route rethink (s)', 0.3, 6, 0.1],
  ['bulletSpeed', 'Projectile speed', 60, 600, 10], ['bounces', 'Wall bounces', 0, 4, 1], ['maxBullets', 'Max shots on screen', 1, 8, 1],
  ['fireRate', 'Seconds between shots', 0.1, 5, 0.05], ['burst', 'Quick follow-up chance', 0, 1, 0.05],
  ['mines', 'Max mines', 0, 6, 1], ['mineCooldown', 'Mine cooldown (s)', 0.5, 10, 0.5],
  ['turret', 'Turret speed', 0.2, 6, 0.1], ['aim', 'Re-aim every (s)', 0.1, 2, 0.05], ['aimChance', 'Attention (0–1)', 0, 1, 0.05],
  ['rays', 'Bank-shot search rays', 0, 96, 4], ['spread', 'Inaccuracy (rad)', 0, 0.5, 0.005],
  ['dodgeChance', 'Shots noticed (0–1)', 0, 1, 0.05],
];
const STAT_SELECTS = [['weapon', 'Weapon', ['bullet', 'rocket', 'rail', 'taser', 'cannons', 'none']], ['move', 'Movement', ['none', 'patrol', 'defensive', 'keepaway', 'wander', 'aggressive', 'hunter', 'charge']], ['mineStyle', 'Mine tactic', ['random', 'strategic', 'pressure']]];
const STAT_FLAGS = [['lead', 'Predictive aim'], ['dodge', 'Dodges shots'], ['smart', 'Avoids your mines'], ['stealth', 'Invisible'], ['intercept', 'Shoots your bullets'], ['kamikaze', 'Explodes when it reaches you']];
$('tType').innerHTML = DIFFICULTY_ORDER.map(k => `<option value="${k}">${TYPES[k].name} — ${TYPES[k].archetype}</option>`).join('');
let editK = DIFFICULTY_ORDER[0];
function buildEditor() {
  const c = TYPES[editK], val = (f, d) => c[f] === undefined ? d : c[f];
  $('tEdit').innerHTML =
    STAT_SELECTS.map(([f, l, opts]) => `<span>${l}</span><select data-f="${f}">${opts.map(o => `<option ${val(f, opts[0]) === o ? 'selected' : ''}>${o}</option>`).join('')}</select><span></span>`).join('') +
    STAT_FIELDS.map(([f, l, min, max, step]) => { const v = val(f, f === 'aimChance' || f === 'dodgeChance' ? 1 : 0); return `<span>${l}</span><input type="range" data-f="${f}" min="${min}" max="${max}" step="${step}" value="${v}"><span id="tv-${f}">${v}</span>`; }).join('') +
    STAT_FLAGS.map(([f, l]) => `<span>${l}</span><input type="checkbox" data-f="${f}" ${c[f] ? 'checked' : ''} style="justify-self:start"><span></span>`).join('');
}
$('tType').onchange = e => { editK = e.target.value; buildEditor(); };
$('tEdit').oninput = e => {
  const el = e.target, f = el.dataset.f; if (!f) return;
  const c = TYPES[editK];
  if (el.type === 'checkbox') c[f] = el.checked;
  else if (el.tagName === 'SELECT') c[f] = el.value;
  else { c[f] = Number(el.value); $('tv-' + f).textContent = el.value; }
  if (f === 'weapon') c.rocket = c.weapon === 'rocket';
};
$('tReset').onclick = () => { const d = JSON.parse(JSON.stringify(TYPE_DEFAULTS[editK])); for (const k in TYPES[editK]) if (k !== 'music' && !(k in d)) delete TYPES[editK][k]; Object.assign(TYPES[editK], d); buildEditor(); };
buildEditor();
function showDebug(force) { const el = $('mdbg'), show = force === undefined ? el.classList.contains('hidden') : force; el.classList.toggle('hidden', !show); renderDebug(); }
function renderDebug() {
  if ($('mdbg').classList.contains('hidden')) return;
  const r = TankMusic.current;
  $('mTotal').innerHTML = `Living enemies: <b>${r.total}</b>`;
  for (const k of DEBUG_ORDER) $('mc' + k).textContent = tanks.filter(t => t.alive && !t.isPlayer && t.cfg === TYPES[k]).length;
  $('mLayers').innerHTML = [...r.layers].map(id => `<span>${TankMusic.LAYERS[id].label}</span>`).join('');
  $('mArr').textContent = r.arrangement;
  $('mConds').innerHTML = r.conditions.length ? r.conditions.map(c => `<li>${c}</li>`).join('') : '<li>None</li>';
  $('mClock').textContent = `${TankMusic.BPM} BPM · 4/4 · ${TankMusic.playing ? (paused ? 'paused' : 'playing') : 'stopped'}`;
}
TankMusic.director.onChange(renderDebug);
setInterval(renderDebug, 400);
function debugSpawn(k) {
  if (!gameStarted || !player || !(state === 'play' || state === 'intro')) return;
  const free = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c] === 0) {
    const x = c * CELL + 20, y = r * CELL + 20;
    if (Math.hypot(x - player.x, y - player.y) > 140 && !tanks.some(t => t.alive && Math.hypot(t.x - x, t.y - y) < 45)) free.push([x, y]);
  }
  if (!free.length) return;
  const [x, y] = free[Math.floor(rand() * free.length)];
  const s = { type: typeKey(k), x, y, dead: false }; spawnList.push(s);
  const t = makeTank(x, y, TYPES[k], false, s); t.reveal = 1; tanks.push(t);
  puff(x, y, 14, '#fff4d0', 80, 0.5, 5, { z: 10, grow: 10 }); beep(500, 0.08, 'triangle', 0.04, 900);
  Game.emit('tankSpawned', t);
}
function debugDestroy(k) { const t = tanks.find(t => t.alive && !t.isPlayer && t.cfg === TYPES[k]); if (t) killTank(t); }


// ---------- Dev console: ` (or tap the version number 5 times) opens it; a code unlocks the dev tools ----------
// Only a hash of the unlock code is kept here, so reading the page doesn't give it away. To change the code,
// open the console, unlock, type "hash <new code>", and paste the result into DEV_CODE_HASH.
const DEV_CODE_HASH = '2f3dr7krm7j';
function devHash(str) {   // small non-cryptographic hash (good enough to keep a casual reader from seeing the code)
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of str.trim().toUpperCase()) { const c = ch.charCodeAt(0); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
let devUnlocked = false;
function setDevUnlocked(v) {
  devUnlocked = v; document.body.classList.toggle('devOn', v);   // not saved: every visit starts with the dev tools closed
  if (!v) {
    showDebug(false); showTankDebug(false); $('cDev').open = false;
    const ua = $('cUnlockAll'); if (ua.checked) { ua.checked = false; ua.onchange({ target: ua }); }   // test-only cosmetics come off with the dev tools
  }
}
setDevUnlocked(false); try { localStorage.removeItem('mt_dev'); } catch (e) {}   // drop the old saved unlock from v1.22-1.26
function dcLog(text, cls) {
  const log = $('dcLog'), d = document.createElement('div'); d.textContent = text; if (cls) d.className = cls;
  log.append(d); while (log.childElementCount > 40) log.firstChild.remove(); log.scrollTop = log.scrollHeight;
}
function devConsole(show) {
  const el = $('devCon'); show = show === undefined ? el.classList.contains('hidden') : show;
  el.classList.toggle('hidden', !show);
  if (show) {
    if (!mp.active && state === 'play' && !paused) setPaused(true);   // don't get shot while typing
    if (!$('dcLog').childElementCount) dcLog(devUnlocked ? 'Dev tools are unlocked. Type "help" for commands.' : 'Enter a code.');
    setTimeout(() => $('dcIn').focus(), 0);
  } else $('dcIn').blur();
}
const DEV_COMMANDS = {
  help: () => dcLog('help · lock · god · skip · mission <n> · shelf [n] · boss [name value] · whistle · lives <n> · ghosts · music · tanks · hash <text>'),
  whistle: () => { audio(); prepWhistle(); setTimeout(trainWhistle, whistleBuf ? 0 : 300); dcLog('Playing the train whistle.', 'ok'); },
  boss: (k, v) => {   // tune the boss fight live (lasts until you reload; to keep a change, edit BOSS in index.html)
    if (k === undefined) return dcLog('Boss settings: ' + Object.entries(BOSS).map(([n, x]) => `${n} ${Array.isArray(x) ? x.join(',') : x}`).join(' · ') + '. Type "boss <name> <value>" to change one.');
    if (!(k in BOSS)) return dcLog(`No boss setting "${k}". Type "boss" for the list.`, 'err');
    if (Array.isArray(BOSS[k])) { const list = String(v || '').split(',').filter(x => x === 'rev' || x === 'steady'); if (!list.length) return dcLog(`Usage: boss ${k} rev,steady (attacks: rev, steady)`, 'err'); BOSS[k] = list; }
    else { const n = +v; if (!isFinite(n) || n < 0) return dcLog(`Usage: boss ${k} <number>`, 'err'); BOSS[k] = n; }
    dcLog(`boss ${k} = ${BOSS[k]}`, 'ok');
  },
  shelf: n => {
    if (n === undefined) return dcLog('Shelved missions: ' + SHELVED_LEVELS.map(l => l.was).join(', ') + '. Type "shelf <number>" to play one.');
    const l = SHELVED_LEVELS.find(l => l.was === Math.floor(+n)); if (!l) return dcLog('No shelved mission ' + n + '. Type "shelf" for the list.', 'err');
    if (mp.active) return dcLog('Not during multiplayer.', 'err');
    devConsole(false); shelfRows = l.rows; begin('shelf', l.was);
  },
  lock: () => { setDevUnlocked(false); dcLog('Dev tools hidden again. Enter the code to unlock.', 'ok'); },
  god: () => { godMode = !godMode; syncDebugToggles(); dcLog(`Invincible: ${godMode ? 'on' : 'off'}`, 'ok'); },
  skip: () => {
    if (!gameStarted || mp.active || !['play', 'intro', 'brief'].includes(state)) return dcLog('Start a mission first.', 'err');
    if (state === 'brief') beginFight();
    state = 'play'; for (const t of tanks) if (t.alive && !t.isPlayer) killTank(t, player); dcLog('Mission skipped.', 'ok');
  },
  mission: n => { n = Math.floor(+n); if (!(n >= 1 && n <= CAMPAIGN_LENGTH)) return dcLog(`Usage: mission <1-${CAMPAIGN_LENGTH}> (later ones are shelved: see "shelf")`, 'err'); if (mp.active) return dcLog('Not during multiplayer.', 'err'); devConsole(false); begin('normal', n); },
  lives: n => { n = Math.floor(+n); if (!(n >= 0 && n <= 99)) return dcLog('Usage: lives <0-99>', 'err'); lives = n; dcLog(`Spare tanks: ${n}`, 'ok'); },
  ghosts: () => { showStealth = !showStealth; syncDebugToggles(); dcLog(`Show invisible tanks: ${showStealth ? 'on' : 'off'}`, 'ok'); },
  music: () => { showDebug(); dcLog('Toggled the music debug panel (F2).', 'ok'); },
  tanks: () => { showTankDebug(); dcLog('Toggled the tank debug panel (F3).', 'ok'); },
  hash: (...w) => dcLog(w.length ? devHash(w.join(' ')) : 'Usage: hash <text>', w.length ? 'ok' : 'err'),
};
function devRun(line) {
  line = line.trim(); if (!line) return;
  dcLog('> ' + line);
  if (!devUnlocked) {
    if (devHash(line) === DEV_CODE_HASH) { setDevUnlocked(true); dcLog('Code accepted: dev tools unlocked. Type "help" for commands.', 'ok'); }
    else dcLog('Unknown code.', 'err');
    return;
  }
  if (devHash(line) === DEV_CODE_HASH) { setDevUnlocked(false); return dcLog('Code entered again: dev tools closed.', 'ok'); }
  const [cmd, ...args] = line.split(/\s+/), f = DEV_COMMANDS[cmd.toLowerCase()];
  if (f) f(...args); else dcLog(`Unknown command "${cmd}". Type "help".`, 'err');
}
$('dcIn').addEventListener('keydown', e => {
  if (e.key === 'Enter') { devRun(e.target.value); e.target.value = ''; }
  else if (e.key === 'Escape' || e.key === '`') { e.preventDefault(); devConsole(false); }
  e.stopPropagation();
});
$('dcClose').onclick = () => devConsole(false);
let verTaps = 0, verTapT = 0;   // phones have no ` key: tap the version number 5 times
$('versionTag').addEventListener('click', () => { const now = performance.now(); verTaps = now - verTapT < 1500 ? verTaps + 1 : 1; verTapT = now; if (verTaps >= 5) { verTaps = 0; devConsole(true); } });

