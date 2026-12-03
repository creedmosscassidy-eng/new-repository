'use strict';   // part of the Me Tanks game script; see index.html for the load order
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now;
  if (!paused && state !== 'title' && state !== 'over') update(dt);
  draw(); hud(); touchUiTick(); lbTick();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__rb = { get state() { return state; }, get tanks() { return tanks; }, get mission() { return mission; }, get mines() { return mines; }, get bullets() { return bullets; },
  step: (frames, dt = 1 / 60) => { for (let i = 0; i < frames; i++) update(dt); },
  get lives() { return lives; }, get player() { return player; }, get mp() { return mp; }, get grid() { return grid; }, get missiles() { return missiles; }, friendlyStats,
  shootAt: (x, y) => { player.turret = Math.atan2(y - player.y, x - player.x); fire(player); }, loadMission: n => { mission = n; loadMission(n, true); },
  begin };   // begin(mode, n): 'normal' | 'lab' | 'tanklab' (used by tests/smoke.js)
