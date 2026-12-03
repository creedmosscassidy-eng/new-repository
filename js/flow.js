'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Game flow ----------
const $ = id => document.getElementById(id);
// modes: normal | dev | lab (Music Lab: enemies frozen) | tanklab (Tank Lab: enemies live, Tank debug open)
let lastMode = 'normal';
function begin(mode, startMission = 1) {
  lastMode = mode;
  labMode = mode === 'lab' || mode === 'tanklab'; labKind = mode === 'tanklab' ? 'tank' : 'music';
  shelfMode = mode === 'shelf'; if (!shelfMode) shelfRows = null;
  selectMode = mode === 'select' || shelfMode; customMode = mode === 'custom' && !!customLevel;
  applyLevelTweaks(customMode ? customLevel.tweaks : null); bldClose();
  freezeAI = mode === 'lab'; godMode = labMode;
  mission = startMission; lives = 3; score = 0; gameStarted = true; setPaused(false); runKills = {}; runDeaths = 0; runShots = runMines = 0; bestAtStart = best; lbClose();
  ['title', 'over', 'levelSel', 'brief'].forEach(id => $(id).classList.add('hidden')); $('menuBtn').classList.remove('hidden'); audio();
  loadMission(startMission, true);
  if (needsBrief()) showBrief();
  if (mode === 'lab') showDebug(true);
  if (mode === 'tanklab') showTankDebug(true);
  syncDebugToggles();
}
function startGame() { begin('normal'); }
$('startBtn').onclick = startGame; $('labBtn').onclick = () => begin('lab'); $('tankLabBtn').onclick = () => begin('tanklab');
$('againBtn').onclick = () => begin(lastMode);
// Back to the title screen from anywhere (abandons the current run)
function returnToMenu() {
  if (customMode) { bldBackFromTest(); return; }   // a test run goes back to the builder
  TankMusic.stop(0.5); applyLevelTweaks(null);
  setPaused(false);
  labMode = selectMode = shelfMode = false; freezeAI = godMode = false; gameStarted = false; lbClose();
  loadMission(1, true); state = 'title';        // mission 1 as the title backdrop
  showDebug(false); showTankDebug(false);
  ['over', 'levelSel', 'brief'].forEach(id => $(id).classList.add('hidden')); $('title').classList.remove('hidden'); $('menuBtn').classList.add('hidden');
}

