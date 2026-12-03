'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Listeners: systems reacting to game events (see Game in util.js) ----------
// Music: tell the soundtrack who is on the battlefield (one batched update), then start the shared clock
Game.on('missionStart', tanks => { TankMusic.setEnemies(tanks.filter(t => !t.isPlayer).map(t => t.cfg.music)); if (gameStarted) TankMusic.start(); });
Game.on('tankSpawned', t => { if (!t.isPlayer) TankMusic.enemySpawned(t.cfg.music); });
Game.on('tankKilled', t => { if (!t.isPlayer) TankMusic.enemyDestroyed(t.cfg.music); });
Game.on('paused', () => TankMusic.pause());
Game.on('resumed', () => TankMusic.resume());
// Run stats for the game-over card (single player only)
Game.on('shotFired', t => { if (t.isPlayer && !mp.active) runShots++; });
Game.on('minePlaced', t => { if (t.isPlayer && !mp.active) runMines++; });
