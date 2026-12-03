'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------------------------------------------------------------- net layer
function mpNewCode() { let s = ''; for (let i = 0; i < 4; i++) s += MP_CODE_ALPHABET[Math.floor(rand() * MP_CODE_ALPHABET.length)]; return s; }
let peerLoad = null;
function loadPeerJS() {
  if (window.Peer) return Promise.resolve(true);
  if (peerLoad) return peerLoad;
  peerLoad = new Promise(res => {
    const s = document.createElement('script'); s.src = PEERJS_URL; s.async = true;
    s.onload = () => res(!!window.Peer); s.onerror = () => { peerLoad = null; res(false); };
    document.head.appendChild(s); setTimeout(() => res(!!window.Peer), 8000);
  });
  return peerLoad;
}
// same-browser transport (BroadcastChannel): lets you test with several windows on one computer, no internet needed
function makeLocalHost(code, onConn) {
  const bc = new BroadcastChannel('rbrig-net-' + code), conns = new Map();
  bc.onmessage = e => {
    const m = e.data; if (!m || m.to !== 'host' || typeof m.from !== 'string') return;
    const d = m.d || {};
    if (d.t === '__probe') { bc.postMessage({ from: 'host', to: m.from, d: { t: '__probe_ok' } }); return; }
    if (d.t === '__open') {
      if (conns.has(m.from)) return;
      const c = { kind: 'local', send: o => bc.postMessage({ from: 'host', to: m.from, d: o }), close: () => { try { bc.postMessage({ from: 'host', to: m.from, d: { t: '__close' } }); } catch (e) {} conns.delete(m.from); }, onmessage: null, onclose: null };
      conns.set(m.from, c); onConn(c); return;
    }
    const c = conns.get(m.from); if (!c) return;
    if (d.t === '__close') { conns.delete(m.from); if (c.onclose) c.onclose(); return; }
    if (c.onmessage) c.onmessage(d);
  };
  return { close() { for (const c of [...conns.values()]) c.close(); try { bc.close(); } catch (e) {} } };
}
function localJoin(code, timeoutMs = 450) {
  return new Promise(res => {
    let bc; try { bc = new BroadcastChannel('rbrig-net-' + code); } catch (e) { res(null); return; }
    const cid = 'c' + Math.random().toString(36).slice(2, 10); let done = false;
    const conn = { kind: 'local', send: o => bc.postMessage({ from: cid, to: 'host', d: o }), close() { try { bc.postMessage({ from: cid, to: 'host', d: { t: '__close' } }); bc.close(); } catch (e) {} }, onmessage: null, onclose: null };
    bc.onmessage = e => {
      const m = e.data; if (!m || m.to !== cid) return; const d = m.d || {};
      if (d.t === '__probe_ok') { if (!done) { done = true; bc.postMessage({ from: cid, to: 'host', d: { t: '__open' } }); res(conn); } return; }
      if (d.t === '__close') { try { bc.close(); } catch (e) {} if (conn.onclose) conn.onclose(); return; }
      if (conn.onmessage) conn.onmessage(d);
    };
    bc.postMessage({ from: cid, to: 'host', d: { t: '__probe' } });
    setTimeout(() => { if (!done) { done = true; try { bc.close(); } catch (e) {} res(null); } }, timeoutMs);
  });
}
function wrapPeerConn(dc) {
  const c = { kind: 'online', send: o => { if (dc.open) dc.send(o); }, close: () => { try { dc.close(); } catch (e) {} }, onmessage: null, onclose: null };
  let closed = false; const fireClose = () => { if (closed) return; closed = true; if (c.onclose) c.onclose(); };
  dc.on('data', d => { if (c.onmessage) c.onmessage(d); });
  dc.on('close', fireClose); dc.on('error', fireClose);
  return c;
}
// ---- connection servers ----
// STUN servers let each browser discover its public address so two routers can connect directly.
// When a firewall/router blocks that, traffic must go through a TURN relay. PeerJS's free relay is
// included but often busy; players can add their own free relay in Connection settings.
const STUN_SERVERS = ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
function mpRelay() { try { const r = JSON.parse(store.get('rb_turn') || 'null'); return r && Array.isArray(r.urls) && r.urls.length ? r : null; } catch (e) { return null; } }
function mpIceServers() {
  const list = [{ urls: STUN_SERVERS }];
  const relay = mpRelay();
  if (relay) list.push({ urls: relay.urls, username: relay.username || '', credential: relay.credential || '' });
  list.push({ urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' });
  return list;
}
const peerOptions = () => ({ debug: 0, config: { iceServers: mpIceServers() } });
// after a connection opens, find out whether it is direct or going through a relay (shown in Net debug)
function mpDetectRoute(dc, c) {
  setTimeout(async () => {
    try {
      const pc = dc.peerConnection; if (!pc) return;
      const stats = await pc.getStats(); let pair = null;
      stats.forEach(s => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId); });
      if (!pair) stats.forEach(s => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s; });
      const local = pair && stats.get(pair.localCandidateId), remote = pair && stats.get(pair.remoteCandidateId);
      const relayed = (local && local.candidateType === 'relay') || (remote && remote.candidateType === 'relay');
      c.route = pair ? (relayed ? 'relay (TURN)' : 'direct') : 'unknown';
    } catch (e) { c.route = 'unknown'; }
  }, 1200);
}
async function onlineHost(code, onConn) {
  if (!await loadPeerJS()) throw { type: 'no-lib' };
  return new Promise((res, rej) => {
    const peer = new window.Peer(PEER_PREFIX + code, peerOptions()); let opened = false;
    peer.on('open', () => { opened = true; res({ peer, close() { try { peer.destroy(); } catch (e) {} } }); });
    peer.on('connection', dc => { dc.on('open', () => { const c = wrapPeerConn(dc); mpDetectRoute(dc, c); onConn(c); }); });
    peer.on('error', err => { if (!opened) { try { peer.destroy(); } catch (e) {} rej(err); } else mpLobbyStatus('Online: ' + (err.type || 'network problem')); });
    peer.on('disconnected', () => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) {} });   // keep the room code registered
    setTimeout(() => { if (!opened) { try { peer.destroy(); } catch (e) {} rej({ type: 'timeout' }); } }, 10000);
  });
}
async function onlineJoin(code) {
  if (!await loadPeerJS()) throw { type: 'no-lib' };
  return new Promise((res, rej) => {
    const peer = new window.Peer(peerOptions()); let settled = false, signalled = false;
    const fail = e => { if (settled) return; settled = true; try { peer.destroy(); } catch (_) {} rej(e); };
    peer.on('error', fail);
    peer.on('open', () => {
      signalled = true;                         // matchmaking server reached
      const dc = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
      dc.on('open', () => {
        if (settled) return; settled = true;
        const c = wrapPeerConn(dc), close = c.close; c.close = () => { close(); setTimeout(() => { try { peer.destroy(); } catch (e) {} }, 200); };
        mpDetectRoute(dc, c); res(c);
      });
      dc.on('error', () => fail({ type: 'ice-failed' }));
      // the host exists (no 'peer-unavailable'), so a failure from here on is the direct link being blocked
      const watch = setInterval(() => {
        if (settled) { clearInterval(watch); return; }
        const st = dc.peerConnection && dc.peerConnection.iceConnectionState;
        if (st === 'failed') { clearInterval(watch); fail({ type: 'ice-failed' }); }
      }, 300);
    });
    setTimeout(() => fail({ type: signalled ? 'ice-failed' : 'signal-timeout' }), 15000);
  });
}
// ---- relay transport: a WebSocket server passes messages, so it works through any firewall ----
const relayUrl = (code, role) => `${RELAY_URL}/room/${code}?role=${role}`;
function relayHost(code, onConn) {
  return new Promise((res, rej) => {
    let ws; try { ws = new WebSocket(relayUrl(code, 'host')); } catch (e) { rej({ type: 'relay-down' }); return; }
    const clients = new Map(); let ready = false, closedByUs = false;
    const timer = setTimeout(() => { if (!ready) { try { ws.close(); } catch (e) {} rej({ type: 'relay-timeout' }); } }, 8000);
    const out = o => { if (ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.relay === 'ready') { ready = true; clearTimeout(timer); res({ close() { closedByUs = true; try { ws.close(1000); } catch (e) {} } }); return; }
      if (m.relay === 'error') { if (!ready) { clearTimeout(timer); rej({ type: m.code === 'code-taken' ? 'unavailable-id' : 'relay-error' }); } return; }
      if (m.relay === 'join' && typeof m.id === 'string') {
        const id = m.id;
        const c = { kind: 'relay', route: 'relay', send: o => out({ to: id, data: o }), close: () => { clients.delete(id); out({ to: id, kick: true }); }, onmessage: null, onclose: null };
        clients.set(id, c); onConn(c); return;
      }
      if (m.relay === 'leave') { const c = clients.get(m.id); if (c) { clients.delete(m.id); if (c.onclose) c.onclose(); } return; }
      if (m.relay === 'msg') { const c = clients.get(m.from); if (c && c.onmessage) c.onmessage(m.data); }
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      clearTimeout(timer);
      if (!ready) { rej({ type: 'relay-down' }); return; }
      for (const c of [...clients.values()]) if (c.onclose) c.onclose();
      clients.clear();
      if (!closedByUs && mp.active && mp.role === 'host') { mp.relay = null; mp.transport = mpTransportLabel(); mpRenderLobby(); mpLobbyStatus('Lost connection to the relay server. Players using it were disconnected.', true); }
    };
  });
}
function relayJoin(code) {
  return new Promise((res, rej) => {
    let ws; try { ws = new WebSocket(relayUrl(code, 'client')); } catch (e) { rej({ type: 'relay-down' }); return; }
    let settled = false;
    const c = { kind: 'relay', route: 'relay', send: o => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }, close: () => { try { ws.close(1000); } catch (e) {} }, onmessage: null, onclose: null };
    const fail = e => { if (settled) return; settled = true; clearTimeout(timer); try { ws.close(); } catch (_) {} rej(e); };
    const timer = setTimeout(() => fail({ type: 'relay-timeout' }), 8000);
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.relay === 'ready') { if (!settled) { settled = true; clearTimeout(timer); res(c); } return; }
      if (m.relay === 'error') { fail({ type: m.code === 'no-host' ? 'peer-unavailable' : m.code === 'full' ? 'relay-full' : 'relay-error' }); return; }
      if (m.relay === 'host-left') { if (c.onmessage) c.onmessage({ t: 'bye' }); return; }
      if (m.relay) return;
      if (c.onmessage) c.onmessage(m);
    };
    ws.onerror = () => {};
    ws.onclose = () => { if (!settled) fail({ type: 'relay-down' }); else if (c.onclose) c.onclose(); };
  });
}

