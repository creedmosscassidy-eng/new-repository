'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Per-frame update, campaign end, game over ----------
function updateParticles(dt) {
  for (const p of parts) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.grav) { p.vz -= 520 * dt; if (p.z < 0) { p.z = 0; p.vz *= -0.35; p.vx *= 0.6; p.vy *= 0.6; } p.rot += dt * 8; }
    else { p.vx *= 0.92; p.vy *= 0.92; p.vz *= 0.95; }
  }
  parts = parts.filter(p => p.life > 0);
  shake = Math.max(0, shake - dt * 30);
}

function update(dt) {
  gameTime += dt;
  for (const t of tanks) t.recoil = Math.max(0, t.recoil - dt * 6);
  if (mp.active) { mpTick(dt); updateParticles(dt); return; }   // multiplayer runs its own match loop
  if (state === 'brief') { if (briefLeft() <= 0) beginFight(); else briefCountdown(); }
  if (state === 'bossIntro') bossIntroTick(dt);
  if (state === 'intro' && bossIntro && !bossIntro.impact) { bossLands(bossIntro); bossIntro = null; bossIntroPending = false; }   // the intro was skipped: just put the boss there
  if (state === 'intro') { stateT -= dt; if (stateT <= 0) { state = 'play'; wantFire = wantMine = false; beep(660, 0.12, 'square', 0.04); beep(990, 0.18, 'square', 0.03); } }
  if (state === 'play' || state === 'dying' || state === 'clear') {
    if (state === 'play' && player.alive) updatePlayer(dt); else { wantFire = wantMine = false; player.vx = player.vy = 0; }
    for (const t of tanks) if (t.alive && !t.isPlayer) { if (state === 'play' && !freezeAI) updateEnemy(t, dt); else { t.vx = t.vy = 0; t.reveal = Math.max(t.reveal, freezeAI ? 1 : 0); } }
    separateTanks();
    if (state !== 'dying') { updateBullets(dt); updateMines(dt); }   // after death: no new shots, mines stay quiet
    if (state === 'play' && !labMode && player.alive && !tanks.some(t => t.alive && !t.isPlayer)) {
      const bossWin = tanks.some(t => t.cfg.boss);   // a boss's finale (flash, big X) needs longer before the banner and popups
      state = 'clear'; stateT = bossWin ? BOSS.clearHold : 3.2; bullets = []; TankMusic.stop(1.2);
      // flawless bonus (campaign only): no tank lost on this mission -> +1 spare, capped
      clearBonus = '';
      if (!selectMode && !customMode && !labMode) { if (bossWin) cosLater = mission; else cosMissionCleared(mission); }   // after a boss: once the finale's over   // cosmetic rewards
      if (!selectMode && !customMode && !diedThisMission) {
        if (lives < MAX_SPARES) { lives++; clearBonus = 'Flawless! +1 spare tank'; }
        else clearBonus = `Flawless! (spares maxed at ${MAX_SPARES})`;
      }
      beep(523, 0.15, 'square', 0.04); setTimeout(() => beep(659, 0.15, 'square', 0.04), 150); setTimeout(() => beep(784, 0.3, 'square', 0.04), 300);
    }
  }
  if (state === 'dying') {
    stateT -= dt;
    if (stateT <= 0) { if (labMode || selectMode || customMode) loadMission(mission, false); else { lives--; if (lives < 0) gameOver(); else loadMission(mission, false); } }
  } else if (state === 'clear') {
    stateT -= dt;
    if (cosLater && stateT < 1.2) { cosMissionCleared(cosLater); cosLater = 0; }   // a boss's delayed cosmetic unlocks
    if (stateT <= 0) {
      if (customMode) bldBackFromTest();
      else if (shelfMode) returnToMenu();
      else if (selectMode) levelSelectDone();
      else if (mission >= CAMPAIGN_LENGTH) campaignDone();
      else { mission++; loadMission(mission, true); showBrief(); }
    }
  }
  updateParticles(dt);
  if (!selectMode && !customMode && score > best) { best = score; store.set('rb_best', String(best)); }
}

function campaignDone() {   // cleared the last campaign mission
  state = 'over'; TankMusic.stop(1.2); mpFanfare();
  $('overTitle').textContent = 'CAMPAIGN COMPLETE';
  $('overText').textContent = `You cleared all ${CAMPAIGN_LENGTH} missions with ${score.toLocaleString()} points.` + (score > bestAtStart ? ' New best!' : '');
  fillOverStats(CAMPAIGN_LENGTH);
  $('over').classList.remove('hidden');
}
function gameOver() {
  state = 'over'; TankMusic.stop(1.2);
  $('overTitle').textContent = 'GAME OVER';
  $('overText').textContent = `You reached mission ${mission} with ${score.toLocaleString()} points.` + (score > bestAtStart ? ' New best!' : '');
  fillOverStats(mission - 1);
  $('over').classList.remove('hidden');
}
