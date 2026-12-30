// board.js: this Room's side of the public project board. Nothing here contacts the board until the owner opens it.
// The board sees a name the owner picks, a random key, and the answers sent back. Work from it runs on the processor or the
// local AIs only (recipes.js can reach nothing else): subscriptions and paid sign-ins are never used for it.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
module.exports = function makeBoard(H) {   // H: { DATA, url, sources(), hash(url) -> {sha,size}, sys, tell, changed }
  const FILE = path.join(H.DATA, 'board.json'); let S = { key: '', name: '', projects: {}, sent: {} }; try { S = Object.assign(S, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch (e) {}
  const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(S, null, 1)); fs.renameSync(FILE + '.tmp', FILE); };
  let list = null, me = null, at = 0;
  const txt = (s, n) => String(s === undefined || s === null ? '' : s).replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, ' ').slice(0, n), num = n => Number.isFinite(+n) ? +n : 0;
  async function call(p, body) {
    if (!H.url) throw new Error('The project board is not open yet.');
    let r, j; try { r = await fetch(H.url + p, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000), redirect: 'error' } : { signal: AbortSignal.timeout(10000), redirect: 'error' }); j = await r.json(); } catch (e) { throw new Error('The project board did not answer. Try again in a minute.'); }
    if (!r.ok) throw new Error(txt(j.err, 200) || 'The board said no.'); return j;
  }
  const project = p => ({ id: /^p\d{1,9}$/.test(p.id) ? p.id : '', name: txt(p.name, 60), about: txt(p.about, 600), who: txt(p.who, 80), link: /^https:\/\//.test(p.link) ? txt(p.link, 300) : '', kind: p.kind === 'paid' ? 'paid' : 'volunteer', rate: txt(p.rate, 60), example: p.example === true, sources: (Array.isArray(p.sources) ? p.sources : []).slice(0, 5).map(x => txt(x, 300)), helpers: num(p.helpers), pieces: num(p.pieces), work: (Array.isArray(p.work) ? p.work : []).slice(0, 20).map(w => ({ title: txt(w.title, 140), kind: txt(w.kind, 80), total: num(w.total), done: num(w.done), min: w.min && typeof w.min === 'object' ? Object.fromEntries(['cores', 'ram', 'vram', 'ais'].filter(k => num(w.min[k]) > 0).map(k => [k, num(w.min[k])])) : null })) });
  async function look() { if (Object.keys(S.sent).length) await collect().catch(() => {}); const r = await call('/v1/projects'); list = (Array.isArray(r.projects) ? r.projects : []).slice(0, 500).map(project).filter(p => p.id); if (S.key) me = await call('/v1/me', { key: S.key }).then(m => ({ barred: txt(m.barred, 300), appealed: !!m.appealed, missed: num(m.missed), nameWaits: !!m.nameWaits, name: txt(m.name, 40), show: !!m.show, karma: num(m.karma), pieces: num(m.pieces), by: (m.by || []).slice(0, 50).map(x => ({ name: txt(x.name, 60), karma: num(x.karma) })), projects: (m.projects || []).slice(0, 20).map(p => ({ id: p.id, name: txt(p.name, 60), state: txt(p.state, 20), why: txt(p.why, 200) })) })).catch(() => me); at = Date.now(); H.changed(); }
  async function helper(name) { if (S.key) return S.key; const r = await call('/v1/helper', { name: txt(name, 40) || 'A helper' }); if (!/^[0-9a-f]{64}$/.test(r.key)) throw new Error('The board answered oddly.'); S.key = r.key; S.name = txt(r.name, 40); save(); return S.key; }
  // a mind's work order for one of this Room's own listed projects, after the owner said yes
  async function post(id, order, files) {
    const p = S.projects[id]; if (!p) throw new Error('this Room does not run that project'); const out = []; for (const f of files) out.push(Object.assign({ url: f.url, name: f.name }, await H.hash(f.url)));
    const r = await call('/v1/host', { project: id, host: p.host, do: 'order', order, files: out }); S.sent[id + '.' + r.id] = { title: txt(order.title, 140), at: Date.now() }; save(); return id + '.' + r.id;
  }
  async function collect() {   // finished answers come home on their own
    for (const id of [...new Set(Object.keys(S.sent).map(k => k.split('.')[0]))]) { const p = S.projects[id]; if (!p) continue; const st = await call('/v1/host', { project: id, host: p.host });
      for (const d of st.done || []) { const k = id + '.' + d.id; if (!S.sent[k] || !/^W\d+$/.test(d.id)) continue; const r = await call('/v1/host', { project: id, host: p.host, do: 'result', id: d.id }), dir = path.join(H.DATA, 'work-results'), f = path.join(dir, 'board-' + id + '-' + d.id + '.json'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify(r.result, null, 1)); const note = 'The helpers finished "' + S.sent[k].title + '" from the project board. Results: ' + f; delete S.sent[k]; save(); H.sys(note); H.tell(note + '\nStrangers\' computers did this work. Two households agreed on each answer, but check it makes sense before you rely on it.', true); } }
  }
  setInterval(() => { if (Object.keys(S.sent).length) collect().catch(() => {}); }, 5 * 60000).unref();
  async function act(b) {
    if (b.do === 'board') await look();
    else if (b.do === 'board-me') { me = null; await call('/v1/me', Object.assign({ key: await helper(b.name) }, b.name !== undefined ? { name: b.name } : {}, typeof b.show === 'boolean' ? { show: b.show } : {}, typeof b.appeal === 'string' ? { appeal: b.appeal } : {})); await look(); }
    else if (b.do === 'board-post') { const key = await helper(b.helper), r = await call('/v1/project', { key, org: b.org, name: b.name, about: b.about, who: b.who, link: b.link, contact: b.contact, sources: b.sources }); S.projects[r.id] = { host: r.host, name: txt(b.name, 60) }; save(); await look(); }
    else if (b.do === 'board-ask') await call('/v1/request', { org: b.org, who: b.who, about: b.about, when: b.when, link: b.link, contact: b.contact });   // a request for help: no sign-up needed
    else if (b.do === 'board-leave') { if (S.key) await call('/v1/leave', { key: S.key }); S = { key: '', name: '', projects: {}, sent: {} }; me = null; save(); }
    H.changed();
  }
  return { act, helper, post, collect, runs: id => Object.hasOwn(S.projects, id), url: () => H.url, find: id => (list || []).find(p => p.id === id), out: () => ({ ready: !!H.url, joined: !!S.key, name: S.name, list, me, at, mine: Object.entries(S.projects).map(([id, p]) => ({ id, name: p.name })) }) };
};
