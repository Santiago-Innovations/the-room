// news.js: one open line to a board or to another Room, so this Room hears of something the moment it happens instead of at its next
// look. The line only ever says that something changed, never what. An older other side does not know it: then the timers do the work.
'use strict';
module.exports = function keepLine(o) {   // o: { on() -> bool, url() -> address, body() -> object, changed() }
  let busy = false, next = 0, fails = 0, seen; const ctl = { stop: null };
  async function go() {
    if (busy || Date.now() < next || !o.on()) return; busy = true;
    try {
      const r = await fetch(o.url(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({}, o.body(), seen === undefined ? {} : { seen })), signal: AbortSignal.timeout(40000), redirect: 'error' });
      if (r.status === 404) { next = Date.now() + 10 * 60000; return; } const j = await r.json(); if (!r.ok) throw new Error('no');
      const first = seen === undefined, news = j.v !== seen; seen = j.v; fails = 0; next = Date.now() + (+j.every > 0 ? Math.min(+j.every, 3600) * 1000 : 0); if (news && !first) o.changed(); else if (first) o.changed();
    } catch (e) { fails++; next = Date.now() + Math.min(120000, 1500 * 2 ** Math.min(fails, 7)); }
    finally { busy = false; if (o.on()) setTimeout(go, Math.max(50, next - Date.now())).unref(); }
  }
  setInterval(go, 2000).unref(); return { go };
};
