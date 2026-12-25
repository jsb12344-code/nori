/* 자동차 놀이 : 인터넷 없이 열기. 같은 주소의 파일만 다루고 밖으로는 아무것도 보내지 않는다 */
const VER = 'abe200a03f', SHELL = ["./", "manifest.webmanifest", "voices/voices.json", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"], NS = 'juhan ' + new URL(registration.scope).pathname, SH = NS + ' shell ', SC = SH + VER, VC = NS + ' voices'; /* 같은 주소의 다른 앱 것을 지우지 않게 경로를 이름에 넣는다 */
const at = u => new URL(u, registration.scope).href;
const key = (id, v) => at(`voices/${encodeURIComponent(id)}.pack?v=${v}`);
const idOf = u => { const m = /\/voices\/([^/]+)\.pack$/.exec(new URL(u).pathname); return m && decodeURIComponent(m[1]); };
const shell = async u => (await caches.open(SC)).match(at(u));
const voices = async () => { const r = await shell('voices/voices.json'); return r ? (await r.json()).voices : []; };

/* 새 판은 받아만 두고 기다린다(skipWaiting 없음). 목소리는 여기서 받지 않는다 */
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SC);
  await Promise.all(SHELL.map(async u => { const r = await fetch(at(u), { cache: 'reload' }); if (!r.ok) throw new Error(u); const b = await r.blob();
    /* 덜 올라간 새 판(옛 화면 + 새 sw.js)은 받지 않고 다음에 다시 */
    if ((u === './' || u === 'voices/voices.json') && !(await b.text()).includes(VER)) throw new Error('old ' + u);
    await c.put(at(u), new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } })); }));
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(SH) && k !== SC) await caches.delete(k);
  const ids = (await voices()).map(v => v.id), c = await caches.open(VC);
  for (const r of await c.keys()) if (!ids.includes(idOf(r.url))) await c.delete(r);
  await self.clients.claim();
})()));

/* 목소리 하나 내려받기. 같은 것을 동시에 두 번 받지 않는다 */
const busy = new Map();
function load(v) {
  let b = busy.get(v.id); if (b) return b;
  b = { subs: new Set() }; busy.set(v.id, b);
  b.job = (async () => {
    const r = await fetch(key(v.id, v.v)); if (!r.ok || !r.body) throw new Error('pack ' + r.status);
    const rd = r.body.getReader(), parts = []; let got = 0, last = -1;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; const p = Math.floor(got / v.bytes * 100); if (p !== last) { last = p; b.subs.forEach(s => s.postMessage({ p: Math.min(1, got / v.bytes) })); } }
    if (got !== v.bytes) throw new Error('pack size');
    const blob = new Blob(parts, { type: 'application/octet-stream' }); let ok = true;
    try { const c = await caches.open(VC), k = key(v.id, v.v); await c.put(k, new Response(blob)); for (const q of await c.keys()) if (idOf(q.url) === v.id && q.url !== k) await c.delete(q); } catch (e) { ok = false; }
    return { blob, ok };
  })().finally(() => busy.delete(v.id));
  return b;
}
async function pack(id, req) {
  const v = (await voices()).find(x => x.id === id); if (!v) return fetch(req);
  const c = await caches.open(VC), hit = await c.match(key(id, v.v)); if (hit) return hit;
  /* 새 묶음을 받는 동안에는 전에 받은 것을 그대로 쓴다 */
  for (const q of await c.keys()) if (idOf(q.url) === id) return c.match(q);
  try { return new Response((await load(v).job).blob); } catch (e) { return Response.error(); }
}
self.addEventListener('message', e => {
  const m = e.data || {}, port = e.ports[0];
  if (m.t === 'skip') self.skipWaiting();
  if (m.t === 'pack' && port) e.waitUntil((async () => {
    let ok = false;
    try { const v = (await voices()).find(x => x.id === m.id); if (v) { if (await (await caches.open(VC)).match(key(v.id, v.v))) ok = true; else { const b = load(v); b.subs.add(port); ok = (await b.job).ok; } } } catch (x) {}
    port.postMessage({ ok });
  })());
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || !r.url.startsWith(registration.scope)) return;
  const u = new URL(r.url), p = u.pathname.slice(new URL(registration.scope).pathname.length), id = idOf(r.url);
  if (id && p.startsWith('voices/')) return e.respondWith(pack(id, r));
  const f = p === '' || p === 'index.html' ? './' : p;
  if (SHELL.includes(f)) e.respondWith(shell(f).then(h => h || fetch(r)));
});
