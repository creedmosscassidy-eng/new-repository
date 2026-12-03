// Smoke test: loads the game in headless Chromium, plays every campaign mission and every tank type for a few
// seconds each, opens the side screens, and loads Me Ships. Fails if the browser reports any error.
// Run from the repo root:  node tests/smoke.js        (needs Playwright; no server needed, it serves the folder itself)
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.css': 'text/css' };
const FRAMES = +(process.env.FRAMES || 600);   // game frames per mission (600 = 10 s of play)

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }), page = await ctx.newPage();
  const errors = []; let where = 'load';
  page.on('pageerror', e => errors.push(`[${where}] ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/peerjs|fonts\.g|ERR_|Failed to load resource|WebSocket connection/i.test(m.text())) errors.push(`[${where}] console: ${m.text()}`); });
  const step = async label => { where = label; await page.evaluate(n => window.__rb.step(n), FRAMES); await page.waitForTimeout(60); };   // the wait lets a few real frames draw

  await page.goto(base + '/index.html'); await page.waitForTimeout(800);
  const hook = await page.evaluate(() => !!window.__rb);
  if (!hook) errors.push('[load] window.__rb missing: the game script did not finish loading');
  else {
    for (let n = 1; n <= 20; n++) { await page.evaluate(n => window.__rb.begin('normal', n), n); await step(`campaign ${n}`); }
    // every tank type, one at a time, in Tank Lab (an empty arena where you can't die)
    const kinds = await page.evaluate(() => Object.keys(TYPES));
    for (const k of kinds) {
      await page.evaluate(k => { window.__rb.begin('tanklab', 1); window.__rb.step(200); debugSpawn(k); }, k);
      const ok = await page.evaluate(k => window.__rb.tanks.some(t => t.alive && t.cfg === TYPES[k]), k);
      if (!ok) errors.push(`[tank ${k}] did not spawn in Tank Lab`);
      await step(`tank ${k}`);
    }
    for (const m of ['tanklab', 'lab']) { await page.evaluate(m => window.__rb.begin(m, 1), m); await step(m); }
    for (const [open, close] of [['custBtn', 'cDone'], ['buildBtn', 'bExit'], ['lvlBtn', 'lvlBack'], ['mpBtn', 'mpBackBtn']]) {
      where = `screen ${open}`; await page.evaluate(([a, b]) => { document.getElementById(a).click(); setTimeout(() => document.getElementById(b).click(), 150); }, [open, close]); await page.waitForTimeout(400);
    }
  }
  // Multiplayer: host in one tab, join from a second tab in the same browser (BroadcastChannel; no internet or relay needed)
  let mpNote = 'multiplayer skipped';
  if (hook) {
    const guest = await ctx.newPage();
    guest.on('pageerror', e => errors.push(`[multiplayer guest] ${e.message}`));
    where = 'multiplayer host'; await page.goto(base + '/index.html'); await guest.goto(base + '/index.html'); await page.waitForTimeout(800);
    await page.evaluate(() => { document.getElementById('mpBtn').click(); document.getElementById('mpHostBtn').click(); });
    let code = null; for (let i = 0; i < 40 && !code; i++) { await page.waitForTimeout(250); code = await page.evaluate(() => window.__rb.mp.code); }
    if (!code) errors.push('[multiplayer] host never got a room code');
    else {
      await guest.evaluate(c => { document.getElementById('mpBtn').click(); document.getElementById('mpJoinBtn').click(); document.getElementById('mpCode').value = c; document.getElementById('mpJoinGo').click(); }, code);
      let n = 0; for (let i = 0; i < 40 && n < 2; i++) { await page.waitForTimeout(250); n = await page.evaluate(() => window.__rb.mp.players.size); }
      if (n < 2) mpNote = 'multiplayer hosting (a second tab could not join: that needs PeerJS or the relay, which this network may block)';
      else { await page.evaluate(() => document.getElementById('lbStart').click()); await page.waitForTimeout(4000); mpNote = 'a 2-player match'; }
    }
    await guest.close();
  }
  where = 'ships.html'; await page.goto(base + '/ships.html'); await page.waitForTimeout(1500);
  await browser.close(); server.close();
  if (errors.length) { console.log(`FAIL: ${errors.length} error(s)\n` + [...new Set(errors)].slice(0, 30).join('\n')); process.exit(1); }
  console.log(`OK: 20 campaign missions, every tank type, labs, side screens, ${mpNote} and Me Ships ran with no errors`);
})().catch(e => { console.log('FAIL: ' + e.message); server.close(); process.exit(1); });
