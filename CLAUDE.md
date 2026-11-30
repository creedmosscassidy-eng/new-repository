# Me Tanks: notes for Claude

A toy-tank battle game that runs in the browser. Several friends work on it, each with their own Claude Code.
The public site is served by GitHub Pages straight from `main`, so anything merged into `main` goes live
within about 10 minutes.

## Where things are

- `index.html`: the whole game: code, art and music in one file. Almost every change happens here.
  - The first `<script>` is the adaptive music engine (`window.TankMusic`).
  - The game script follows, in sections marked with `// ----------` comments: tank roster (`TYPES`),
    missions, combat, enemy AI, input and touch controls, full screen, game flow, rendering, multiplayer.
  - Enemy behaviour is data-driven: most balance changes are numbers in the `TYPES` table.
- `ships.html`: **Me Ships**, the sister game (toy pirate ships in a paddling pool), opened from the Me Ships button
  on the Me Tanks title screen. Its own single file with no build step, same rules as `index.html`. Early version:
  sailing physics, broadside cannons, cannonball arcs/skips/bounces, health bars, waves of one enemy type.
  Ship types are data in `SHIP_TYPES`; `window.__ships` is its test hook. "We Ships" (multiplayer) isn't built yet.
- `manifest.webmanifest`: lets phones add the game to the home screen and open it full screen.
- `relay/`: the multiplayer relay (Cloudflare Worker). See "Don't" below.
- `artifact.html`, `build-artifact.ps1`, `*-variants.html`: old experiments and design sheets, not part of the site.

## Rules

- **Contributors may commit straight to `main`**, including changes to `index.html`. No branch or pull request is
  needed. Push only when the person you're working with asks. Before pushing:
  1. Get the latest `main` (`git pull --rebase origin main`) and resolve any conflicts, keeping other people's work.
  2. Bump `GAME_VERSION` (see below).
  3. Run the checks under "Testing a change".

  Pushes to `main` go live within about 10 minutes, so tell the person what you tested before you push. A branch
  and pull request is still fine for a big or risky change, or when the person asks for one.
- **Keep changes small and focused.** Everything is in one file, so pull often and push small commits; big
  or long-lived changes cause merge conflicts. Never force-push `main`.
- **Bump `GAME_VERSION`** (near `MP_VERSION` in `index.html`) in every change that will be merged, e.g.
  `'1.14 (29 Nov 2026)'` → `'1.15 (<today>)'`. Players read it on the title screen to tell whether they have
  the newest copy.
- **Bump `MP_VERSION`** if multiplayer messages change in a way older copies can't understand.
- **Keep it one file with no build step.** No frameworks, bundlers or new external downloads; the only
  outside things the page loads are its Google Font and PeerJS.
- **This is an original game.** Don't copy names, art, music or levels from existing games.
- Match the existing code style: plain JavaScript, compact lines, short comments explaining *why*.

## Don't

- Don't deploy the relay (`npx wrangler deploy`) or change `RELAY_URL_DEFAULT`. The relay runs on the owner's
  Cloudflare account; if a change needs the relay updated, say so in the pull request.
- Don't change GitHub repo settings, Pages settings, or other people's branches.

## Testing a change

Serve the folder and open it in a browser:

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

Handy for testing: Showcase (one mission per enemy type), and Dev tools on the title screen (Level Select,
Tank Lab, Music Lab). F2 opens the music debug panel, F3 the tank debug panel and F4 the network panel.
