# Me Tanks: notes for Claude

A toy-tank battle game that runs in the browser. Several friends work on it, each with their own Claude Code.
The public site is served by GitHub Pages straight from `main`, so anything merged into `main` goes live
within about 10 minutes.

## Where things are

- `index.html`: the page (HTML only), then one `<script src="js/...">` tag per code file. **The tag order is the
  load order and it matters**: a file's top-level code can only use names from files loaded before it (inside
  functions, anything goes, because they run after everything has loaded).
- `style.css`: all the game's styles.
- `js/`: the game code, one file per system. They are plain scripts (not modules) that share one global scope, so a
  `const` or `function` in one file is visible in the others. Each starts with `'use strict'`. No build step.
- `tests/smoke.js`: `node tests/smoke.js` plays every campaign mission and every tank type (in Tank Lab), opens the side screens,
  hosts a multiplayer match and loads Me Ships, in headless Chromium (~15 s). Prints OK or the errors. Run it on
  every change.
- `ships.html`: **Me Ships**, the sister game (toy pirate ships in a paddling pool), not linked from the Me Tanks
  menu (open `ships.html` directly). Its own single file with no build step. Ship types are data in `SHIP_TYPES`;
  `window.__ships` is its test hook. "We Ships" (multiplayer) isn't built yet.
- `manifest.webmanifest`: lets phones add the game to the home screen and open it full screen.
- `relay/`: the multiplayer relay (Cloudflare Worker). See "Don't" below.
- `artifact.html`, `build-artifact.ps1`, `*-variants.html`: old experiments and design sheets, not part of the site.

### File map (`js/`, in load order)

| File | What's in it |
|---|---|
| `music.js` | The adaptive soundtrack engine (`window.TankMusic`): config, roles, rules, synth voices, director |
| `version.js` | `GAME_VERSION` and `MP_VERSION`: bump here |
| `setup.js` | Music safety net, board size constants, canvases, font |
| `tanks.js` | **Data:** `PLAYER`, `TYPES` (every enemy tank, one entry each), speed scales, tank-letter helpers |
| `missions.js` | **Data:** campaign `LEVELS` and `SHELVED_LEVELS` |
| `util.js` | Random numbers, colour and drawing helpers, and the `Game` event bus |
| `customization.js` | Cosmetics data, saving, and their effects (trails, booms) |
| `audio.js` | Sound effects (`beep`, `boom`) |
| `world.js` | Map parsing, level generation, `makeTank`, `loadMission`, the static board art, particles |
| `combat.js` | Firing, mines, `killTank`, Taser, shock fields |
| `whistle.js` | **Data:** the train whistle sound as base64 (one 40,000-character line: never read or search it) |
| `boss.js` | The DaVinci boss: phase 2 missiles, intro, rage whistle, death finale, `BOSS` settings, cannons |
| `specials.js` | Kamikaze and Railgun thinking, blasts and rails |
| `shots.js` | Explosions, ricochets, `updateBullets`, `updateMines` |
| `ai.js` | Movement, collisions and the enemy AI (`updateEnemy`, path finding, threat checks) |
| `input.js` | Keyboard, key bindings (`binds`, saved as `mt_keys`) and the Pause > Controls screen, touch controls, full screen, music volume, player control |
| `flow.js` | Starting modes (`begin`), level select, mission briefing, game over stats, SFX volume |
| `devtools.js` | Pause menu and title-screen Settings (same card), music and tank debug panels, dev console |
| `update.js` | The per-frame `update`, campaign end, game over |
| `listeners.js` | Systems reacting to game events (music, run stats) |
| `render.js` | Drawing tanks, bullets, mines, particles, the board and the HUD |
| `mp-core.js` | Multiplayer settings (`RELAY_URL_DEFAULT`, modes, colours), the `mp` state |
| `mp-net.js` | Connections: PeerJS, same-browser, relay, Claude room transport |
| `mp-host.js` | Host: lobby, players, bots, rounds, co-op missions, snapshots |
| `mp-game.js` | Arenas, entering/leaving multiplayer, client side, shared tick and phases |
| `mp-ui.js` | Multiplayer menus, lobby, HUD, podium, net debug panel, button wiring |
| `builder.js` | Level Builder and saved custom levels |
| `customize-screen.js` | The Customization screen (colour wheel, item tabs) |
| `leaderboard.js` | Leaderboard |
| `main.js` | The frame loop and the `window.__rb` test hook |

