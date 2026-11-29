# Ricochet Brigade relay

A small WebSocket relay that passes multiplayer messages between players, so games connect through any
firewall or router. The host's browser still runs the match; the relay only forwards messages.

It runs on Cloudflare Workers with one Durable Object per room code. The free Workers plan is enough for
casual play.

## Run it locally

```
cd relay
npm install
npx wrangler dev
```

It listens on `http://localhost:8787`. Open the game with `?relay=ws://localhost:8787` added to its address
(add `&online=1` too if you want to skip the same-browser shortcut when testing with two tabs).

## Deploy

```
cd relay
npm install
npx wrangler login      # opens a browser to sign in to your Cloudflare account
npx wrangler deploy
```

Wrangler prints the address, e.g. `https://ricochet-relay.<your-subdomain>.workers.dev`.
Put it in `RELAY_URL` near the top of the multiplayer code in `../index.html`, with `wss://` instead of `https://`:

```js
const RELAY_URL_DEFAULT = 'wss://ricochet-relay.<your-subdomain>.workers.dev';
```

### Lock it to your site (recommended once the site is live)

In `wrangler.toml`, set `ALLOWED_ORIGINS` to your site's address(es), then deploy again:

```toml
ALLOWED_ORIGINS = "https://yourname.github.io,null"
```

`null` lets people who open the game as a downloaded file still connect.

## Protocol

| Direction | Message |
|---|---|
| connect | `wss://<relay>/room/<CODE>?role=host` or `?role=client` |
| relay → both | `{"relay":"ready",...}` or `{"relay":"error","code":"code-taken" / "no-host" / "full" / "too-big"}` |
| client → relay | any JSON game message |
| relay → host | `{"relay":"msg","from":"<id>","data":...}`, `{"relay":"join","id":...}`, `{"relay":"leave","id":...}` |
| host → relay | `{"to":"<id>" or "*","data":...}`, or `{"to":"<id>","kick":true}` |
| relay → client | the host's message as-is, or `{"relay":"host-left"}` |

Limits: one host per code, 4 clients per room, 16 KB per message, about 120 messages/s for the host and
60/s per client (bursts allowed).
