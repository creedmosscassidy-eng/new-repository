'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Input ----------
const keys = {}; let mouse = { x: W / 2, y: H / 2 }, wantFire = false, wantMine = false;
// Key bindings: two keys per action (a main one and a spare), changed in Pause > Controls and saved on this device.
// Keys are e.key in lower case ('w', 'arrowup', ' ' for Space). '' is an empty slot.
const BIND_ACTIONS = [['up', 'Drive up', 'w', 'arrowup'], ['down', 'Drive down', 's', 'arrowdown'], ['left', 'Drive left', 'a', 'arrowleft'],
  ['right', 'Drive right', 'd', 'arrowright'], ['mine', 'Drop mine', ' ', ''], ['pause', 'Pause', 'p', 'escape'], ['mute', 'Mute music', 'm', ''], ['full', 'Full screen', 'f', '']];
const BIND_RESERVED = new Set(['`', 'q', 'enter', 'tab', 'f2', 'f3', 'f4', 'escape', 'backspace', 'delete']);   // fixed keys (dev console, quit, debug panels...) and the ones the Controls screen uses
const bindDefaults = () => Object.fromEntries(BIND_ACTIONS.map(([a, , k1, k2]) => [a, [k1, k2]]));
let binds = bindDefaults();
try { const saved = JSON.parse(store.get('mt_keys') || 'null'); if (saved) for (const a in binds) if (Array.isArray(saved[a]) && saved[a].length === 2) binds[a] = saved[a].map(String); } catch (e) {}
const bound = (act, k) => !!k && binds[act].includes(k);
const held = act => binds[act].some(k => k && keys[k]);
const keyName = k => k === ' ' ? 'Space' : k === 'escape' ? 'Esc' : k.startsWith('arrow') ? { arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→' }[k] : k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1);
let rebinding = null;   // [action, slot] while the Controls screen waits for a key
addEventListener('keydown', e => {
  const tg = e.target;   // typing a name or code: let the box have the keys (checkboxes and sliders don't count)
  if (tg && (/^(SELECT|TEXTAREA)$/.test(tg.tagName) || (tg.tagName === 'INPUT' && !/^(checkbox|radio|range|button)$/.test(tg.type)))) return;
  const k = e.key.toLowerCase();
  if (rebinding) { e.preventDefault(); ctlKey(k); return; }
  if (k === '`') { e.preventDefault(); devConsole(); return; }
  if (state === 'brief' && (k === 'enter' || k === ' ')) { e.preventDefault(); if (!e.repeat) beginFight(); return; }
  keys[k] = true;
  if (k === 'f4') { e.preventDefault(); mpShowNetDebug(); }
  if (k === ' ' || k.startsWith('arrow') || ['up', 'down', 'left', 'right', 'mine'].some(a => bound(a, k))) e.preventDefault();   // no page scrolling
  if (bound('mine', k) && !e.repeat) wantMine = true;
  if (bound('pause', k) && !$('ctlPanel').classList.contains('hidden')) { ctlShow(false); return; }   // pause key on the Controls screen: back to the pause menu
  if (bound('pause', k)) {
    if (mp.active) { if (mp.role === 'host') mpSetPaused(!mp.paused); }   // only the host can pause a multiplayer game
    else if (state === 'play' || state === 'intro') setPaused(!paused);
  }
  if (bound('mute', k)) { muted = !muted; TankMusic.setMuted(muted); }
  if (bound('full', k) && !e.repeat) toggleFullscreen();
  if (k === 'f2' && devUnlocked) { e.preventDefault(); showDebug(); }
  if (k === 'f3' && devUnlocked) { e.preventDefault(); showTankDebug(); }
  // Q is right next to W and A, so it only quits from the pause screen (or a Level Builder test run)
  if (k === 'q' && !mp.active && gameStarted) { if (customMode && !paused) returnToMenu(); else if (state === 'play' || state === 'intro') setPaused(!paused); }   // Q: same pause menu as P/Esc
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
// leaving the window/tab pauses: single-player, or a multiplayer game you're hosting (for everyone)
function autoPause() { for (const k in keys) keys[k] = false; if (mp.active) mpSetPaused(true); else if (state === 'play') setPaused(true); }
addEventListener('blur', autoPause);
document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
function toWorld(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * CW - OX, y: (e.clientY - r.top) / r.height * CH - OY }; }
cv.addEventListener('mousemove', e => { mouse = toWorld(e); });
cv.addEventListener('mousedown', e => {
  if (state === 'build') return;                   // the builder paints with pointer events instead
  mouse = toWorld(e); audio();
  if (paused) { setPaused(false); return; }
  if (mp.active && mp.paused) { if (mp.role === 'host') mpSetPaused(false); return; }
  if (e.button === 2) wantMine = true; else if (e.button === 0) wantFire = true;
});
cv.addEventListener('contextmenu', e => e.preventDefault());

// ---------- Touch controls: joystick to drive, tap the board to aim + fire, Mine and Pause buttons ----------
const isTouch = (() => { try { return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; } catch (e) { return false; } })();
let touchMove = { x: 0, y: 0 }, joyId = null, touchShown = false, portraitHinted = false;
const joyEl = document.getElementById('joy'), joyKnob = document.getElementById('joyKnob'), joyZone = document.getElementById('joyZone'), touchPanel = document.getElementById('touchPanel');
const setKnob = (dx, dy) => { joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; };
const hideTouchHint = () => { const h = document.getElementById('touchHint'); if (h) h.style.opacity = '0'; };
let joyCx = 0, joyCy = 0;   // where the stick is centred for the current touch
function joyUpdate(e) {
  const max = joyEl.offsetWidth * 0.38;
  let dx = e.clientX - joyCx, dy = e.clientY - joyCy;
  const d = Math.hypot(dx, dy); if (d > max) { dx *= max / d; dy *= max / d; }
  setKnob(dx, dy);
  touchMove = Math.hypot(dx, dy) / max < 0.18 ? { x: 0, y: 0 } : { x: dx / max, y: dy / max };   // small dead zone
}
// The whole zone is the stick: a touch anywhere in it moves the stick under the thumb (kept inside the zone).
joyZone.addEventListener('pointerdown', e => {
  if (joyId !== null) return;
  e.preventDefault(); audio(); hideTouchHint(); joyId = e.pointerId;
  try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
  joyEl.style.translate = ''; joyEl.classList.add('held');
  const z = joyZone.getBoundingClientRect(), r = joyEl.getBoundingClientRect(), half = r.width / 2;
  joyCx = Math.min(Math.max(e.clientX, z.left + half), z.right - half);
  joyCy = Math.min(Math.max(e.clientY, z.top + half), z.bottom - half);
  joyEl.style.translate = `${joyCx - (r.left + half)}px ${joyCy - (r.top + half)}px`;
  joyUpdate(e);
});
joyZone.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyUpdate(e); });
const joyRelease = () => { joyId = null; touchMove = { x: 0, y: 0 }; setKnob(0, 0); joyEl.classList.remove('held'); joyEl.style.translate = ''; };
const joyEnd = e => { if (e.pointerId === joyId) joyRelease(); };
joyZone.addEventListener('pointerup', joyEnd); joyZone.addEventListener('pointercancel', joyEnd);
// tap the board: aim there and fire (or resume, if paused)
cv.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || state === 'build') return;          // mouse clicks go through the mousedown handler
  e.preventDefault(); audio(); hideTouchHint();
  mouse = toWorld(e);
  if (paused) { setPaused(false); return; }
  if (mp.active && mp.paused) { if (mp.role === 'host') mpSetPaused(false); return; }
  wantFire = true;
});
document.getElementById('tMine').addEventListener('pointerdown', e => { e.preventDefault(); wantMine = true; });
document.getElementById('tPause').addEventListener('pointerdown', e => {
  e.preventDefault();
  if (mp.active) { if (mp.role === 'host') mpSetPaused(!mp.paused); }
  else if (state === 'play' || state === 'intro') setPaused(!paused);
});
// ---------- Full screen (mostly for phones/tablets) ----------
// Android and most browsers: real full screen, locked sideways. iPhone Safari doesn't allow it for web
// pages, so there we explain "Add to Home Screen", which opens the game full screen (see manifest.webmanifest).
const fsRoot = document.documentElement;
const canFullscreen = !!(fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen) && document.fullscreenEnabled !== false;
const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const runningAsApp = (() => { try { return matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; } })();
const FULLSCREEN_HELP = 'This browser won\'t go full screen from a web page. On iPhone or iPad: tap Share, then "Add to Home Screen", and open Me Tanks from that icon to play full screen.';
function showFullscreenHelp() {
  showToast(FULLSCREEN_HELP, 7000);
}
let toastTimer = 0;
function showToast(text, ms = 4000) {
  const t = document.getElementById('toast'); t.textContent = text; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}