### Game events

The core game announces what happens with `Game.emit(...)`; other systems listen with `Game.on(...)` (defined in
`util.js`). Events: `missionStart(tanks)`, `tankSpawned(tank)`, `tankKilled(tank, by)`, `shotFired(tank)`,
`minePlaced(tank)`, `paused()`, `resumed()`. To make a system react to the game, add a listener (in
`listeners.js` or the system's own file) rather than a call inside the core code. Add a new event where the
core does something new.

## Recipes

- **New enemy tank:** add one entry to `TYPES` in `js/tanks.js`. Its key is its letter in level layouts (pick an
  unused capital letter), and it needs `music:` (a role from `TankMusic.ROLES`; share one with a similar tank).
  Level letters, the builder, Tank Lab, the smoke test and the debug lists all pick it up from `TYPES`. Behaviour comes from its
  numbers and flags (`move`, `weapon`, `cannon`, `boss`...); new behaviour goes in `ai.js`/`specials.js`, new
  drawing in `render.js` behind a flag. Use `unlock` and `noGen` to keep it out of the campaign.
- **New or changed mission:** `LEVELS` in `js/missions.js` (`#` block, `x` crate, `o` hole, `P` player, tank keys).
- **Balance:** numbers in `TYPES` (try them live in Tank Lab first) or `BOSS` in `js/boss.js`.
- **New file:** add its `<script>` tag in `index.html` at the right place in the order, start it with
  `'use strict';` and the one-line comment the other files use, and add it to the file map above.

## Rules

- **Contributors may commit straight to `main`.** No branch or pull request is needed. Push only when the person
  you're working with asks. Before pushing:
  1. Get the latest `main` (`git pull --rebase origin main`) and resolve any conflicts, keeping other people's work.
  2. Bump `GAME_VERSION` (see below).
  3. Run `node tests/smoke.js` and the checks under "Testing a change".

  Pushes to `main` go live within about 10 minutes, so tell the person what you tested before you push. A branch
  and pull request is still fine for a big or risky change, or when the person asks for one.
- **Keep changes small and focused.** Pull often and push small commits; big or long-lived changes cause merge
  conflicts. Never force-push `main`.
- **Save tokens:** never read a whole file you don't need. Use the file map, search, then read only the lines you
  need. Never print `js/whistle.js`.
- **Bump `GAME_VERSION`** (`js/version.js`) in every change that will be merged, e.g.
  `'1.14 (29 Nov 2026)'` → `'1.15 (<today>)'`. Players read it on the title screen to tell whether they have
  the newest copy.
- **Bump `MP_VERSION`** (same file) if multiplayer messages change in a way older copies can't understand.
- **No build step.** No frameworks, bundlers, modules or new external downloads; the only outside things the page
  loads are its Google Font and PeerJS. Plain `<script>` files only, so the game still opens straight from disk.
- **This is an original game.** Don't copy names, art, music or levels from existing games.
- Match the existing code style: plain JavaScript, compact lines, short comments explaining *why*.

## Don't

- Don't deploy the relay (`npx wrangler deploy`) or change `RELAY_URL_DEFAULT`. The relay runs on the owner's
  Cloudflare account; if a change needs the relay updated, say so in the pull request.
- Don't change GitHub repo settings, Pages settings, or other people's branches.

## Testing a change

First run `node tests/smoke.js` (needs Playwright). Then serve the folder and open it in a browser:

```
python -m http.server 8765
```

Then open `http://localhost:8765`. Check:

1. **Single player:** start the campaign, play a mission, and check the browser console has no errors.
2. **Touch controls** if you changed layout or input: use the browser's device toolbar (phone size, both upright
   and sideways). The joystick, Mine, Pause and full-screen buttons should work and stay off the board.
3. **Multiplayer** if you changed anything it uses: run the relay locally (`cd relay`, `npm install`,
   `npx wrangler dev`), open `http://localhost:8765/?relay=ws://localhost:8787` in two windows, host in one,
   and join with the code in the other (add `&online=1` to the joining window to force the relay path).

Handy for testing: Dev tools on the title screen (Level Select,
Tank Lab, Music Lab). F2 opens the music debug panel, F3 the tank debug panel and F4 the network panel.
The test hook `window.__rb` has `begin(mode, n)`, `step(frames)`, `tanks`, `bullets`, `shootAt`, `loadMission`.