function joinErrorText(e, code) {
  switch (e && e.type) {
    case 'peer-unavailable': return `No game found with code ${code}. Check the code, and that the host is still in the lobby.`;
    case 'relay-full': return 'That lobby is full (4/4 players).';
    case 'relay-down': case 'relay-timeout': case 'relay-error': return "Couldn't reach the game's relay server, and a direct connection didn't work either. Check your internet connection and try again.";
    case 'ice-failed': return mpRelay()
      ? 'Found the host, but even the relay couldn\'t connect you. Check the relay details in Connection settings match on both laptops, or try having the other player host.'
      : 'Found the host, but your routers or firewalls blocked a direct connection. Add a free relay in Multiplayer → Connection settings (on both laptops), or try having the other player host.';
    case 'signal-timeout': case 'timeout': return "Couldn't reach the online matchmaking server in time. Check both laptops are online, and that no VPN or school/work network is blocking it. Run Connection settings → Test my connection.";
    case 'no-lib': return "Online play couldn't load. Check your internet connection.";
    case 'network': case 'server-error': case 'socket-error': case 'socket-closed': return "Couldn't reach the online matchmaking server. Check your internet and try again.";
    case 'browser-incompatible': return "This browser doesn't support online play. Try Chrome, Edge or Firefox.";
    default: return "Couldn't connect to the host. Your network may block direct connections between players.";
  }
}