async function toggleFullscreen() {
  if (isFullscreen()) { try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {} return; }
  if (!canFullscreen) { showFullscreenHelp(); return; }
  // some browsers quietly ignore the request instead of refusing it, so check shortly after
  setTimeout(() => { if (!isFullscreen()) showFullscreenHelp(); }, 1200);
  try {
    const p = fsRoot.requestFullscreen ? fsRoot.requestFullscreen({ navigationUI: 'hide' }) : fsRoot.webkitRequestFullscreen();
    if (p && p.then) await p;
    try { await screen.orientation.lock('landscape'); } catch (e) {}   // sideways gives the biggest board; ignored where unsupported
  } catch (e) { /* refused: the check above shows the help */ }
}
function syncFullscreenButtons() {
  const on = isFullscreen();
  document.getElementById('tFull').setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
  document.getElementById('footFull').textContent = on ? 'Exit full screen (F)' : '⛶ Full screen (F)';
}
document.addEventListener('fullscreenchange', syncFullscreenButtons);
document.addEventListener('webkitfullscreenchange', syncFullscreenButtons);
document.getElementById('tFull').addEventListener('click', e => { e.preventDefault(); toggleFullscreen(); });
document.getElementById('footFull').addEventListener('click', e => { e.currentTarget.blur(); toggleFullscreen(); });
// ---------- Music volume: sliders on the title card and under the board, kept in sync and remembered ----------
const MUSIC_MAX = 1.1;   // 50% on the slider = the old fixed level (0.55)
const volSliders = [...document.querySelectorAll('.musicVol input')];
function setMusicVolume(pct, save = true) {
  pct = clamp(Math.round(+pct || 0), 0, 100);
  volSliders.forEach(s => { s.value = pct; });
  TankMusic.setVolume(pct / 100 * MUSIC_MAX);
  if (save) store.set('rb_musicVol', String(pct));
}
volSliders.forEach(s => {
  s.addEventListener('input', () => setMusicVolume(s.value));
  s.addEventListener('change', () => s.blur());   // so arrow keys go back to driving
});
{ const saved = store.get('rb_musicVol'); setMusicVolume(saved === null ? 50 : saved, false); }
// hidden only when already running as a home-screen app (that is already full screen)
document.getElementById('tFull').classList.toggle('hidden', runningAsApp);
document.getElementById('footFull').classList.toggle('hidden', runningAsApp);

