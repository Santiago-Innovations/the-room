// progress.js: where the minds think each goal stands, and what proves it.
// The owner sets the goals. A mind posts [[progress: goal | percent]] with where/next/proof lines. A number above 0 is
// saved only with proof the Room can find: a file that exists or a message that exists.
'use strict';
const fs = require('fs'), path = require('path');
const IMG = /\.(png|jpe?g|gif|webp|bmp)$/i;
const one = (s, n) => String(s || '').replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
module.exports = function makeProgress(H) {   // H: { DATA, name(id) -> seat name or null, hasMsg(n), changed(out), goalsChanged() }
  const FILE = path.join(H.DATA, 'progress.json');
  let S = { next: 1, goals: [], history: [] }; try { S = Object.assign(S, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch (e) {}
  const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(S, null, 1)); fs.renameSync(FILE + '.tmp', FILE); H.changed(out()); };
  const find = w => { w = String(w).trim().toLowerCase().replace(/^goal\s*/, '').replace(/^#/, '').replace(/\.$/, ''); const i = /^\d+$/.test(w) ? +w - 1 : -1; return S.goals[i] || S.goals.find(g => g.name.toLowerCase() === w) || (w.length > 3 && S.goals.find(g => g.name.toLowerCase().includes(w))) || null; };
  function proofOf(line) {
    const parts = line.split('|'), note = one(parts.slice(1).join('|'), 300);
    let ref = parts[0].trim().replace(/^\[[^\]]*\]\((.+)\)$/, '$1').replace(/^file:\/+/i, '').replace(/^["'`]+|["'`]+$/g, '').trim();
    const m = ref.match(/^#(\d+)$/); if (m) return H.hasMsg(+m[1]) ? { ref: '#' + m[1], note, kind: 'msg' } : null;
    if (!path.isAbsolute(ref)) return null; let st; try { st = fs.statSync(ref); } catch (e) { return null; }
    return { ref: path.resolve(ref), note, kind: st.isDirectory() ? 'folder' : IMG.test(ref) ? 'image' : 'file' };
  }
  function post(seatId, head, body) {   // returns what goes on the table in place of the block
    const hp = head.split('|'), g = find(hp[0] || ''), pct = parseInt(String(hp[1] || '').replace('%', ''), 10);
    if (!S.goals.length) return '(Progress not saved: no goals are set yet.)';
    if (!g) return '(Progress not saved: there is no goal "' + one(hp[0], 60) + '". The goals are: ' + S.goals.map((x, i) => (i + 1) + '. ' + x.name).join('; ') + '.)';
    if (!(pct >= 0 && pct <= 100)) return '(Progress not saved for "' + g.name + '": give a whole number from 0 to 100.)';
    const e = { pct, where: '', next: '', proofs: [], at: Date.now() }, bad = [];
    for (const l of String(body).split(/\r?\n/)) {
      const m = l.match(/^\s*[-*]?\s*\**(where|next|proof)\**\s*:\s*\**\s*(.+)$/i); if (!m) continue; const k = m[1].toLowerCase();
      if (k === 'proof') { if (e.proofs.length >= 8) continue; const p = proofOf(m[2]); if (p) e.proofs.push(p); else bad.push(one(m[2].split('|')[0], 120)); }
      else e[k] = one((e[k] ? e[k] + ' ' : '') + m[2], 500);
    }
    if (pct > 0 && !e.proofs.length) return '(Progress not saved for "' + g.name + '": a number above 0 needs proof the Room can find, as a full file path or a message number like #123.' + (bad.length ? ' Not found: ' + bad.join('; ') + '.' : '') + ')';
    const old = g.entries[seatId]; if (old && old.pct !== pct) e.was = old.pct;
    g.entries[seatId] = e; S.history.push({ at: e.at, goal: g.id, seat: seatId, pct }); S.history = S.history.slice(-600); save();
    return '**Goal ' + (S.goals.indexOf(g) + 1) + ', ' + g.name + ': ' + pct + '%**' + (e.was !== undefined ? ' (was ' + e.was + '%)' : '') + (e.where ? '\n- Where: ' + e.where : '') + (e.next ? '\n- Next: ' + e.next : '') + e.proofs.map(p => '\n- Proof: ' + p.ref + (p.note ? ' (' + p.note + ')' : '')).join('') + (bad.length ? '\n- Not counted as proof, the Room could not find it: ' + bad.join('; ') : '');
  }
  const TAG = /\[\[progress:([^\]\n]{1,160})\]\]([\s\S]*?)(?:\[\[\/progress\]\]|(?=\[\[progress:)|$)/gi;
  const scan = (seatId, text) => String(text).replace(TAG, (_, head, body) => '\n' + post(seatId, head, body) + '\n');
  function stamp(seatId, n) { let hit = false; for (const g of S.goals) { const e = g.entries[seatId]; if (e && !e.n && Date.now() - e.at < 60000) { e.n = n; hit = true; } }
    for (const h of S.history) if (h.seat === seatId && !h.n && Date.now() - h.at < 60000) { h.n = n; hit = true; } if (hit) save(); }
  function set(b) {   // from the page: the owner's goals
    if (b.do === 'add' || b.do === 'edit') {
      const name = one(b.name, 80), done = one(b.done, 400), due = /^\d{4}-\d\d-\d\d$/.test(b.due || '') ? b.due : ''; if (!name) return 'Give the goal a name.';
      if (b.do === 'add') { if (S.goals.length >= 12) return 'Up to 12 goals.'; S.goals.push({ id: 'g' + S.next++, name, done, due, entries: {} }); }
      else { const g = S.goals.find(x => x.id === b.id); if (!g) return 'That goal is gone.'; Object.assign(g, { name, done, due }); }
    } else if (b.do === 'remove') { if (!S.goals.some(x => x.id === b.id)) return 'That goal is gone.'; S.goals = S.goals.filter(x => x.id !== b.id); }
    else return 'no such thing';
    save(); H.goalsChanged(); return '';
  }
  async function refresh() {   // when the panel opens: is each proof still there?
    await Promise.all(S.goals.flatMap(g => Object.values(g.entries).flatMap(e => e.proofs.filter(p => p.kind !== 'msg').map(p => fs.promises.stat(p.ref).then(() => { p.gone = false; }, () => { p.gone = true; })))));
    return out();
  }
  // An estimate more than a day older than the newest one for that goal is marked old and no longer holds the headline number down.
  // the last time a goal's number really changed: the headline is the lowest estimate at the table
  const head = cur => { const es = Object.values(cur), newest = Math.max(...es.map(e => e.at)); return Math.min(...es.filter(e => newest - e.at <= 864e5).map(e => e.pct)); };
  function movedOf(g) {
    const cur = {}; let lo = null, m = null;
    for (const h of S.history.filter(x => x.goal === g.id).sort((a, b) => a.at - b.at)) { cur[h.seat] = h; const v = head(cur); if (v !== lo) { m = { at: h.at, from: lo, to: v, seat: h.seat, n: h.n || null }; lo = v; } }
    if (!m) return null; const e = g.entries[m.seat];
    if (e && e.at === m.at) { m.n = m.n || e.n || null; const p = e.proofs.find(x => x.kind === 'image') || e.proofs.find(x => x.kind === 'file') || e.proofs[0]; if (p) m.proof = { ref: p.ref, kind: p.kind }; }
    return m;
  }
  const out = () => ({ goals: S.goals.map((g, i) => { const es = Object.entries(g.entries).filter(([id]) => H.name(id)).map(([id, e]) => Object.assign({ seat: id }, e)).sort((a, b) => b.at - a.at), newest = es.length ? es[0].at : 0; es.forEach(e => { e.old = newest - e.at > 864e5; }); const ps = es.filter(e => !e.old).map(e => e.pct); return { moved: movedOf(g), id: g.id, n: i + 1, name: g.name, done: g.done, due: g.due, lo: ps.length ? Math.min(...ps) : null, hi: ps.length ? Math.max(...ps) : null, entries: es }; }) });
  const goalsText = () => S.goals.map((g, i) => (i + 1) + '. ' + g.name + (g.done ? '. Done means: ' + g.done : '') + (g.due ? ' Target date: ' + g.due + '.' : '')).join('\n');
  // where each goal's headline number stood at a moment, and where it stands now
  function changes(since) { return S.goals.map((g, i) => { const cur = {}; let before = null, now = null; for (const h of S.history.filter(x => x.goal === g.id).sort((a, b) => a.at - b.at)) { cur[h.seat] = h; const v = head(cur); if (h.at <= since) before = v; now = v; } return { n: i + 1, name: g.name, before, now }; }); }
  const allDone = ids => S.goals.length > 0 && ids.length > 0 && S.goals.every(g => ids.every(id => g.entries[id] && g.entries[id].pct === 100));
  return { scan, stamp, set, refresh, out, goalsText, changes, allDone };
};
