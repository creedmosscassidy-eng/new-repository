'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Tank roster (original designs) ----------
const PLAYER = { name: 'You', color: '#2f86e0', speed: 115, turnRate: 9, bulletSpeed: 210, bounces: 1, maxBullets: 5, mines: 2 };
// Global pace: applies to every tank and every shot (yours and enemies'), in every mode.
// 1 = original speed. Lower = easier to follow on busy later missions.
const TANK_SPEED_SCALE = 0.9, SHOT_SPEED_SCALE = 0.87;
const shotSpeed = c => c.bulletSpeed * SHOT_SPEED_SCALE;
// Every enemy runs the same AI (updateEnemy); only this data differs. Edit numbers here (or live in the
// Tank debug panel) without touching the AI code.
//   Movement  speed (px/s, 0 = stationary), move: patrol | defensive | keepaway | wander | aggressive | hunter,
//             rethink (s between route decisions), turnRate (hull rad/s)
//   Weapon    weapon: 'bullet' | 'rocket', bulletSpeed, bounces (wall ricochets), maxBullets (on screen at once),
//             fireRate (s between shots), burst (chance of a quick follow-up shot)
//   Mines     mines (max placed at once), mineStyle: random | strategic | pressure, mineCooldown (s)
//   Aiming    turret (rad/s), aim (s between re-aims), aimChance (0-1, how often it bothers to aim),
//             rays (bank-shot search; 0 = only straight shots), spread (inaccuracy, rad), lead (predicts movement)
//   Avoidance dodge (sidesteps incoming shots), dodgeChance (0-1, share of shots it notices; default all),
//             smart (also avoids the player's mines)
//   Special   stealth (invisible, leaves tracks), intercept (shoots your bullets down)
const TYPES = {
  1: { name: 'Sentry', music: 'brown',  archetype: 'Basic turret',          unlock: 1,  color: '#a7b1bb', score: 100,
       speed: 0,   move: 'none',
       weapon: 'bullet', bulletSpeed: 160, bounces: 1, maxBullets: 1, fireRate: 2.6,
       // looks for you 85% of the time (was 45%) and tries 36 bank-shot angles (was 12); aims where you are now, no
       // leading, and keeps its inaccuracy. Measured on missions 1/3/4: about one shot every 7 s on average.
       turret: 0.9, aim: 0.9, aimChance: 0.85, rays: 36, spread: 0.12 },
  2: { name: 'Rover', music: 'grey',   archetype: 'Basic mobile',          unlock: 2,  color: '#f5c518', score: 150,
       speed: 42,  move: 'defensive', rethink: 3,
       weapon: 'bullet', bulletSpeed: 165, bounces: 1, maxBullets: 1, fireRate: 2.3,
       turret: 1.3, aim: 0.7, aimChance: 0.8, rays: 12, spread: 0.07 },
  3: { name: 'Lancer', music: 'teal',  archetype: 'Rocket tank',           unlock: 5,  color: '#d64fb0', score: 250,
       speed: 40,  move: 'keepaway', rethink: 2.5,
       weapon: 'rocket', bulletSpeed: 380, bounces: 0, maxBullets: 1, fireRate: 1.9,
       turret: 2.6, aim: 0.3, rays: 0, spread: 0.02, lead: false, dodge: true },   // aims where you ARE (fast rockets + prediction was too hard this early)
  4: { name: 'Sapper', music: 'yellow',  archetype: 'Mine layer',            unlock: 8,  color: '#8cc43c', score: 200,
       speed: 135, move: 'wander', rethink: 1.4,
       weapon: 'bullet', bulletSpeed: 165, bounces: 1, maxBullets: 1, fireRate: 3.2,
       mines: 4, mineStyle: 'strategic', mineCooldown: 1.4,
       turret: 1.6, aim: 0.9, aimChance: 0.6, rays: 0, spread: 0.1,
       dodge: true, dodgeChance: 0.5, smart: true },   // still darts about at random, but steps round your mines and sees about half your shots coming
  5: { name: 'Hornet', music: 'red',  archetype: 'Multi-shot attacker',   unlock: 10, color: '#f07c2c', score: 300,
       speed: 80,  move: 'aggressive', rethink: 1.8,
       weapon: 'bullet', bulletSpeed: 200, bounces: 1, maxBullets: 3, fireRate: 0.45, burst: 0.6,
       turret: 2.4, aim: 0.35, rays: 24, spread: 0.08,
       dodge: true, dodgeChance: 0.7 },   // keeps charging in, but sidesteps most shots instead of driving into them (Keeper dodges every one)
  8: { name: 'Bastion', music: 'green', archetype: 'Ricochet turret',       unlock: 12, color: '#25a38f', score: 350,
       speed: 0,   move: 'none',
       weapon: 'rocket', bulletSpeed: 300, bounces: 2, maxBullets: 2, fireRate: 1.0, burst: 0.4,
       turret: 2.6, aim: 0.3, rays: 72, spread: 0.008, lead: true },
  // Keeper keeps its signature trick: it shoots your bullets out of the air.
  9: { name: 'Keeper', music: 'purple',  archetype: 'Assault tank',          unlock: 15, color: '#9a6236', score: 450,
       speed: 120, move: 'aggressive', rethink: 1.2,
       weapon: 'bullet', bulletSpeed: 230, bounces: 1, maxBullets: 5, fireRate: 0.35, burst: 0.5,
       mines: 2, mineStyle: 'pressure', mineCooldown: 3,
       turret: 2.8, aim: 0.3, rays: 32, spread: 0.05, dodge: true, smart: true, intercept: true },
  6: { name: 'Phantom', music: 'white', archetype: 'Invisible tank',        unlock: 20, color: '#c9d2ff', score: 450,
       speed: 85,  move: 'wander', rethink: 2,
       weapon: 'bullet', bulletSpeed: 200, bounces: 1, maxBullets: 5, fireRate: 0.6, burst: 0.4,
       mines: 2, mineStyle: 'random', mineCooldown: 4,
       turret: 2.2, aim: 0.4, rays: 32, spread: 0.05, smart: true, stealth: true },
  7: { name: 'Warden', music: 'black',  archetype: 'Elite assault tank',    unlock: 100,   // held back: no campaign mission yet (debuted at 25, now shelved)
       color: '#d23c3c', score: 600,
       speed: 155, move: 'hunter', rethink: 0.8, turnRate: 6,
       weapon: 'rocket', bulletSpeed: 400, bounces: 0, maxBullets: 2, fireRate: 0.8, burst: 0.5,
       mines: 2, mineStyle: 'pressure', mineCooldown: 3,
       turret: 3.4, aim: 0.25, rays: 0, spread: 0.015, lead: true, dodge: true, smart: true },
  // Letter keys: the digits are all taken, and a tank's key is also its map character (K and R in level maps).
  // Kamikaze can't shoot: it runs you down and goes off with a mine's blast (however it dies). As fast as the
  // Sapper, so faster than you; it doesn't avoid your mines, so mining its path or shooting it early both work.
  K: { name: 'Kamikaze', music: 'red', archetype: 'Rolling bomb',          unlock: 17, color: '#3b3f46', score: 300,
       speed: 135, move: 'charge', rethink: 0.5, turnRate: 7,   // the Sapper's speed
       weapon: 'none', bulletSpeed: 160, bounces: 0, maxBullets: 1, fireRate: 5,
       turret: 4, aim: 1, rays: 0, spread: 0, kamikaze: true },
  // Railgun: locks on with a blinking dotted line (railAim s), then a beam (railBeam s) crosses the whole board,
  // straight through walls; then railCooldown s before the next one. Slow, and stops while it shoots.
  R: { name: 'Railgun', music: 'green', archetype: 'Beam sniper',            unlock: 99,    // held back: no campaign mission yet (debuted at 22, now shelved)
       color: '#18b3c9', score: 500,
       speed: 40,  move: 'keepaway', rethink: 3,   // the Lancer's speed, so it dodges as well as the Lancer does
       weapon: 'rail', bulletSpeed: 160, bounces: 0, maxBullets: 1, fireRate: 5,
       railAim: 1, railBeam: 0.75, railCooldown: 5,
       turret: 1.4, aim: 1, rays: 0, spread: 0, dodge: true },   // sidesteps shots like the Lancer (but never while charging or firing)
  // Taser: small, fast and harmless on its own. It runs at you and, within 2 tiles with a clear line, zaps you with
  // a beam that halves your speed, for 3 s at a time; then it runs off for 3 s and comes back. It crawls while
  // zapping, notices about 3 in 10 of your shots, and leaves a 10 s shock patch (a mine's radius) where it dies.
  T: { name: 'Taser', music: 'yellow', archetype: 'Shock tank',             unlock: 98,    // held back for a later mission
       color: '#22336b', score: 250, r: 11, scale: 0.75,
       speed: 145, move: 'charge', rethink: 0.5, turnRate: 8,
       weapon: 'taser', bulletSpeed: 160, bounces: 0, maxBullets: 1, fireRate: 5,
       turret: 5, aim: 1, rays: 0, spread: 0, dodge: true, dodgeChance: 0.3 },   // notices about 3 in 10 of your shots (was 5 in 10)
  // Davinci: the mission 20 boss. 4x size, never moves, takes 25 hits (mines count 3). No main barrel: ten cannons on a
  // turning ring, running scripted attacks (see bossThink): a rev-up spin, and steady half-step volleys. Cannonballs
  // don't bounce: they break on walls.
  // Cannon: a standard-size black tank with the DaVinci's cannon barrel, firing cannonballs. Held back for later.
  C: { name: 'Cannon', music: 'brown', archetype: 'Cannonball tank',        unlock: 97, noGen: true,
       color: '#2b2b2e', barrel: '#3a3a3e', muzzle: '#151517', score: 300,
       speed: 50, move: 'defensive', rethink: 2.5,
       weapon: 'bullet', cannon: true, bulletSpeed: 150, bounces: 0, maxBullets: 2, fireRate: 2.2,
       turret: 1.6, aim: 0.6, rays: 0, spread: 0.06 },
  D: { name: 'Davinci', music: 'black', archetype: 'Boss tank',             unlock: 20, noGen: true, boss: true,
       title: 'DaVinci', color: '#b0503a', barrel: '#93402e', muzzle: '#6a2a1e', score: 2000, r: 68, scale: 4, hp: 25,   // hp: see BOSS.hp
         // brick; cannons a darker brick; muzzles darker still
       speed: 0, move: 'none',
       weapon: 'cannons', bulletSpeed: 150, bounces: 0, maxBullets: 60, fireRate: 5,
       turret: 0.35, aim: 1, rays: 0, spread: 0 },
};
for (const k in TYPES) { const c = TYPES[k]; c.turnRate = c.turnRate || 4; c.rocket = c.weapon === 'rocket'; c.mines = c.mines || 0; }
const TYPE_DEFAULTS = JSON.parse(JSON.stringify(TYPES));   // for the debug panel's Reset
const typeKey = k => isNaN(k) ? String(k) : +k;   // tank keys are numbers, except the lettered ones (K, R)
const DIFFICULTY_ORDER = Object.keys(TYPES).map(typeKey).sort((a, b) => TYPES[a].unlock - TYPES[b].unlock);
// Each TYPES entry is the whole tank: its key is also its letter in level layouts, `music` is its soundtrack role
// (see TankMusic.ROLES; new tanks share a role with a similar one), and flags like cannon/boss pick its drawing.
// Everything else (level letters, builder, debug lists) is derived from TYPES, so a new tank is one entry here.
for (const k in TYPES) if (!TankMusic.ROLES[TYPES[k].music] || !TYPES[k].music) { console.warn(`Tank ${k} has no valid music role; using brown`); TYPES[k].music = 'brown'; }
const TANK_CHARS = Object.keys(TYPES).join('');   // every tank's level letter, e.g. '123456789KRTDC'
const isTankCh = ch => ch.length === 1 && ch in TYPES;
const countTanks = rows => [...rows.join('')].filter(isTankCh).length;
