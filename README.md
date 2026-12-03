# Me Tanks

A toy-tank battle game that runs in the browser. Bounce shots off walls, drop mines, and clear missions
against nine enemy tank types, or battle 2–4 friends online.

## Play

Open `index.html` in Chrome, Edge or Firefox. No install and no build step: the page loads its plain script files from `js/`.

| Control | Action |
|---|---|
| W A S D / arrow keys | Drive |
| Mouse | Aim |
| Click | Fire (5 shots out at once, 1 bounce each) |
| Space / right-click | Drop a mine (2 at once) |
| Esc / Q | Pause (change keys in Pause > Controls) |
| M | Mute |

**Title screen**
- **Start**: the campaign: 20 missions for now. New enemy types join at missions 2, 5, 8, 10, 12, 15, 17 and 20;
  missions 11+ are generated. The Railgun and Warden aren't in the campaign yet (missions 21-30 are shelved for later).
- **Multiplayer**: host a game and share the 4-letter code, or join one. Last tank standing, best of 3/5/7.
- **Dev tools**: Music Lab and Tank Lab, empty arenas with debug panels (F2 music, F3 tanks, F4 network).

## How multiplayer connects

The host's browser runs the match. Other players send their controls and receive updates, through
(in order of preference):

1. **Same browser**: other windows of the same browser on the same computer (for testing).
2. **Relay server** (`relay/`): a small Cloudflare Worker that forwards messages over a normal web
   connection, so it works through firewalls and home routers. Set its address in `RELAY_URL_DEFAULT`
   in `js/mp-core.js`.
3. **Direct peer-to-peer** (PeerJS): a fallback that works on many, but not all, networks.

## Project layout

| Path | What it is |
|---|---|
| `index.html` | The game page: HTML, then one `<script>` tag per file in `js/` (the order matters). |
| `style.css` | The game's styles. |
| `js/` | The game code, one file per system (map in `CLAUDE.md`). Plain scripts that share one scope; no modules, no build. |
| `tests/smoke.js` | `node tests/smoke.js`: plays every mission and every tank type in headless Chromium and fails on any error. |
| `ships.html` | **Me Ships**, the sister game: toy pirate ships in a paddling pool (early version). Not linked from the Me Tanks menu; open `ships.html` directly. |
| `relay/` | The multiplayer relay server (Cloudflare Worker + Durable Objects). See `relay/README.md`. |
| `artifact.html`, `build-artifact.ps1` | An experimental copy for publishing on claude.ai. Not used by the website. |

## Run it locally

The game alone: open `index.html`, or serve the folder (some browsers restrict files opened directly):

```
npx serve .          # or: python -m http.server 8765
```

With the relay, for testing multiplayer:

```
cd relay
npm install
npx wrangler dev     # relay on http://localhost:8787
```

Then open the game at `http://localhost:8765/?relay=ws://localhost:8787` in two windows. Host in one,
join with the code in the other. Add `&online=1` on the joining window to skip the same-browser
shortcut and force the relay path.

Useful address options:

| Option | Effect |
|---|---|
| `?relay=ws://localhost:8787` | Use this relay instead of `RELAY_URL_DEFAULT` |
| `?online=1` | When joining, skip the same-browser connection |

## Deploy

**The site** (static: `index.html`, `style.css`, `js/`):
- **GitHub Pages**: repo Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`.
  The game is then at `https://<user>.github.io/<repo>/`.
- **Cloudflare Pages**: Workers & Pages → Create → Pages → connect the GitHub repo. No build command,
  output directory `/`.

**The relay**: see `relay/README.md` (`npx wrangler login`, then `npx wrangler deploy`), then put its
`wss://` address in `RELAY_URL_DEFAULT` in `js/mp-core.js`, commit, and push.

## Contributing

1. Get access to the GitHub repo (the owner adds you under Settings → Collaborators), then clone it.
2. Edit the files in `js/` (or `relay/`), run `node tests/smoke.js`, and test locally as above. For multiplayer
   changes, also play a host + client match through the relay. Bump `GAME_VERSION` (`js/version.js`).
3. Pull the latest changes (`git pull --rebase origin main`), fix any conflicts, then commit and push
   straight to `main`. It goes live within about 10 minutes.
4. For a big or risky change you can still use a branch and a pull request instead.

Code layout: see the file map in `CLAUDE.md`. Enemy behaviour is driven by the `TYPES` table in `js/tanks.js`,
so most balance changes are just numbers there (or tune them live in Tank Lab).

If multiplayer messages change in a way older copies can't understand, bump `MP_VERSION`.
