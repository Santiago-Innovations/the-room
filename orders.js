// orders.js: the project owner's side of work orders. Hands out pieces, takes answers, has a second room repeat them, and
// keeps the credit record: one line per confirmed piece, each carrying the fingerprint of the line before it.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const R = require('./recipes'), { passOk, passed, needsOk, minOk, fits } = R.rules, has = n => Object.prototype.hasOwnProperty.call(R, n);
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
// the files one piece needs: all of the order's, or the ones the piece points at
const filesOf = (w, p) => { const r = R[w.recipe]; return r.pick ? r.pick(p).map(k => w.files[k]) : r.many ? [w.files[p.image]] : w.files; };
const LEASE = 15 * 60000, HOLD = 4, TRIES = 8;
module.exports = function makeOrders(H) {   // H: { DATA, sys, tell, changed }; the public board (jobline.js) adds save(write), credited(piece) and finished(order)
  const FILE = path.join(H.DATA, 'orders.json'), CREDIT = path.join(H.DATA, 'credits.jsonl');
  let S = { next: 1, orders: [] }; try { S = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
  let last = { n: 0, hash: '' }; try { last = JSON.parse(fs.readFileSync(CREDIT, 'utf8').trim().split('\n').pop()); } catch (e) {}
  const write = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(S)); fs.renameSync(FILE + '.tmp', FILE); }, save = () => (H.save ? H.save(write) : write());
  // a plain check of an order before anyone is asked about it; returns what is wrong, or ''
  function wrong(o) {
    if (!o || typeof o !== 'object' || !has(o.recipe)) return 'The recipe must be one of: ' + Object.keys(R).join(', ') + '.';
    const r = R[o.recipe]; if (typeof o.title !== 'string' || !o.title.trim() || o.title.length > 140) return 'It needs a short title.';
    if (!Array.isArray(o.files) || (r.many ? o.files.length < 1 || o.files.length > 500 : o.files.length !== r.files)) return o.recipe + ' takes ' + (r.many ? '1 to 500 files.' : r.files + ' file(s).');
    if (!Array.isArray(o.pieces) || !o.pieces.length || o.pieces.length > 2000) return 'It needs 1 to 2,000 pieces.';
    const bad = o.pieces.findIndex(p => !p || typeof p !== 'object' || JSON.stringify(p).length > 9000 || !r.ok(p)); if (bad >= 0) return 'Piece ' + (bad + 1) + ' does not fit the recipe.';
    if (o.pass !== undefined && !passOk(o.recipe, o.pass)) return 'The pass mark does not fit the recipe.';
    if (o.needs !== undefined && !needsOk(o.needs)) return '"needs" takes cpu and gpu (percent, 1 to 100) and ram (GB).';
    if (o.min !== undefined && !minOk(o.min)) return '"min" is the least a computer must have: cores, ram (GB), vram (graphics card memory, GB), ais (local AIs), whole numbers.';
    if (r.many && o.pieces.some(p => (r.pick ? r.pick(p) : [p.image]).some(k => k >= o.files.length))) return 'A piece points at a file that is not in the files list.';
    return '';
  }
  function add(o, files, by, wait) {   // files: [{ sha, size, name }], already in the store
    const w = { id: 'W' + S.next++, title: o.title.trim(), recipe: o.recipe, files, by, at: Date.now(), repeat: o.repeat === 1 ? 1 : 2, pass: o.pass, needs: o.needs, min: o.min, state: wait ? 'wait' : 'open', pieces: o.pieces.map(p => ({ p, runs: [], done: false })) };
    S.orders.push(w); const live = x => x.state === 'open' || x.state === 'wait'; S.orders = S.orders.filter(live).concat(S.orders.filter(x => !live(x)).slice(-30)).sort((a, b) => a.at - b.at); save(); return w.id;
  }
  function credit(w, i, runs) {
    const c = { n: last.n + 1, at: Date.now(), order: w.id, title: w.title, piece: i, found: runs[0].name, foundId: runs[0].room, confirmed: runs[1] ? runs[1].name : null, confirmedId: runs[1] ? runs[1].room : null, secs: Math.round(runs.reduce((a, r) => a + r.secs, 0)), answer: sha(runs[0].sum), prev: last.hash };
    c.hash = sha(JSON.stringify(c)); fs.appendFileSync(CREDIT, JSON.stringify(c) + '\n'); last = c; if (T) count(T, c); if (H.credited) H.credited(runs.map(r => r.room), R.rules.worth(w.recipe, w.pieces[i].p, filesOf(w, w.pieces[i].p)));
    if (H.missed && R[w.recipe].exact) { const off = w.pieces[i].runs.filter(r => r.state === 'back' && r.sum !== runs[0].sum).map(r => r.room); if (off.length) H.missed(off); }   // only where one right answer exists: two honest AIs may differ
  }
  function finish(w) {
    w.state = 'done'; w.ended = Date.now(); const dir = path.join(H.DATA, 'work-results'); fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, w.id + '.json');
    fs.writeFileSync(f, JSON.stringify({ id: w.id, title: w.title, recipe: w.recipe, repeat: w.repeat, passMark: w.pass, pieces: w.pieces.map(x => ({ params: x.p, answer: x.out || null, passed: w.pass && x.out ? passed(w.pass, x.out) : undefined, by: x.runs.filter(r => r.state === 'back').map(r => r.name), problem: x.bad || undefined })) }, null, 1));
    const good = w.pieces.filter(x => x.out).length, note = 'Work order ' + w.id + ' "' + w.title + '" is finished: ' + good + ' of ' + w.pieces.length + ' pieces ' + (w.repeat > 1 ? 'done and matched by a second room' : 'done (nobody repeated them)') + (w.pass ? '; ' + w.pieces.filter(x => x.out && passed(w.pass, x.out)).length + ' met the pass mark' : '') + '. Results: ' + f;
    if (H.finished) return H.finished(w, f);
    H.sys(note); H.tell(note + '\nOther rooms did this work, so check it makes sense before you rely on it.', true);
  }
  function sync(room, b) {   // one room checks in: answers back, new pieces out
    const now = Date.now(); let moved = false; if (H.board) sweep(now);
    for (const g of (Array.isArray(b.got) ? b.got : []).slice(0, 20)) { if (!g || !Number.isInteger(g.i)) continue;
      const w = S.orders.find(x => x.id === g.w && x.state === 'open'), x = w && w.pieces[g.i], run = x && x.runs.find(r => r.room === room.id && r.state === 'out'); if (!run) continue;
      if (g.back === true) { x.runs = x.runs.filter(r => r !== run); moved = true; continue; }   // handed back unfinished: its time slot ended or the owner stopped it
      const v = !g.err && R[w.recipe].clean(g.out, x.p); moved = true; run.secs = Math.min(Math.max(+g.secs || 0, 0), 3600);
      const odd = H.suspect && (!v && !g.err ? 'sent an answer no real Room can send' : v && now - run.at < (R[w.recipe].least || 0) ? 'answered faster than the work can be done' : ''); if (odd) { x.runs = x.runs.filter(r => r !== run); H.suspect(room.id, odd); break; }
      if (!v) { run.state = 'err'; run.err = String(g.err || 'bad answer').replace(/[^\w .,'()\-]/g, '').slice(0, 120); run.until = now + 10 * 60000; x.errs = (x.errs || 0) + 1; if (H.board) { if (H.erred) H.erred(room.id); if (x.runs.filter(r => r.state === 'err' && kind(r.net) === kind(run.net)).length >= TRIES) shut(x, run.net); } else if (x.errs >= TRIES) { x.done = true; x.bad = 'could not be done'; } }
      else {
        run.state = 'back'; run.sum = R[w.recipe].same(v); run.out = v; if (H.took) H.took(room); const mates = x.runs.filter(r => r.state === 'back' && (!H.board || kind(r.net) === kind(run.net))), same = mates.filter(r => r.sum === run.sum);
        if (same.length >= w.repeat) { x.done = true; x.out = same[0].out; credit(w, g.i, same); } else if (mates.length >= HOLD) { if (H.board) shut(x, run.net); else { x.done = true; x.bad = 'the rooms did not agree'; } }
      }
      if (w.pieces.every(p => p.done)) finish(w);
    }
    const give = [], can = Array.isArray(b.can) ? b.can.filter(has) : []; let want = Math.min(Math.max(Math.floor(+b.want) || 0, 0), 4); if (H.board && want) { let held = 0, unsure = 0; for (const w of S.orders) if (w.state === 'open') for (const x of w.pieces) if (!x.done) for (const r of x.runs) if (r.net === room.net) { if (r.state === 'out') held++; else if (r.state === 'back') unsure++; } want = unsure + held >= 40 ? 0 : Math.min(want, Math.max(0, share(room.net, now) - held)); }   // and at most 40 answers nobody has confirmed
    const other = x => x.runs.some(r => r.state !== 'err' && kind(r.net) !== kind(room.net));
    const list = S.orders.filter(w => w.state === 'open' && fits(w.min, b.pc)).sort((x, y) => ((y.min || {}).vram || 0) - ((x.min || {}).vram || 0));   // only what this computer can run, and big cards get the jobs that need them first
    for (const turn of H.board ? [0, 1] : [0]) for (const w of list) { if (!want) break; if (w.state !== 'open' || !can.includes(w.recipe)) continue;
      const takes = f => (f.url && Array.isArray(b.from) && b.from.some(a => typeof a === 'string' && f.url.startsWith(a))) || b.hostFiles !== false;   // a helper that takes only official downloads is not handed our own files
      for (let i = 0; i < w.pieces.length && want; i++) { const x = w.pieces[i]; if (x.done || (x.hold && x.hold[kind(room.net)]) || (H.board && turn === 0 && other(x))) continue;   // first pieces the other kind of address has not touched, so less is done twice
        const late = x.runs.filter(r => (H.board ? r.state === 'out' : r.state !== 'back') && r.until < now);   // ran out of time, or a hiccup long enough ago to try again
        if (late.length) x.runs = x.runs.filter(r => !late.includes(r));
        if (x.runs.some(r => r.room === room.id || (room.net && r.net === room.net))) continue;   // on the public board, one household never confirms itself
        const mine = filesOf(w, x.p); if (!mine.every(takes)) continue;
        // a helper near its download limit for tonight is only handed files that fit, or ones it has had before
        if (Number.isFinite(b.left)) { const had = f => w.pieces.some((y, k) => y.runs.some(r => r.room === room.id && r.state === 'back') && filesOf(w, y.p).includes(f)); if (mine.filter(f => !had(f)).reduce((a, f) => a + f.size, 0) > b.left) continue; } const team = H.board ? x.runs.filter(r => kind(r.net) === kind(room.net)) : x.runs, live = team.filter(r => r.state !== 'err').length, sums = new Set(team.filter(r => r.state === 'back').map(r => r.sum)).size;
        if (live >= w.repeat + Math.max(0, sums - 1)) continue;
        x.runs.push({ room: room.id, name: room.name, net: room.net, state: 'out', at: now, until: now + LEASE, secs: 0 }); give.push({ w: w.id, i, title: w.title, recipe: w.recipe, params: x.p, pass: w.pass, needs: w.needs, min: w.min, files: mine.map(f => ({ sha: f.sha, size: f.size, url: f.url })) }); want--; moved = true; } }
    if (moved) { save(); H.changed(); } return give;
  }
  // an answer nobody has confirmed yet is thrown away when its sender is frozen, so another household does the piece again
  function forget(roomId) { let n = 0; for (const w of S.orders) if (w.state === 'open') for (const x of w.pieces) if (!x.done) { const k = x.runs.length; x.runs = x.runs.filter(r => r.room !== roomId); n += k - x.runs.length; } if (n) save(); return n; }
  // public board only: a person looks at each new order, and at pieces many households could not do
  const waiting = () => S.orders.filter(w => w.state === 'wait'), approve = id => { const w = waiting().find(x => x.id === id); if (!w) return false; w.state = 'open'; save(); return true; };
  function retry(id) { const w = S.orders.find(x => x.id === id && x.state === 'open'); if (!w) return false; for (const x of w.pieces) if (x.hold) { x.hold = false; x.errs = 0; x.runs = []; } save(); return true; }
  // Fair shares: a household holds at most 8 pieces, half as many for each time it let pieces run out lately.
  const slow = new Map(); let swept = 0;
  function sweep(now) { if (now - swept < 20000) return; swept = now; for (const w of S.orders) if (w.state === 'open') for (const x of w.pieces) if (!x.done && x.runs.length) {
    const gone = x.runs.filter(r => r.state === 'out' && r.until < now); for (const r of gone) { const s = slow.get(r.net) || { n: 0 }; if (now - (s.at || 0) > 60000) s.n = Math.min(s.n + 1, 6); s.at = now; slow.set(r.net, s); } if (gone.length) x.runs = x.runs.filter(r => !gone.includes(r));
    for (const k of ['4:', '6:']) { const m = x.runs.filter(r => kind(r.net) === k && r.state !== 'err'); if (m.length === 1 && m[0].state === 'back' && now - m[0].at > 86400000) x.runs = x.runs.filter(r => r !== m[0]); } } if (slow.size > 100000) slow.clear(); }   // a lone answer nobody could confirm in a day is asked again
  const share = (net, now) => { const s = slow.get(net); return s ? Math.max(1, 8 >> Math.max(0, s.n - Math.floor((now - s.at) / 21600000))) : 8; };
  const shut = (x, net) => { x.hold = Object.assign({}, x.hold, { [kind(net)]: 1 }); };   // set aside for a person, for that kind of address only
  const working = () => new Set(S.orders.filter(w => w.state === 'open').flatMap(w => w.pieces.flatMap(x => x.done ? [] : x.runs.filter(r => r.state === 'out' && r.until > Date.now()).map(r => r.net))));
  const kind = net => String(net).slice(0, 2);   // the same home can have an old-style and a new-style address, so each kind is worked and compared on its own
  const mayGet = (roomId, id) => S.orders.some(w => w.state === 'open' && w.files.some(f => f.sha === id) && w.pieces.some(x => x.runs.some(r => r.room === roomId && r.state === 'out')));
  function stop(id) { const w = S.orders.find(x => x.id === id && (x.state === 'open' || x.state === 'wait')); if (!w) return false; w.state = 'stopped'; w.ended = Date.now(); save(); return true; }
  let T = null; const count = (t, c) => { for (const [id, n, k] of [[c.foundId, c.found, 'found'], [c.confirmedId, c.confirmed, 'confirmed']]) if (id) { const x = t[id] = t[id] || { name: n, found: 0, confirmed: 0 }; x.name = n; x[k]++; } };   // read from the file once, then kept up to date
  function tally() { if (T) return best(T); const t = T = {}; try { for (const l of fs.readFileSync(CREDIT, 'utf8').trim().split('\n')) count(t, JSON.parse(l)); } catch (e) {} return best(t); }
  const best = t => Object.values(t).sort((a, b) => b.found + b.confirmed - a.found - a.confirmed).slice(0, 30);
  const out = () => ({ orders: S.orders.slice(H.board ? 0 : -15).map(w => ({ id: w.id, title: w.title, kind: R[w.recipe].title, state: w.state, min: w.min, total: w.pieces.length, done: w.pieces.filter(x => x.done).length, held: w.pieces.filter(x => x.hold).length, bad: w.pieces.filter(x => x.bad).length, out: w.pieces.reduce((a, x) => a + (x.done ? 0 : x.runs.filter(r => r.state === 'out').length), 0), second: w.repeat > 1 && w.state === 'open' && w.pieces.some(x => !x.done && x.runs.some(r => r.state === 'back')) })), credits: H.board ? [] : tally() });
  return { wrong, add, sync, stop, forget, waiting, approve, retry, working, out, mayGet, uses: id => S.orders.some(w => w.state === 'open' && w.files.some(f => f.sha === id)) };
};