// ---------- Level select ----------
const levelInfoCache = new Map();
function levelInfo(n) {   // which enemy types a mission has, and whether a new type debuts there
  if (!levelInfoCache.has(n)) {
    const def = missionDef(n), types = [...new Set(def.enemies.map(e => e.type))].sort((a, b) => TYPES[a].unlock - TYPES[b].unlock);
    levelInfoCache.set(n, { types, count: def.enemies.length, debut: types.find(k => TYPES[k].boss && TYPES[k].unlock === n) ?? DIFFICULTY_ORDER.find(k => TYPES[k].unlock === n) });   // a boss mission names its boss
  }
  return levelInfoCache.get(n);
}
const clearedLevels = () => { try { return new Set(JSON.parse(store.get('mt_cleared') || '[]')); } catch (e) { return new Set(); } };
function markCleared(n) { const s = clearedLevels(); s.add(n); store.set('mt_cleared', JSON.stringify([...s])); }
function showLevelSelect() {
  const grid = $('lvlGrid'), done = clearedLevels(); grid.innerHTML = '';
  for (let n = 1; n <= LEVEL_SELECT_COUNT; n++) {
    const info = levelInfo(n), b = document.createElement('button');
    b.title = `Mission ${n}: ${info.count} enemy tank${info.count === 1 ? '' : 's'} (${info.types.map(k => TYPES[k].name).join(', ')})`;
    const num = document.createElement('span'); num.className = 'num'; num.textContent = n;
    const dots = document.createElement('span'); dots.className = 'dots';
    for (const k of info.types) { const i = document.createElement('i'); i.style.background = TYPES[k].color; dots.append(i); }
    b.append(num, dots);
    if (info.debut) { const nw = document.createElement('span'); nw.className = 'new'; nw.textContent = 'New: ' + TYPES[info.debut].name; b.append(nw); }
    if (done.has(n)) { const d = document.createElement('span'); d.className = 'done'; d.textContent = '✓'; b.append(d); }
    b.onclick = () => begin('select', n);
    grid.append(b);
  }
  ['title', 'over'].forEach(id => $(id).classList.add('hidden')); $('levelSel').classList.remove('hidden'); $('menuBtn').classList.add('hidden');
}
$('lvlBtn').onclick = () => { audio(); showLevelSelect(); };
$('lvlBack').onclick = () => { $('levelSel').classList.add('hidden'); $('title').classList.remove('hidden'); };
// a practice mission was cleared: tick it off and go back to the grid
function levelSelectDone() {
  markCleared(mission); TankMusic.stop(0.5);
  selectMode = false; gameStarted = false; state = 'title';
  showLevelSelect();
}
$('menuBtn').onclick = returnToMenu;
$('overMenuBtn').onclick = returnToMenu;
// ---------- Mission briefing: a card between missions, then a short frozen look at the whole board ----------
const BRIEF_S = 5;   // the briefing card moves on by itself after this long (any Start input skips it)
let briefEnd = 0;    // real-clock deadline, so a slow device can't stretch the 5 seconds
const PREVIEW_S = 1.5, ROCKET_WINDUP = 0.3, PHANTOM_SHIMMER_R = 120;
const TANK_TIPS = {
  1: 'Stays put and fires slowly. A good one to practise bank shots on.',
  2: 'Moves between cover and banks its shots off walls.',
  3: 'Fires fast rockets that don\'t bounce. Watch for the glowing barrel, then get out of the line.',
  4: 'Darts about laying mines to block your routes. Mines blast through blocks.',
  5: 'Charges in firing bursts of shots, and sidesteps most of yours.',
  8: 'A turret that fires rockets that bounce twice. Stay out of its sight lines.',
  9: 'Fast and aggressive, and shoots your bullets out of the air. Try mines or bank shots.',
  C: 'Fires heavy cannonballs that don\'t bounce and plough through your shots. Only mines and Kamikaze blasts stop them, so dodge.',
  D: 'The boss: ten cannons on a turning ring. It alternates a spin that revs up and winds down, firing spirals, with a steady turn firing in alternating lanes, reversing direction in between. Takes 25 hits (a mine counts as 3), and starts over if you lose a tank.',
  T: 'Harmless, but its beam halves your speed for 3 seconds at a time, and it leaves a slowing patch where it dies. Shoot it before it gets close.',
  K: 'Can\'t shoot: it chases you down and explodes like a mine, even when it\'s shot. Hit it from a distance or mine its path.',
  R: 'Shows a blinking line for 1 second, then fires a beam across the whole board, straight through walls. Step out of the line!',
  6: 'Invisible once the fight starts. Watch for its tracks, shots and mines, and a shimmer up close.',
  7: 'The elite hunter: fast, accurate rockets and mines. Keep moving.',
};
const needsBrief = () => gameStarted && !labMode && !customMode;
function missionType(types, count, debut) {   // a one-word flavour for the briefing card
  if (types.some(k => TYPES[k].boss)) return 'Boss fight';
  if (debut) return 'New enemy';
  if (types.some(k => TYPES[k].stealth)) return 'Ghost hunt';
  if (types.every(k => !TYPES[k].speed)) return 'Turret nest';
  if (count >= 7) return 'Swarm';
  if (types.some(k => TYPES[k].mines)) return 'Minefield';
  return 'Skirmish';
}
function showBrief() {
  state = 'brief'; briefEnd = performance.now() + BRIEF_S * 1000; briefCountdown();
  const counts = {}; for (const s of spawnList) if (!s.dead) counts[s.type] = (counts[s.type] || 0) + 1;
  if (bossIntroPending) { for (const k in counts) delete counts[k]; counts[1] = 1; }   // the boss is a surprise: the briefing shows the Sentry it lands on
  const types = DIFFICULTY_ORDER.filter(k => counts[k]), total = Object.values(counts).reduce((a, b) => a + b, 0);
  const debut = mission === 1 || bossIntroPending ? null : DIFFICULTY_ORDER.find(k => TYPES[k].unlock === mission);   // (no hint of the boss either)   // mission 1's tank isn't "new"
  $('briefKicker').textContent = shelfMode ? 'Shelved mission' : selectMode ? 'Practice' : 'Campaign';
  $('briefTitle').textContent = `Mission ${mission}`;
  $('briefType').textContent = missionType(types, total, debut);
  $('briefSub').textContent = `${total} enemy tank${total === 1 ? '' : 's'}  ·  ` +
    (selectMode ? 'dying just retries' : `${Math.max(0, lives)} spare tank${lives === 1 ? '' : 's'}`);
  const list = $('briefList'); list.innerHTML = '';
  for (const k of types) {
    const t = TYPES[k], li = document.createElement('li'), chip = document.createElement('i'), nm = document.createElement('span'), tip = document.createElement('span');
    chip.style.background = t.color; nm.className = 'nm'; tip.className = 'tip';
    nm.textContent = `${t.name} ×${counts[k]}`;
    const arch = document.createElement('small'); arch.textContent = t.archetype; nm.append(arch);
    if (String(k) === String(debut)) { li.className = 'new'; const n = document.createElement('em'); n.textContent = 'NEW'; nm.append(n); }
    tip.textContent = TANK_TIPS[k] || '';
    li.append(chip, nm, tip); list.append(li);
  }
  $('briefKeys').textContent = isTouch ? 'Tap Start when you\'re ready, or wait for the bar' : 'Enter or Space to start, or wait for the bar';
  $('brief').classList.remove('hidden');
  setTimeout(() => { try { $('briefGo').focus({ preventScroll: true }); } catch (e) {} }, 0);
}
const briefLeft = () => (briefEnd - performance.now()) / 1000;
// a shrinking bar under the button (kept off the button so nobody thinks they must wait for it)
function briefCountdown() { $('briefBarFill').style.transform = `scaleX(${clamp(briefLeft() / BRIEF_S, 0, 1)})`; }
function beginFight() {   // briefing -> frozen preview of the board -> fight
  if (state !== 'brief') return;
  $('brief').classList.add('hidden'); $('briefGo').blur(); audio();
  state = 'intro'; stateT = PREVIEW_S; wantFire = wantMine = false;
  if (bossIntroPending) { bossIntroPending = false; state = 'bossIntro'; stateT = 0; }   // the boss arrives first
}
$('briefGo').onclick = beginFight;
// small "Get ready" pill on the top rim during the frozen preview (the board itself stays clear)
function drawGetReady(k = clamp(stateT / PREVIEW_S, 0, 1)) {   // k: how full the bar is (it drains to 0)
  const w = 170, h = 34, x = CW / 2 - w / 2, y = 12;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; rr(ctx, x + 2, y + 4, w, h, 17); ctx.fill();
  ctx.fillStyle = '#fff4df'; rr(ctx, x, y, w, h, 17); ctx.fill();
  ctx.fillStyle = '#c0392b'; rr(ctx, x + 12, y + h - 7, (w - 24) * k, 3, 1.5); ctx.fill();
  ctx.fillStyle = '#7d241a'; ctx.font = `700 17px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('Get ready…', CW / 2, y + 21);
}

// ---------- Game over stats ----------
function fillOverStats(cleared) {
  const el = $('overStats'); el.innerHTML = '';
  const stat = (label, v) => { const s = document.createElement('span'); s.textContent = label + ' '; const b = document.createElement('b'); b.textContent = v; s.append(b); el.append(s); };
  const total = Object.values(runKills).reduce((a, b) => a + b, 0);
  stat('Missions cleared', Math.max(0, cleared)); stat('Tanks destroyed', total); stat('Shots fired', runShots); stat('Mines laid', runMines); stat('Tanks lost', runDeaths);
  const kills = document.createElement('div'); kills.className = 'kills';
  for (const k of DIFFICULTY_ORDER) { const t = TYPES[k], n = runKills[t.name]; if (!n) continue; const s = document.createElement('span'), i = document.createElement('i'); i.style.background = t.color; s.append(i, `${t.name} ×${n}`); kills.append(s); }
  if (kills.childElementCount) el.append(kills);
}

// ---------- Sound effects volume (title screen; the music volume sliders are set up with the full-screen buttons) ----------
const sfxSliders = [...document.querySelectorAll('.sfxVol input')];   // under the board and in the pause menu, kept in sync
for (const s of sfxSliders) {
  s.value = Math.round(sfxVol * 100);
  s.oninput = e => { sfxVol = e.target.value / 100; store.set('mt_sfx', String(sfxVol)); if (sfxNode) sfxNode.gain.value = sfxVol; for (const o of sfxSliders) if (o !== e.target) o.value = e.target.value; };
  s.onchange = e => { beep(660, 0.1, 'square', 0.04); e.target.blur(); };
}   // a sample so you can hear the new level; blur so the arrow keys drive again
