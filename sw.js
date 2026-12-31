/* Kevarcade's offline helper (a service worker). Only browsers that chose "Get the app" have it: shared/offline.js
 * registers it and does the downloading; this file just answers requests.
 *   - Online: everything still comes fresh from the site, and the kept copy is refreshed as it goes by.
 *   - No internet (or the site takes over 4 s): the kept copy is used.
 *   - High scores sent with no internet are kept (cache kg-outbox, best per board) and sent later by offline.js.
 * Never handled here: /admin, other /api calls, and anything with the header x-kg-sync or ?ping (offline.js talking to the site).
 * TO SWITCH IT ALL OFF: replace this file with one that deletes the caches and calls registration.unregister(). */
const CACHE = 'kg-offline', OUT = 'kg-outbox', WAIT = 4000;
let slowUntil = 0;                                   // after one slow or failed try, use the kept copies for 20 s
addEventListener('install', () => skipWaiting());
addEventListener('message', e => { if (e.data === 'net-ok') slowUntil = 0; });   // the homepage just heard from the site
addEventListener('activate', e => e.waitUntil(clients.claim()));

const kept = async req => { const c = await caches.open(CACHE); return await c.match(req) || await c.match(req, { ignoreSearch: true }); };
const keep = (req, res) => { if (res.status === 200 && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => { }); } return res; };

async function answer(e) {
  const req = e.request;
  // a page's own update check asks for a fresh copy, so it never settles for a slow-network shortcut while online
  if (!navigator.onLine || Date.now() < slowUntil) { const c = await kept(req); if (c) { e.waitUntil(fetch(req.url, { cache: 'no-store' }).then(r => { slowUntil = 0; keep(req, r); }).catch(() => { })); return c; } }   // and see quietly if the site is back
  let answered = false; const net = fetch(req).then(r => { answered = true; slowUntil = 0; return keep(req, r); });
  try {
    const c = kept(req);
    const late = new Promise(done => setTimeout(async () => { if (answered) return; const x = await c; if (x) { slowUntil = Date.now() + 20000; done(x); } }, WAIT));
    return await Promise.race([net, late]);
  } catch (err) {
    slowUntil = Date.now() + 20000;
    const c = await kept(req); if (c) return c;
    if (req.mode === 'navigate') return new Response(SORRY, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    throw err;
  } finally { net.catch(() => { }); }
}
const font = async req => await kept(req) || fetch(req);

const SORRY = `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No internet · Kevarcade</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;text-align:center;padding:24px;box-sizing:border-box;background:radial-gradient(130% 70% at 50% 0,#c2550f,#5a1f05 60%,#2a0d03);color:#fff4e0;font:600 1.1rem/1.5 system-ui,sans-serif}
a{display:inline-block;margin-top:18px;background:#ffd23f;color:#2a1d00;text-decoration:none;font-weight:800;padding:14px 26px;border-radius:999px}p{max-width:26em}</style>
<div><div style="font-size:3.4rem">🔌</div><h1>This one needs the internet</h1><p>It isn’t saved on this device yet. Plenty of others are, though.</p><a href="/">🕹️ Back to the arcade</a></div></html>`;

// a score with no internet: keep the best one per board and player
async function score(req) {
  const copy = req.clone();
  try { return await fetch(req); } catch (e) {
    try {
      const b = await copy.json(), c = await caches.open(OUT), k = new URL(req.url).pathname + '?uid=' + encodeURIComponent(b.uid), old = await c.match(k).then(r => r && r.json());
      if (typeof b.score === 'number' && !(old && old.score >= b.score)) await c.put(k, new Response(JSON.stringify(b), { headers: { 'Content-Type': 'application/json' } }));
    } catch (x) { }
    return new Response('{"error":"offline","kept":true}', { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.headers.get('x-kg-sync') || u.searchParams.has('ping')) return;
  if (u.origin === location.origin) {
    if (u.pathname.startsWith('/api/')) {
      if (r.method === 'POST' && /^\/api\/scores\/(?!live\/|arena\/)[a-z0-9-]+\/[a-z0-9-]+$/.test(u.pathname)) e.respondWith(score(r));
      return;
    }
    if (r.method !== 'GET' || u.pathname.startsWith('/admin') || u.pathname.includes('/admin/')) return;
    e.respondWith(answer(e));
  } else if (r.method === 'GET' && (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com')) e.respondWith(font(r));
});
