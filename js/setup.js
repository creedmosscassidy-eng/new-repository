'use strict';   // part of the Me Tanks game script; see index.html for the load order
// Safety net: if the soundtrack ever fails to load, the game still runs (silently) instead of breaking Start.
if (!window.TankMusic) {
  const noop = () => {};
  window.TankMusic = { ROLES: new Proxy({}, { get: () => ({ label: '—', layers: [] }) }), LAYERS: new Proxy({}, { get: () => ({ label: '—' }) }), RULES: [], BPM: 0, evaluate: () => ({ layers: new Set(), counts: {}, total: 0, arrangement: '—', conditions: [] }),
    director: { onChange: noop }, enemySpawned: noop, enemyDestroyed: noop, setEnemies: noop, start: noop, stop: noop, pause: noop, resume: noop, setMuted: noop, setVolume: noop,
    current: { layers: new Set(), counts: {}, total: 0, arrangement: 'Music unavailable', conditions: [] }, playing: false, audibleLayers: [] };
}
const COLS = 22, ROWS = 13, CELL = 40, W = COLS * CELL, H = ROWS * CELL;
const HB = 24;                       // block height (pseudo-3D extrusion)
const OX = CELL, OY = CELL + HB;     // world origin on screen
const CW = (COLS + 2) * CELL, CH = (ROWS + 2) * CELL + HB;
const cv = document.getElementById('game');
let ctx = cv.getContext('2d');   // let: the Customization previews borrow the same drawing code on their own canvases
// draw sharp enough for the board to fill a full screen (on a 1080p monitor that's ~1.5x the normal size)
const dpr = Math.min(2, Math.max(window.devicePixelRatio || 1, Math.min(1.6, (screen.height || 0) * (window.devicePixelRatio || 1) / 700)));
cv.width = CW * dpr; cv.height = CH * dpr;
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr); const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); return [c, x]; }
const [floorC, fctx] = mkCanvas(CW, CH), [decalC, dctx] = mkCanvas(W, H);
let rowCanvases = [];
const FONT = 'Fredoka, "Trebuchet MS", system-ui, sans-serif';