// ---------------------------------------------------------------- Claude room transport
// When the game runs as a published Claude Artifact, players share a named room on Claude's servers.
// Each side keeps ONE state object in its room "presence": the host publishes lobby/round/snapshot,
// each client publishes its name + controls. Latest value wins, so nothing piles up, and no
// connection goes directly between players: firewalls and routers can't block it.
let roomApi = null;
const inArtifact = !!(window.claude && typeof window.claude.use === 'function');   // published on claude.ai
const roomReady = inArtifact ? window.claude.use('room').then(r => (roomApi = r || null)).catch(() => null) : Promise.resolve(null);
const roomName = code => 'rb-' + String(code).toLowerCase();
const presenceBytes = o => { try { return new TextEncoder().encode(JSON.stringify(o)).length; } catch (e) { return 1e9; } };
async function roomHostOpen(code) {
  let named; try { named = await roomApi.join(roomName(code)); } catch (e) { return null; }
  await new Promise(r => setTimeout(r, 1200));     // someone already hosting this code?
  if (named.peers().some(p => !p.isMe && p.presence && p.presence.rb && p.presence.rb.role === 'host')) { try { await named.leave(); } catch (e) {} return { taken: true }; }
  return { named, recs: new Map(), dirty: true, lastFlush: 0,
    state: { v: MP_VERSION, role: 'host', code, wel: {}, rej: {}, ack: {} },
    close() { this.named.presence({ rb: { ...this.state, bye: 1 } }).catch(() => {}); setTimeout(() => this.named.leave().catch(() => {}), 300); } };
}
// host -> everyone: fold an outgoing message into the host's shared state
function roomHostOut(o, peer) {
  const h = mp.roomHost; if (!h || !o) return; const st = h.state;
  switch (o.t) {
    case 'lobby': st.lobby = { code: o.code, bo: o.bo, md: o.md, phase: o.phase, players: o.players }; if (o.phase === 'lobby') { st.rd = null; st.s = null; st.end = null; } break;
    case 'rd': st.rd = { rd: o.rd, md: o.md, mi: o.mi, rx: o.rx, en: o.en, g: o.g, gv: o.gv, sp: o.sp, bo: o.bo, wins: o.wins }; st.end = null; break;
    case 's': { const s = { ...o }; if (s.g) { st.rd = { ...(st.rd || {}), g: s.g, gv: s.gv }; delete s.g; } s.fe = (s.fe || []).slice(-4); st.s = s; break; }
    case 'end': st.end = { w: o.w, sc: o.sc }; break;
    case 'welcome': if (peer) st.wel[peer] = o.pid; break;
    case 'reject': if (peer) st.rej[peer] = o.reason; break;
    case 'bye': st.bye = 1; break;
    default: return;
  }
  h.dirty = true;
}
function roomHostFlush(now) {
  const h = mp.roomHost; if (!h || !h.dirty || now - h.lastFlush < 1 / 30) return;
  h.dirty = false; h.lastFlush = now;
  let st = h.state;
  if (presenceBytes({ rb: st }) > 3900 && st.s) st = { ...st, s: { ...st.s, fe: [] } };                                   // stay under the 4 KiB limit
  if (presenceBytes({ rb: st }) > 3900 && st.s) st = { ...st, s: { ...st.s, bl: st.s.bl.slice(0, 12), mn: st.s.mn.slice(0, 6) } };
  h.named.presence({ rb: st }).catch(() => {});
  mp.stats.out++;
}
// everyone -> host: turn each client's shared state into the usual hello / input / name messages
function roomHostPoll(now) {
  const h = mp.roomHost; if (!h) return;
  const seen = new Set();
  for (const p of h.named.peers()) {
    if (p.isMe) continue;
    const rb = p.presence && p.presence.rb; if (!rb || rb.role !== 'client') continue;
    seen.add(p.peer);
    let rec = h.recs.get(p.peer);
    if (!rec) {
      const peer = p.peer, conn = { kind: 'room', peer, send: o => roomHostOut(o, peer), close() {}, onmessage: null, onclose: null };
      mpOnClientConn(conn); rec = { conn, last: null, name: rb.name, ts: null }; h.recs.set(peer, rec);
      conn.onmessage({ t: 'hello', v: rb.v, name: rb.name });
    }
    if (rb === rec.last) continue;
    rec.last = rb;
    if (rb.name !== rec.name) { rec.name = rb.name; rec.conn.onmessage({ t: 'name', name: rb.name }); }
    if (rb.in) rec.conn.onmessage({ t: 'in', ...rb.in });
    if (Number.isFinite(rb.ts) && rb.ts !== rec.ts) { rec.ts = rb.ts; h.state.ack[p.peer] = rb.ts; h.dirty = true; }
    const pl = [...mp.players.values()].find(x => x.conn === rec.conn);
    if (pl && Number.isFinite(rb.rtt)) pl.ping = rb.rtt | 0;
  }
  for (const [peer, rec] of h.recs) {
    if (!seen.has(peer)) {     // left the room (closed the page, lost connection)
      h.recs.delete(peer); delete h.state.wel[peer]; delete h.state.rej[peer]; delete h.state.ack[peer]; h.dirty = true;
      if (rec.conn.onclose) rec.conn.onclose();
      continue;
    }
    const pl = [...mp.players.values()].find(x => x.conn === rec.conn); if (pl) pl.lastMsgAt = now;   // present = alive
  }
}
// client: find the host in the named room, then talk through presence
async function roomJoin(code) {
  let named; try { named = await roomApi.join(roomName(code)); } catch (e) { return null; }
  const host = await new Promise(res => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const h = named.peers().find(p => !p.isMe && p.presence && p.presence.rb && p.presence.rb.role === 'host');
      if (h || Date.now() - t0 > 4000) { clearInterval(iv); res(h || null); }
    }, 150);
  });
  if (!host) { try { await named.leave(); } catch (e) {} return null; }
  const state = { v: MP_VERSION, role: 'client', name: '', in: null, ts: 0, rtt: 0 };
  let dirty = true, lastFlush = 0;
  const conn = {
    kind: 'room', named, hostPeer: host.peer, onmessage: null, onclose: null, last: null, goneAt: 0,
    send(o) {
      if (o.t === 'hello') { state.name = o.name; state.v = o.v; }
      else if (o.t === 'in') state.in = { mx: o.mx, my: o.my, aim: o.aim, f: o.f, m: o.m };
      else if (o.t === 'name') state.name = o.name;
      else if (o.t === 'ping') { state.ts = o.ts; state.rtt = mp.rtt; }
      else if (o.t === 'bye') { named.leave().catch(() => {}); return; }
      else return;
      dirty = true;
    },
    close() { named.leave().catch(() => {}); },
    poll(now) {
      if (dirty && now - lastFlush >= 1 / 30) { dirty = false; lastFlush = now; named.presence({ rb: state }).catch(() => {}); mp.stats.out++; }
      const peers = named.peers(), me = peers.find(p => p.isMe && p.sameTab), h = peers.find(p => p.peer === conn.hostPeer);
      if (!h) {   // host gone from the room for a few seconds = host left
        if (!conn.goneAt) conn.goneAt = now;
        if (now - conn.goneAt > 2.5 && conn.onclose) { const f = conn.onclose; conn.onclose = null; f(); }
        return;
      }
      conn.goneAt = 0; mp.lastMsgAt = now;
      const rb = h.presence && h.presence.rb; if (!rb || rb === conn.last) return;
      conn.last = rb; mp.stats.in++;
      const deliver = d => { if (conn.onmessage) conn.onmessage(d); };
      const myPeer = me && me.peer;
      if (rb.bye) { deliver({ t: 'bye' }); return; }
      if (myPeer && rb.rej && rb.rej[myPeer]) { deliver({ t: 'reject', reason: rb.rej[myPeer] }); return; }
      if (myPeer && rb.wel && rb.wel[myPeer] && !mp.welcomed) deliver({ t: 'welcome', pid: rb.wel[myPeer] });
      if (myPeer && rb.ack && Number.isFinite(rb.ack[myPeer]) && rb.ack[myPeer] !== conn.lastAck) { conn.lastAck = rb.ack[myPeer]; mp.rtt = Math.round((now - rb.ack[myPeer]) * 1000); }
      if (rb.lobby && rb.lobby !== conn.lastLobby) { conn.lastLobby = rb.lobby; deliver({ t: 'lobby', ...rb.lobby }); }
      if (rb.rd && rb.rd !== conn.lastRd) {
        const prev = conn.lastRd; conn.lastRd = rb.rd;
        if (!prev || prev.rd !== rb.rd.rd || mp.round !== rb.rd.rd) deliver({ t: 'rd', ...rb.rd });
        else if (rb.rd.gv !== mp.lastGv) mpApplyGrid(rb.rd.g, rb.rd.gv);    // crates destroyed this round
      }
      if (rb.s && rb.s !== conn.lastS) { conn.lastS = rb.s; deliver({ t: 's', ...rb.s }); }
      if (rb.end && rb.end !== conn.lastEnd) { conn.lastEnd = rb.end; deliver({ t: 'end', ...rb.end }); }
    },
  };
  return conn;
}
