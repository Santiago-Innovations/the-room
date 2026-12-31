// orders.js: the project owner's side of work orders. Hands out pieces, takes answers, has a second room repeat them, and
// keeps the credit record: one line per confirmed piece, each carrying the fingerprint of the line before it.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const R = require('./recipes'), { passOk, passed, needsOk, minOk, fits } = R.rules, has = n => Object.prototype.hasOwnProperty.call(R, n);
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
// the files one piece needs: all of the order's, or the ones the piece points at
const filesOf = (w, p) => { const r = R[w.recipe]; return r.pick ? r.pick(p).map(k => w.files[k]) : r.many ? [w.files[p.image]] : w.files; };
const LEASE = 15 * 60000, HOLD = 4, TRIES = 8;
// A question for a whole table: one household at a time, one plan, no credit. The household keeps it while its Room checks in
// (an hour of silence loses it, a day is the most). Three failed teams end it; the cause may turn a plan down three times.
const TEAM = { lease: 3600000, most: 86400000, fails: 3, again: 3, takes: 3, keep: 7 * 86400000, after: 86400000 }, solo = w => R[w.recipe].solo === true;
// A team may ask the cause something back: up to three times a question, one at a time. The team's words go to the cause only. The
// cause's answer is new text from outside, so it waits for a person like the question did. All of it stays with the question.
const TALK = { rounds: 3, len: 1000 };
module.exports = function makeOrders(H) {   // H: { DATA, sys, tell, changed }; the public board (jobline.js) adds save(write), credited(piece) and finished(order)
  const FILE = path.join(H.DATA, 'orders.json'), CREDIT = path.join(H.DATA, 'credits.jsonl');
  let S = { next: 1, orders: [] }; try { S = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
  let last = { n: 0, hash: '' }; try { last = JSON.parse(fs.readFileSync(CREDIT, 'utf8').trim().split('\n').pop()); } catch (e) {}
  const write = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(S)); fs.renameSync(FILE + '.tmp', FILE); }, save = () => (H.save ? H.save(write) : write());
  // a plain check of an order before anyone is asked about it; returns what is wrong, or ''
  function wrong(o) {
    if (!o || typeof o !== 'object' || !has(o.recipe)) return 'The recipe must be one of: ' + Object.keys(R).join(', ') + '.';
    const r = R[o.recipe]; if (typeof o.title !== 'string' || !o.title.trim() || o.title.length > 140) return 'It needs a short title.';
    if (r.solo) { if (!H.board) return 'A question for a whole team goes to the public project board.'; if (!Array.isArray(o.pieces) || o.pieces.length !== 1) return 'One question at a time.'; const q = o.pieces[0]; if (!q || typeof q !== 'object') return 'The question is empty.'; for (const k of ['question', 'text']) if (typeof q[k] === 'string') q[k] = q[k].replace(/\r\n?/g, '\n'); const no = R.rules.askWrong(q); if (no) return no; if (!o.min || !(o.min.team >= 2)) return '"min" must say how many AIs the team needs, 2 or more: {"team": 2}.'; if (o.pass !== undefined || o.needs !== undefined) return 'A question for a team takes no pass mark and no "needs".'; }
    if (!Array.isArray(o.files) || (r.many ? o.files.length < 1 || o.files.length > 500 : o.files.length !== r.files)) return o.recipe + ' takes ' + (r.many ? '1 to 500 files.' : r.files + ' file(s).');
    if (!Array.isArray(o.pieces) || !o.pieces.length || o.pieces.length > 2000) return 'It needs 1 to 2,000 pieces.';
    const bad = o.pieces.findIndex(p => !p || typeof p !== 'object' || JSON.stringify(p).length > 9000 || !r.ok(p)); if (bad >= 0) return 'Piece ' + (bad + 1) + ' does not fit the recipe.';
    if (o.pass !== undefined && !passOk(o.recipe, o.pass)) return 'The pass mark does not fit the recipe.';
    if (o.needs !== undefined && !needsOk(o.needs)) return '"needs" takes cpu and gpu (percent, 1 to 100) and ram (GB).';
    if (o.min !== undefined && !minOk(o.min)) return '"min" is the least a computer must have: cores, ram (GB), vram (graphics card memory, GB), ais (local AIs), whole numbers.';
    if (r.many && o.pieces.some(p => (r.pick ? r.pick(p) : [p.image]).some(k => k >= o.files.length))) return 'A piece points at a file that is not in the files list.';
    return '';
  }
  const said = w => w.alone || solo(w) ? R[w.recipe].title : w.title;   // what other people read: a job that went out without a second look shows only its kind of work
  function add(o, files, by, wait, alone) {   // files: [{ sha, size, name }], already in the store
    const w = { id: 'W' + S.next++, title: o.title.trim(), recipe: o.recipe, files, by, at: Date.now(), repeat: R[o.recipe].solo || o.repeat === 1 ? 1 : 2, pass: o.pass, needs: o.needs, min: o.min, state: wait ? 'wait' : 'open', alone: alone === true || undefined, pieces: o.pieces.map(p => ({ p, runs: [], done: false })) };
    S.orders.push(w); const live = x => ['open', 'wait', 'held'].includes(x.state); S.orders = S.orders.filter(live).concat(S.orders.filter(x => !live(x)).slice(-30)).sort((a, b) => a.at - b.at); save(); return w.id;
  }
  function credit(w, i, runs) {
    const c = { n: last.n + 1, at: Date.now(), order: w.id, title: said(w), piece: i, found: runs[0].name, foundId: runs[0].room, confirmed: runs[1] ? runs[1].name : null, confirmedId: runs[1] ? runs[1].room : null, secs: Math.round(runs.reduce((a, r) => a + r.secs, 0)), answer: sha(runs[0].sum), prev: last.hash };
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
    for (const g of (Array.isArray(b.hold) ? b.hold : []).slice(0, 10)) { const w = g && S.orders.find(x => x.id === g.w && x.state === 'open' && solo(x)), run = w && w.pieces[0].runs.find(r => r.room === room.id && r.state === 'out'); if (run) { run.until = Math.min(run.at + TEAM.most * ((w.pieces[0].talk || []).length ? 2 : 1), now + TEAM.lease); moved = true; } }
    for (const g of (Array.isArray(b.talk) ? b.talk : []).slice(0, 10)) { const w = g && S.orders.find(x => x.id === g.w && x.state === 'open' && solo(x)), x = w && w.pieces[0]; if (!x || !x.runs.some(r => r.room === room.id && r.state === 'out') || typeof g.q !== 'string') continue; const T = talkOf(x), q = R.rules.plain(g.q, TALK.len); if (q.length < 10 || T.length >= TALK.rounds || T.some(t => t.state === 'asked' || t.state === 'look')) continue; x.talkN = (x.talkN || 0) + 1; T.push({ n: x.talkN, room: room.id, q, at: now, state: 'asked' }); moved = true; }
    for (const g of (Array.isArray(b.got) ? b.got : []).slice(0, 20)) { if (!g || !Number.isInteger(g.i)) continue;
      const w = S.orders.find(x => x.id === g.w && x.state === 'open'), x = w && w.pieces[g.i], run = x && x.runs.find(r => r.room === room.id && r.state === 'out'); if (!run) continue;
      if (g.back === true) { x.runs = x.runs.filter(r => r !== run); moved = true; continue; }   // handed back unfinished: its time slot ended or the owner stopped it
      if (solo(w)) { let v = null; try { v = !g.err && R[w.recipe].clean(g.out, x.p); } catch (e) {} moved = true; run.secs = Math.min(Math.max(+g.secs || 0, 0), 86400); run.ended = now;
        if (v && v.of >= w.min.team) { run.state = 'back'; run.sum = sha(R[w.recipe].same(v)); x.out = v; x.sum = run.sum; x.done = true; if (H.took) H.took(room); }
        else { run.state = 'err'; run.err = String(g.err || 'bad answer').replace(/[^\w .,'()\-]/g, '').slice(0, 120); x.fails = (x.fails || 0) + 1; if (x.fails >= TEAM.fails) { x.done = true; x.bad = 'three teams tried and none could finish it'; } }
        if (x.done) finish(w); continue; }
      const v = !g.err && R[w.recipe].clean(g.out, x.p); moved = true; run.secs = Math.min(Math.max(+g.secs || 0, 0), 3600);
      const odd = H.suspect && (!v && !g.err ? 'sent an answer no real Room can send' : v && now - run.at < (R[w.recipe].least || 0) ? 'answered faster than the work can be done' : ''); if (odd) { x.runs = x.runs.filter(r => r !== run); H.suspect(room.id, odd); break; }
      if (!v) { run.state = 'err'; run.err = String(g.err || 'bad answer').replace(/[^\w .,'()\-]/g, '').slice(0, 120); run.until = now + 10 * 60000; x.errs = (x.errs || 0) + 1; if (H.board) { if (H.erred) H.erred(room.id); if (x.runs.filter(r => r.state === 'err' && kind(r.net) === kind(run.net)).length >= TRIES) shut(x, run.net); } else if (x.errs >= TRIES) { x.done = true; x.bad = 'could not be done'; } }
      else {
        run.state = 'back'; run.sum = R[w.recipe].same(v); run.out = v; if (H.took) H.took(room); const mates = x.runs.filter(r => r.state === 'back' && (!H.board || kind(r.net) === kind(run.net))), same = mates.filter(r => r.sum === run.sum);
        if (same.length >= w.repeat) { x.done = true; x.out = same[0].out; x.sum = same[0].sum; credit(w, g.i, same); } else if (mates.length >= HOLD) { if (H.board) shut(x, run.net); else { x.done = true; x.bad = 'the rooms did not agree'; } }
      }
      if (w.pieces.every(p => p.done)) finish(w);
    }
    const give = [], can = Array.isArray(b.can) ? b.can.filter(has) : []; let want = Math.min(Math.max(Math.floor(+b.want) || 0, 0), 4); if (H.board && want) { let held = 0, unsure = 0; for (const w of S.orders) if (w.state === 'open') for (const x of w.pieces) if (!x.done) for (const r of x.runs) if (r.net === room.net) { if (r.state === 'out') held++; else if (r.state === 'back') unsure++; } want = unsure + held >= 40 ? 0 : Math.min(want, Math.max(0, share(room.net, now) - held)); }   // and at most 40 answers nobody has confirmed
    const other = x => x.runs.some(r => r.state !== 'err' && kind(r.net) !== kind(room.net));
    const list = S.orders.filter(w => w.state === 'open' && fits(w.min, b.pc)).sort((x, y) => ((y.min || {}).vram || 0) - ((x.min || {}).vram || 0));   // only what this computer can run, and big cards get the jobs that need them first
    for (const turn of H.board ? [0, 1] : [0]) for (const w of list) { if (!want) break; if (w.state !== 'open' || !can.includes(w.recipe)) continue;
      if (solo(w)) { const x = w.pieces[0]; x.runs = x.runs.filter(r => r.state !== 'out' || r.until >= now); if (!H.board || turn || x.done || b.owner === true || x.runs.some(r => r.state === 'out' || r.room === room.id || r.net === room.net) || ((x.takes || {})[room.net] || 0) >= TEAM.takes || !H.teamFree(room)) continue;
        x.takes = Object.assign({}, x.takes, { [room.net]: ((x.takes || {})[room.net] || 0) + 1 }); H.teamTook(room);
        x.runs.push({ room: room.id, name: room.name, net: room.net, state: 'out', at: now, until: now + TEAM.lease, secs: 0 }); give.push({ w: w.id, i: 0, title: said(w), recipe: w.recipe, params: x.p, min: w.min, files: [], talk: talkOf(x).filter(t => t.state === 'ok').map(t => ({ n: t.n, q: t.q, a: t.a })) }); want--; moved = true; continue; }
      const takes = f => (f.url && Array.isArray(b.from) && b.from.some(a => typeof a === 'string' && f.url.startsWith(a))) || b.hostFiles !== false;   // a helper that takes only official downloads is not handed our own files
      for (let i = 0; i < w.pieces.length && want; i++) { const x = w.pieces[i]; if (x.done || (x.hold && x.hold[kind(room.net)]) || (H.board && turn === 0 && other(x))) continue;   // first pieces the other kind of address has not touched, so less is done twice
        const late = x.runs.filter(r => (H.board ? r.state === 'out' : r.state !== 'back') && r.until < now);   // ran out of time, or a hiccup long enough ago to try again
        if (late.length) x.runs = x.runs.filter(r => !late.includes(r));
        if (x.runs.some(r => r.room === room.id || (room.net && r.net === room.net))) continue;   // on the public board, one household never confirms itself
        const mine = filesOf(w, x.p); if (!mine.every(takes)) continue;
        // a helper near its download limit for tonight is only handed files that fit, or ones it has had before
        if (Number.isFinite(b.left)) { const had = f => w.pieces.some((y, k) => y.runs.some(r => r.room === room.id && r.state === 'back') && filesOf(w, y.p).includes(f)); if (mine.filter(f => !had(f)).reduce((a, f) => a + f.size, 0) > b.left) continue; } const team = H.board ? x.runs.filter(r => kind(r.net) === kind(room.net)) : x.runs, live = team.filter(r => r.state !== 'err').length, sums = new Set(team.filter(r => r.state === 'back').map(r => r.sum)).size;
        if (live >= w.repeat + Math.max(0, sums - 1)) continue;
        x.runs.push({ room: room.id, name: room.name, net: room.net, state: 'out', at: now, until: now + LEASE, secs: 0 }); give.push({ w: w.id, i, title: said(w), recipe: w.recipe, params: x.p, pass: w.pass, needs: w.needs, min: w.min, files: mine.map(f => ({ sha: f.sha, size: f.size, url: f.url })) }); want--; moved = true; } }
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
  // questions for a team: who has one now; the cause turns a plan down and another household tries; old ones are wiped with their words
  const teamHas = room => S.orders.some(w => w.state === 'open' && solo(w) && w.pieces[0].runs.some(r => (r.net === room.net || r.room === room.id) && r.state === 'out' && r.until > Date.now()));
  function again(id) { const w = S.orders.find(x => x.id === id && x.state === 'done' && solo(x)), x = w && w.pieces[0]; if (!x || (w.again || 0) >= TEAM.again) return false; w.again = (w.again || 0) + 1; for (const r of x.runs) if (r.state === 'back') r.state = 'no'; x.talk = (x.talk || []).filter(t => t.state === 'ok'); x.done = false; delete x.out; delete x.sum; delete x.bad; x.fails = 0; w.state = 'open'; delete w.ended; delete w.picked; try { fs.unlinkSync(path.join(H.DATA, 'work-results', id + '.json')); } catch (e) {} save(); return true; }
  const picked = id => { const w = S.orders.find(x => x.id === id && x.state === 'done' && solo(x)); if (w && !w.picked) { w.picked = Date.now(); save(); } };   // the asking Room has it: a day later it is gone here
  function wipe() { const old = S.orders.filter(w => solo(w) && (w.ended || 0) > 0 && (Date.now() - w.ended > TEAM.keep || (w.picked && Date.now() - w.picked > TEAM.after)) && w.state !== 'open' && w.state !== 'wait'); if (!old.length) return 0; for (const w of old) try { fs.unlinkSync(path.join(H.DATA, 'work-results', w.id + '.json')); } catch (e) {} S.orders = S.orders.filter(w => !old.includes(w)); save(); return old.length; }
  const kind = net => String(net).slice(0, 2);   // the same home can have an old-style and a new-style address, so each kind is worked and compared on its own
  const mayGet = (roomId, id) => S.orders.some(w => w.state === 'open' && w.files.some(f => f.sha === id) && w.pieces.some(x => x.runs.some(r => r.room === roomId && r.state === 'out')));
  function stop(id) { const w = S.orders.find(x => x.id === id && (x.state === 'open' || x.state === 'wait')); if (!w) return false; w.state = 'stopped'; w.ended = Date.now(); save(); return true; }
  // what a team asked and the cause said: a question whose team has left is dropped, an answer stays
  function talkOf(x) { x.talk = (x.talk || []).filter(t => t.state !== 'asked' || x.runs.some(r => r.room === t.room && r.state === 'out')); return x.talk; }
  const asking = id => { const w = S.orders.find(x => x.id === id && x.state === 'open' && solo(x)); return w ? talkOf(w.pieces[0]) : []; };
  function answer(id, n, text) { const t = asking(id).find(x => x.n === n && x.state === 'asked'); if (!t) return 'That question is not waiting for an answer any more.'; text = typeof text === 'string' ? text.replace(/\r\n?/g, '\n').trim() : ''; const no = R.rules.askWrong({ question: text }); if (no) return no.replace(/question/g, 'answer'); if (text.length > TALK.len) return 'The answer can be 1,000 characters.'; t.a = text; t.said = Date.now(); t.state = 'look'; save(); return ''; }
  const answers = () => S.orders.filter(w => w.state === 'open' && solo(w)).flatMap(w => talkOf(w.pieces[0]).filter(t => t.state === 'look').map(t => ({ order: w.id, talk: t.n, question: w.pieces[0].p, before: w.pieces[0].talk.filter(y => y.state === 'ok').map(y => ({ asked: y.q, answered: y.a })), asked: t.q, answer: t.a, at: t.said })));
  function pass(id, n, yes) { const t = asking(id).find(x => x.n === n && x.state === 'look'); if (!t) return false; t.state = yes ? 'ok' : 'no'; if (!yes) { t.no = t.a; delete t.a; } save(); return true; }
  // for the team that has it: its own questions and every answer a person let through. "gone" is what it holds but no longer has.
  function heard(room, held) { const talk = [], gone = []; for (const id of held) { const w = S.orders.find(x => x.id === id && x.state === 'open' && solo(x)), x = w && w.pieces[0]; if (!x || !x.runs.some(r => r.room === room.id && r.state === 'out')) { gone.push(id); continue; } for (const t of talkOf(x)) if (t.state === 'ok' || t.room === room.id) talk.push({ w: id, n: t.n, q: t.q, state: t.state, a: t.state === 'ok' ? t.a : undefined }); } return { talk, gone }; }
  // a cause a person put on hold: everything stops and what is out is dropped; when the hold ends, each job waits for a fresh OK
  function hold() { let n = 0; for (const w of S.orders) if (w.state === 'open' || w.state === 'wait') { w.state = 'held'; for (const x of w.pieces) if (!x.done) x.runs = x.runs.filter(r => r.state !== 'out'); n++; } if (n) save(); return n; }
  function unhold() { let n = 0; for (const w of S.orders) if (w.state === 'held') { w.state = 'wait'; delete w.alone; n++; } if (n) save(); return n; }
  const record = () => S.orders.map(w => ({ id: w.id, title: w.title, recipe: w.recipe, state: w.state, at: w.at, ended: w.ended, pieces: w.pieces.length, asked: w.pieces.slice(0, solo(w) ? 1 : 50).map(x => x.p), talk: solo(w) ? (w.pieces[0].talk || []).map(t => ({ asked: t.q, answered: t.a || t.no || '', at: t.said, state: t.state })) : undefined, files: w.files.slice(0, 50).map(f => f.url) }));
  let T = null; const count = (t, c) => { for (const [id, n, k] of [[c.foundId, c.found, 'found'], [c.confirmedId, c.confirmed, 'confirmed']]) if (id) { const x = t[id] = t[id] || { name: n, found: 0, confirmed: 0 }; x.name = n; x[k]++; } };   // read from the file once, then kept up to date
  function tally() { if (T) return best(T); const t = T = {}; try { for (const l of fs.readFileSync(CREDIT, 'utf8').trim().split('\n')) count(t, JSON.parse(l)); } catch (e) {} return best(t); }
  const best = t => Object.values(t).sort((a, b) => b.found + b.confirmed - a.found - a.confirmed).slice(0, 30);
  // how a helper's own answers to one job are doing: matched by another household, or settled some other way. Only counts,
  // compared by the fingerprint kept when the piece settled: nothing is worked out again here, because every helper asks this often.
  function marks(room, id) { const w = S.orders.find(x => x.id === id && x.state !== 'wait'); if (!w || solo(w)) return null; let ok = 0, off = 0; for (const x of w.pieces) { if (!x.done || (!x.sum && !x.bad)) continue; const r = x.runs.find(y => y.room === room && y.state === 'back'); if (!r) continue; if (r.sum === x.sum) ok++; else off++; } return ok || off ? { ok, off } : null; }
  const out = () => ({ orders: S.orders.slice(H.board ? 0 : -15).map(w => ({ id: w.id, title: w.title, said: said(w), kind: R[w.recipe].title, solo: solo(w) || undefined, again: solo(w) ? TEAM.again - (w.again || 0) : undefined, ask: solo(w) && w.state === 'open' ? talkOf(w.pieces[0]).filter(t => t.state === 'asked' || t.state === 'look').map(t => ({ n: t.n, q: t.q, at: t.at, state: t.state }))[0] : undefined, state: w.state, min: w.min, total: w.pieces.length, done: w.pieces.filter(x => x.done).length, held: w.pieces.filter(x => x.hold).length, bad: w.pieces.filter(x => x.bad).length, out: w.pieces.reduce((a, x) => a + (x.done ? 0 : x.runs.filter(r => r.state === 'out').length), 0), second: w.repeat > 1 && w.state === 'open' && w.pieces.some(x => !x.done && x.runs.some(r => r.state === 'back')) })), credits: H.board ? [] : tally() });
  return { answer, answers, pass, heard, hold, unhold, record, again, picked, wipe, teamHas, wrong, add, marks, sync, stop, forget, waiting, approve, retry, working, out, mayGet, uses: id => S.orders.some(w => w.state === 'open' && w.files.some(f => f.sha === id)) };
};
