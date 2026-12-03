'use strict';   // part of the Me Tanks game script; see index.html for the load order
// =============================================================================
// MULTIPLAYER: Last Tank Standing, 2-4 players, player-hosted (no game server).
//   Net layer : PeerJS (browser-to-browser online; its public server only matches the room code to the host)
//               + BroadcastChannel (tabs in this same browser, for local testing). Same messages over both.
//   Host      : authoritative. Runs the real simulation with the same engine functions single-player uses
//               (controlTank, updateBullets, updateMines, explode, killTank) and broadcasts snapshots.
//   Clients   : send inputs, draw interpolated snapshots, predict their own tank's movement.
//   Modes     : MP_MODES. Only 'lts' (Last Tank Standing) is enabled; add Team DM, KotH... there.
// =============================================================================
$('versionTag').textContent = `Version ${GAME_VERSION}`;
// Co-op campaign: the team shares redos instead of spare tanks
const COOP_START_REDOS = 3, COOP_MAX_REDOS = 3;
const MP_COLORS = ['#2f86e0', '#d9433b', '#3fae4f', '#f2c230'];
const MP_COLOR_NAMES = ['Blue', 'Red', 'Green', 'Yellow'];
const MP_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';           // no I, L, O: easy to read aloud
const PEER_PREFIX = 'ricochet-brigade-v1-';
const PEERJS_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
// Relay server (see relay/README.md). After `npx wrangler deploy`, paste its address here with wss://.
// For testing, add ?relay=ws://localhost:8787 to the page address to override it.
const RELAY_URL_DEFAULT = 'wss://ricochet-relay.metank.workers.dev';
const RELAY_URL = (() => {
  let u = ''; try { u = new URLSearchParams(location.search).get('relay') || ''; } catch (e) {}
  u = (u || RELAY_URL_DEFAULT).trim().replace(/^http(s?):\/\//i, 'ws$1://').replace(/\/+$/, '');
  return /^wss?:\/\/[^\s]+$/i.test(u) ? u : '';
})();
const SNAP_HZ = 20, INPUT_HZ = 30, INTERP_DELAY = 0.1, TIMEOUT_S = 6, RECONNECT_TRIES = 3;
const MP_MUSIC_SLOTS = ['brown', 'purple', 'green', 'grey'];   // each living player adds an instrument
const mpNow = () => performance.now() / 1000;
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 14) || 'Player';

// ---- game modes (future: team deathmatch, capture the flag, king of the hill...) ----
const MP_MODES = {
  lts: {
    name: 'Last Tank Standing',
    roundResult: alivePids => alivePids.length <= 1 ? { over: true, winner: alivePids[0] || 0 } : { over: false },
    onRoundWon: p => { if (p) p.wins++; },
    matchWinner: (players, bestOf) => { const need = Math.ceil(bestOf / 2); const w = players.find(p => p.wins >= need); return w ? w.pid : 0; },
  },
};

const mp = {
  active: false, role: null, code: '', transport: '', mode: 'lts', phase: 'lobby', phaseT: 0, fightT: 0,
  players: new Map(), localPid: 0, nextPid: 1, bestOf: 3, round: 0, matchSeed: 0,
  feed: [], feedSeq: 0, lastFeedSeen: 0, roundWinner: 0, matchWinner: 0, pendingEnd: -1, lb: {},
  snapAcc: 0, inputAcc: 0, pingAcc: 0, lobbyAcc: 0, tick: 0, lastGv: -1, lastSnapAt: 0,
  fireCount: 0, mineCount: 0, lastMsgAt: 0, rtt: 0, corr: null, predErr: 0,
  stats: { in: 0, out: 0, inRate: 0, outRate: 0, lastIn: 0, lastOut: 0, at: 0 },
  conn: null, localHub: null, online: null, lobby: null, tankById: new Map(), cBullets: new Map(), cMines: new Map(),
  confetti: [], exiting: false, endShown: false, reconnecting: 0,
};
const mpCfg = slot => ({ ...PLAYER, name: MP_COLOR_NAMES[slot], color: mpColor(slot), music: MP_MUSIC_SLOTS[slot] });
// Players pick their own colour (Customization); the host keeps every colour in a lobby distinct. Slots stay the identity.
function mpSlotInfo(slot) {
  if (mp.role === 'host') { for (const p of mp.players.values()) if (p.slot === slot) return p; return null; }
  return ((mp.lobby && mp.lobby.players) || []).find(p => (p.slot | 0) === slot) || null;
}
const mpColor = slot => { const p = mpSlotInfo(slot); return cleanColor(p && (p.color || p.c)) || MP_COLORS[slot] || '#999'; };
function mpCosFor(pid) {
  if (mp.role === 'host') { const p = mp.players.get(pid); return p ? { ...p.cos, color: p.color } : null; }
  const p = ((mp.lobby && mp.lobby.players) || []).find(q => q.pid === pid); return p ? cleanCos({ ...(p.cs || {}), color: p.c }) : null;
}
// "Same colour" means too close to tell apart at a glance, not just the identical value
function colorsClash(a, b) {
  const [r1, g1, b1] = hexRgb(a), [r2, g2, b2] = hexRgb(b), rm = (r1 + r2) / 2;
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2) < 110;
}
const mpColorOwner = (color, exceptPid) => [...mp.players.values()].find(p => p.pid !== exceptPid && p.color && colorsClash(p.color, color)) || null;
function mpFreeColor(want, exceptPid) {
  if (want && !mpColorOwner(want, exceptPid)) return want;
  for (const c of MP_COLORS) if (!mpColorOwner(c, exceptPid)) return c;
  for (let i = 0; i < 60; i++) { const c = hsvHex(rand() * 360, 0.75, 0.85); if (!mpColorOwner(c, exceptPid)) return c; }
  return MP_COLORS[0];
}
function mpSend(conn, o) { if (!conn) return; try { conn.send(o); mp.stats.out++; } catch (e) {} }
function mpBroadcast(o) { for (const p of mp.players.values()) if (p.conn) mpSend(p.conn, o); }
