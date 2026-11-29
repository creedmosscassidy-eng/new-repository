// Ricochet Brigade relay
// ----------------------
// A tiny WebSocket relay so players can reach each other through any firewall.
// The game host's browser still runs the match; this only forwards messages.
//
//   wss://<worker>/room/<CODE>?role=host     the game host (one per code)
//   wss://<worker>/room/<CODE>?role=client   players joining that code (max 4)
//
// Client -> relay : any JSON game message
// Relay  -> host  : {"relay":"msg","from":"<clientId>","data":<message>}
//                   {"relay":"join","id":"<clientId>"}   {"relay":"leave","id":"<clientId>"}
// Host   -> relay : {"to":"<clientId>" | "*", "data":<message>}   or   {"to":"<clientId>","kick":true}
// Relay  -> client: the host's <message> as-is, or {"relay":"host-left"}
// Both get        : {"relay":"ready", ...} on connect, or {"relay":"error","code":...} then a close.

const MAX_MESSAGE_BYTES = 16 * 1024;   // a full game snapshot is ~2-4 KB
const MAX_CLIENTS = 4;
const RATE = { host: { perSec: 120, burst: 240 }, client: { perSec: 60, burst: 120 } };
const CODE_RE = /^[A-Za-z]{4}$/;

const text = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '/health') return text('Ricochet Brigade relay is running.');
    const m = url.pathname.match(/^\/room\/([^/]+)$/);
    if (!m || !CODE_RE.test(m[1])) return text('Not found', 404);
    if (request.headers.get('Upgrade') !== 'websocket') return text('Expected a WebSocket upgrade', 426);
    const role = url.searchParams.get('role');
    if (role !== 'host' && role !== 'client') return text('role must be host or client', 400);
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    if (allowed.length && !allowed.includes(request.headers.get('Origin') || 'null')) return text('Origin not allowed', 403);
    const code = m[1].toUpperCase();
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
};

export class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.buckets = new Map();   // per-socket rate limit (in memory; resets if the room sleeps, which is fine)
  }

  open(tag) { return this.state.getWebSockets(tag).filter(ws => ws.readyState === 1 && (ws.deserializeAttachment() || {}).role === tag); }
  sendJSON(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch (e) { /* socket already gone */ } }

  async fetch(request) {
    const role = new URL(request.url).searchParams.get('role');
    const [client, server] = Object.values(new WebSocketPair());
    const reject = (code, msg) => {
      this.state.acceptWebSocket(server, ['rejected']);
      server.serializeAttachment({ role: 'rejected' });
      this.sendJSON(server, { relay: 'error', code, message: msg });
      server.close(4000, code);
      return new Response(null, { status: 101, webSocket: client });
    };

    if (role === 'host') {
      if (this.open('host').length) return reject('code-taken', 'Another game is already using this code.');
      this.state.acceptWebSocket(server, ['host']);
      server.serializeAttachment({ role: 'host' });
      this.sendJSON(server, { relay: 'ready', role: 'host' });
    } else {
      const host = this.open('host')[0];
      if (!host) return reject('no-host', 'No game is hosting this code.');
      if (this.open('client').length >= MAX_CLIENTS) return reject('full', 'This game is full.');
      const id = 'c' + crypto.randomUUID().slice(0, 8);
      this.state.acceptWebSocket(server, ['client']);
      server.serializeAttachment({ role: 'client', id });
      this.sendJSON(server, { relay: 'ready', role: 'client', id });
      this.sendJSON(host, { relay: 'join', id });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  allow(ws, role) {
    const lim = RATE[role]; const now = Date.now();
    let b = this.buckets.get(ws);
    if (!b) { b = { tokens: lim.burst, at: now, dropped: 0 }; this.buckets.set(ws, b); }
    b.tokens = Math.min(lim.burst, b.tokens + (now - b.at) / 1000 * lim.perSec); b.at = now;
    if (b.tokens >= 1) { b.tokens -= 1; return true; }
    if (++b.dropped > lim.burst * 4) { try { ws.close(4008, 'rate-limited'); } catch (e) {} }   // persistent flooding
    return false;
  }

  async webSocketMessage(ws, message) {
    const att = ws.deserializeAttachment() || {};
    if (att.role !== 'host' && att.role !== 'client') return;
    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    if (raw.length > MAX_MESSAGE_BYTES) { this.sendJSON(ws, { relay: 'error', code: 'too-big', message: 'Message too large.' }); return; }
    if (!this.allow(ws, att.role)) return;
    let msg; try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;

    if (att.role === 'client') {
      const host = this.open('host')[0];
      if (host) this.sendJSON(host, { relay: 'msg', from: att.id, data: msg });
      return;
    }
    // from the host
    const to = msg.to;
    if (typeof to !== 'string') return;
    const targets = this.open('client').filter(c => to === '*' || (c.deserializeAttachment() || {}).id === to);
    if (msg.kick) { for (const c of targets) { try { c.close(4003, 'removed by host'); } catch (e) {} } return; }
    if (msg.data === undefined) return;
    const out = JSON.stringify(msg.data);
    for (const c of targets) { try { c.send(out); } catch (e) {} }
  }

  async webSocketClose(ws, code, reason) { this.gone(ws); try { ws.close(1000, 'bye'); } catch (e) {} }
  async webSocketError(ws) { this.gone(ws); }

  gone(ws) {
    this.buckets.delete(ws);
    const att = ws.deserializeAttachment() || {};
    if (att.role === 'client') {
      const host = this.open('host')[0];
      if (host) this.sendJSON(host, { relay: 'leave', id: att.id });
    } else if (att.role === 'host') {
      if (this.open('host').some(h => h !== ws)) return;   // a newer host socket is live
      for (const c of this.open('client')) { this.sendJSON(c, { relay: 'host-left' }); try { c.close(1000, 'host left'); } catch (e) {} }
    }
  }
}