// show the controls only on touch screens, and only while a game is being played
function touchUiTick() {
  if (!isTouch) return;
  const playing = mp.active ? !['lobby', 'matchEnd'].includes(mp.phase) : ['play', 'intro', 'bossIntro', 'dying', 'clear'].includes(state);
  document.getElementById('tPause').classList.toggle('hidden', mp.active && mp.role !== 'host');   // only the host pauses multiplayer
  if (playing === touchShown) return;
  touchShown = playing; touchPanel.classList.toggle('hidden', !playing);
  if (playing && !portraitHinted && innerHeight > innerWidth) { portraitHinted = true; showToast('Turn your phone sideways for a bigger board', 5000); }
  document.body.classList.toggle('touchPlay', playing);   // shrinks the board to make room for the panel
  if (!playing) joyRelease();
}

// Keyboard + mouse -> an input record. Aim is measured from the turret's on-screen position (~18px above ground).
function localInput(t) {
  let mx = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
  let my = (held('down') ? 1 : 0) - (held('up') ? 1 : 0);
  if (mx && my) { mx *= Math.SQRT1_2; my *= Math.SQRT1_2; }
  if (!mx && !my && (touchMove.x || touchMove.y)) { mx = touchMove.x; my = touchMove.y; }   // on-screen joystick
  return { mx, my, aim: Math.atan2(mouse.y + 18 - t.y, mouse.x - t.x), fire: wantFire, mine: wantMine };
}
// Applies one input record to any player-controlled tank (single-player you, or any multiplayer tank on the host)
function controlTank(t, inp, dt) {
  let mx = clamp(+inp.mx || 0, -1, 1), my = clamp(+inp.my || 0, -1, 1);
  const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
  drive(t, mx, my, dt);
  if (Number.isFinite(inp.aim)) t.turret = inp.aim;
  t.fireCd -= dt;
  if (inp.fire && t.fireCd <= 0 && ownBullets(t) < t.cfg.maxBullets) { fire(t); t.fireCd = 0.12; }
  if (inp.mine && ownMines(t) < t.cfg.mines) layMine(t);
}
function updatePlayer(dt) {
  controlTank(player, localInput(player), dt);
  wantFire = wantMine = false;
}
// ---------- Controls screen (Pause > Controls): two keys per action ----------
function ctlRender() {
  $('ctlTable').innerHTML = BIND_ACTIONS.map(([a, label]) => `<tr><td>${label}</td>` + [0, 1].map(i => {
    const waiting = rebinding && rebinding[0] === a && rebinding[1] === i, k = binds[a][i];
    return `<td><button data-a="${a}" data-i="${i}" class="${waiting ? 'wait' : ''}">${waiting ? 'Press a key…' : k ? keyName(k) : '—'}</button></td>`;
  }).join('') + '</tr>').join('');
  for (const b of $('ctlTable').querySelectorAll('button')) b.onclick = e => { e.currentTarget.blur(); rebinding = [b.dataset.a, +b.dataset.i]; ctlRender(); };
}
function ctlKey(k) {   // the key pressed while a slot waits for one
  const [a, i] = rebinding; rebinding = null;
  if (k === 'backspace' || k === 'delete') binds[a][i] = '';
  else if (k !== 'escape') {
    if (BIND_RESERVED.has(k) || /^f\d+$/.test(k) && k !== 'f' || ['shift', 'control', 'alt', 'meta', 'capslock'].includes(k)) { showToast(`${keyName(k)} can't be used here: pick another key`, 2500); ctlRender(); return; }
    for (const o in binds) binds[o] = binds[o].map(x => x === k ? '' : x);   // a key does one job: take it off any other action
    binds[a][i] = k;
  }
  ctlSave(); ctlRender();
}
function ctlSave() { store.set('mt_keys', JSON.stringify(binds)); syncKeyHelp(); }
function ctlShow(on) { rebinding = null; $('pauseMain').classList.toggle('hidden', on); $('ctlPanel').classList.toggle('hidden', !on); if (on) ctlRender(); }
const keyList = act => binds[act].filter(Boolean).map(keyName).join(' / ') || 'none';
function syncKeyHelp() {   // the title screen's key list and the pause hint follow the bindings
  const drive = ['up', 'left', 'down', 'right'].map(a => binds[a][0] ? keyName(binds[a][0]) : '—').join(' '), spare = ['up', 'left', 'down', 'right'].map(a => binds[a][1] ? keyName(binds[a][1]) : '—').join(' ');
  document.getElementById('kbDrive').textContent = spare === '↑ ← ↓ →' ? `${drive} / Arrows` : `${drive} / ${spare}`;
  document.getElementById('kbMine').textContent = `${keyList('mine')} / Right-click`;
  document.getElementById('kbPause').textContent = `${keyList('pause')} / Q · ${keyList('mute')}`;
}
document.getElementById('pauseCtl').onclick = () => ctlShow(true);
document.getElementById('ctlBack').onclick = () => ctlShow(false);
document.getElementById('ctlReset').onclick = () => { binds = bindDefaults(); ctlSave(); ctlRender(); };
syncKeyHelp();
