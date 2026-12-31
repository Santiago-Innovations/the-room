// progress.js: where the minds think each goal stands, and what proves it.
// The owner sets the goals. A mind posts [[progress: goal | percent]] with where/next/proof lines. A number above 0 is
// saved only with proof the Room can find: a file that exists or a message that exists.
// The table can also drop a goal that is gone or cannot be met when two thirds of the minds agree.
// The owner sees every vote and can bring a dropped goal back.
// The same vote adds a goal or changes a goal's name, done line or date. What the owner set by hand the table cannot vote away.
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
  // ---- votes. A mind that is out of usage is waited for half an hour; after that the ones who are here decide.
  const WAIT = 30 * 60000, voters = () => (H.voters ? H.voters() : []), tell = (t, by) => { if (H.tell) H.tell(t, by); };
  function count(v) {
    const all = voters(), late = Date.now() - v.at > WAIT, able = all.filter(x => v.b[x.id] || !late || !x.out), yes = able.filter(x => (v.b[x.id] || {}).yes).length, no = able.filter(x => v.b[x.id] && !v.b[x.id].yes).length;
    const need = Math.max(2, Math.ceil(able.length * 2 / 3)), solo = all.length < 2;   // one mind alone never passes its own change: the owner decides it
    return { yes, no, of: able.length, need, solo, over: solo ? no > 0 : able.length - no < need };
  }
  // a goal moves only on a fact somebody can open: a message, a file or a web page. "It is hard" is not one.
  const backed = (why, by) => [...String(why).matchAll(/#(\d+)\b/g)].some(m => H.hasMsg(+m[1]) && !(H.msgFrom && H.msgFrom(+m[1]) === by)) || /https?:\/\/[^\s|]+\.[^\s|]+/i.test(why) || [...String(why).matchAll(/[A-Za-z]:[\\/][^|<>"?*\n]+/g)].some(m => { let p = m[0].trim(); while (p.length > 3) { try { if (fs.statSync(p.replace(/[.,;:)\s]+$/, '')).isFile()) return true; } catch (e) {} const i = p.lastIndexOf(' '); if (i < 0) return false; p = p.slice(0, i); } return false; });
  const NEEDS = 'a goal changes only when a fact changed, like a prize already won, a moved date or a new rule, or when ' + (H.you || 'the owner') + ' asked for it. Put the proof in the reason: the number of somebody else\'s message like #123, the full path of a file (not a folder) or a web link. Hard, slow or behind is not a reason';
  function settle() {   // closes every vote that is decided; returns the lines for the table
    const said = []; S.votes = (S.votes || []).filter(v => S.goals.some(g => g.id === v.goal));
    for (const v of S.votes.slice()) { const c = count(v), i = S.goals.findIndex(x => x.id === v.goal), g = S.goals[i], names = y => Object.entries(v.b).filter(([, b]) => b.yes === y).map(([id, b]) => (H.name(id) || b.name) + (b.why ? ' (' + b.why + ')' : ''));
      if (c.yes >= c.need && c.yes) { S.goals.splice(i, 1); S.votes = S.votes.filter(x => x !== v); g.dropped = { at: Date.now(), yes: names(true), no: names(false) }; S.dropped = [g].concat(S.dropped || []).slice(0, 30);
        said.push('The table dropped the goal "' + g.name + '", ' + c.yes + ' of ' + c.of + '. For: ' + names(true).join('; ') + '.' + (names(false).length ? ' Against: ' + names(false).join('; ') + '.' : '') + ' It can be brought back in the Goals panel.' + (S.goals.length ? '' : ' No goals are left.')); H.goalsChanged(); }
      else if (c.over) { S.votes = S.votes.filter(x => x !== v); said.push('The goal "' + g.name + '" stays: dropping it needed ' + c.need + ' of ' + c.of + ' and got ' + c.yes + '.' + (names(false).length ? ' Against: ' + names(false).join('; ') + '.' : '')); } }
    return said.concat(settleAsks());
  }
  const tagName = g => one(g.name.replace(/[|\[\]]/g, ' '), 90).toLowerCase();
  function dropVote(seatId, head) {
    const p = head.split('|'), gone = (S.dropped || []).find(x => tagName(x) === one(p[0], 90).toLowerCase()), g = /^\s*(goal\s*)?#?\d+\s*$/i.test(p[0]) ? null : S.goals.find(x => tagName(x) === one(p[0], 90).toLowerCase()), w = String(p[1] || '').trim().toLowerCase(), why = one(p.slice(2).join('|'), 300), me = voters().find(x => x.id === seatId);
    if (H.outside && H.outside('[[drop-goal:' + head + ']]')) return '(Not counted: those words came from outside this table.)'; if (g && g.kept) return '(Vote not counted: ' + (H.you || 'the owner') + ' put that goal back by hand. The table cannot vote it away; ask in plain words.)';
    if (!g) return gone ? '(The table already dropped "' + gone.name + '".)' : '(Vote not counted: write the goal\'s full name, not its number, because numbers move when a goal goes. The goals: ' + S.goals.map(x => x.name).join('; ') + '.)'; if (!/^(yes|no)$/.test(w)) return '(Vote not counted: write [[drop-goal: goal name | yes or no | why]].)'; if (!me) return '(Vote not counted: this seat does not vote.)';
    S.votes = S.votes || []; let v = S.votes.find(x => x.goal === g.id); const n = S.goals.indexOf(g) + 1;
    if (!v) { if (w === 'no') return '(There is no vote open on that goal.)'; if (!why) return '(Vote not opened: say why the goal is gone or cannot be met.)'; if (!backed(why, seatId)) return '(Vote not opened: ' + NEEDS + '.)'; v = { goal: g.id, at: Date.now(), by: seatId, b: {} }; S.votes.push(v);
      if (voters().length > 1) tell('Vote: ' + me.name + ' wants to drop goal ' + n + ', "' + g.name + '", because: ' + why + '. Check the reason yourself, then vote with [[drop-goal: ' + one(g.name.replace(/[|\[\]]/g, ' '), 90) + ' | yes or no | why]] on its own line. It takes two thirds of the table.', seatId); }
    v.b[seatId] = { yes: w === 'yes', why, name: me.name }; const c = count(v), t = '**Votes ' + (w === 'yes' ? 'to drop' : 'to keep') + ' goal ' + n + ', ' + g.name + '**' + (why ? ': ' + why : '') + (c.solo ? ' (waiting for ' + (H.you || 'the owner') + ': Remove in the Goals panel drops it)' : ' (' + c.yes + ' to drop, ' + c.need + ' needed)'); const said = settle(); save(); return t + (said.length ? '\n\n**' + said.join('**\n\n**') + '**' : '');
  }
  // ---- adding and changing goals: one proposal, one number that is never used again, the same two thirds
  const FIELD = { name: 'name', done: 'done line', due: 'date' }, me = id => voters().find(x => x.id === id), you = H.you || 'the owner', same = s => one(String(s || '').replace(/[|\[\]]/g, ' '), 400).toLowerCase(), show = s => (s ? '"' + s + '"' : '(empty)');
  const asks = () => (S.asks = S.asks || []), label = a => (a.kind === 'add' ? 'add the goal "' + a.name + '"' : 'change the ' + FIELD[a.field] + ' of "' + ((S.goals.find(g => g.id === a.goal) || {}).name || a.was) + '"');
  const wording = a => (a.kind === 'add' ? '\n- New goal: ' + a.name + '\n- Done means: ' + (a.done || '(not said)') + (a.due ? '\n- Target date: ' + a.due : '') : '\n- Now: ' + show(a.from) + '\n- New: ' + show(a.to));
  const resets = (g, f) => f === 'done' || (f === 'name' && !g.done);   // what 100% means has changed, so the old numbers no longer count
  function blocked(a) {   // why a proposal cannot stand any more, or ''
    if (a.kind === 'add') return S.goals.some(g => same(g.name) === same(a.name)) ? 'that goal is already on the list' : (S.gone || []).includes(same(a.name)) ? you + ' took that goal off the list. The table cannot vote it back; ask ' + you + ' in plain words' : S.goals.length >= 12 ? 'the list is full at 12 goals' : '';
    const g = S.goals.find(x => x.id === a.goal); if (!g) return 'that goal is not on the list any more';
    if ((g.mine || {})[a.field]) return you + ' set the ' + FIELD[a.field] + ' of that goal by hand. The table cannot vote it away; ask ' + you + ' in plain words';
    if ((g[a.field] || '') !== a.from) return 'the goal has changed since';
    return a.field === 'name' && S.goals.some(x => x !== g && same(x.name) === same(a.to)) ? 'another goal has that name' : '';
  }
  function apply(a, yes, no) {
    const rec = { id: a.id, at: Date.now(), kind: a.kind, yes, no };
    if (a.kind === 'add') { const g = { id: 'g' + S.next++, name: a.name, done: a.done, due: a.due, entries: {} }; S.goals.push(g); Object.assign(rec, { goal: g.id, name: a.name }); }
    else { const g = S.goals.find(x => x.id === a.goal); Object.assign(rec, { goal: g.id, name: g.name, field: a.field, from: a.from, to: a.to });
      if (resets(g, a.field)) { rec.kept = { entries: g.entries, history: S.history.filter(h => h.goal === g.id) }; g.entries = {}; S.history = S.history.filter(h => h.goal !== g.id); }
      g[a.field] = a.to; }
    S.changes = [rec].concat(S.changes || []).slice(0, 30); H.goalsChanged(); return rec;
  }
  function settleAsks() {
    const said = [];
    for (const a of asks().slice()) { const bad = blocked(a), c = count(a), names = y => Object.entries(a.b).filter(([, b]) => b.yes === y).map(([id, b]) => (H.name(id) || b.name) + (b.why ? ' (' + b.why + ')' : '')), close = () => { S.asks = asks().filter(x => x !== a); }, against = names(false).length ? ' Against: ' + names(false).join('; ') + '.' : '';
      if (bad) { close(); said.push('Change ' + a.id + ' is closed: ' + bad + '.'); }
      else if (c.yes >= c.need && c.yes) { close(); const what = label(a), r = apply(a, names(true), names(false)); said.push('The table voted to ' + what + ', ' + c.yes + ' of ' + c.of + '. For: ' + names(true).join('; ') + '.' + against + (r.kept ? ' Its old numbers are cleared, because what counts as done changed. Rate it again.' : '') + ' ' + you + ' can undo it in the Goals panel.'); }
      else if (c.over) { close(); said.push('Not passed: to ' + label(a) + ' needed ' + c.need + ' of ' + c.of + ' and got ' + c.yes + '.' + against); } }
    return said;
  }
  const closing = (a, seatId, yes, why) => { a.b[seatId] = { yes, why, name: me(seatId).name }; const c = count(a), t = c.solo ? ' (waiting for ' + you + ' to say yes or no in the Goals panel)' : ' (' + c.yes + ' for, ' + c.need + ' needed)', said = settle(); save(); return t + (said.length ? '\n\n**' + said.join('**\n\n**') + '**' : ''); };
  function open(seatId, a, why) {
    if (!me(seatId)) return '(Not proposed: this seat does not vote.)'; if (!why) return '(Not proposed: say why, at the end of the tag.)'; if (!backed(why, seatId)) return '(Not proposed: ' + NEEDS + '.)';
    const bad = blocked(a); if (bad) return '(Not proposed: ' + bad + '.)';
    const twin = asks().find(x => x.kind === a.kind && (a.kind === 'add' ? same(x.name) === same(a.name) : x.goal === a.goal && x.field === a.field));
    if (twin) return '(Not proposed: change ' + twin.id + ' on this is already open. Vote on it with [ [goal-vote: ' + twin.id + ' | yes or no | why] ], without the spaces.)';
    if (asks().filter(x => x.by === seatId).length >= 3) return '(Not proposed: you already have three changes open. Let the table finish those first.)';
    S.nextAsk = (S.nextAsk || 0) + 1; Object.assign(a, { id: S.nextAsk, at: Date.now(), by: seatId, b: {} }); asks().push(a);
    const head = '**Proposes to ' + label(a) + '** (change ' + a.id + ')' + wording(a) + '\n- Why: ' + why;
    if (voters().length > 1) tell('Vote: ' + me(seatId).name + ' proposes to ' + label(a) + '.' + wording(a) + '\n- Why: ' + why + (a.kind !== 'add' && resets(S.goals.find(g => g.id === a.goal), a.field) ? '\nIf it passes, the old numbers on this goal are cleared.' : '') + '\nOpen the proof yourself first. Vote no if it does not hold up, or if the change mostly makes the goal easier to call done. Vote with [[goal-vote: ' + a.id + ' | yes or no | why]] on its own line. It takes two thirds of the table.', seatId);
    return head + '\n\nVotes' + closing(a, seatId, true, why);
  }
  const day = s => (/^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(new Date(s + 'T12:00Z')) && new Date(s + 'T12:00Z').toISOString().slice(0, 10) === s ? s : ''), none = s => /^(none|no|-|)$/i.test(s);
  function goalTag(seatId, kind, body, raw) {
    if (H.outside && H.outside(raw)) return '(Not counted: those words came from outside this table. Only the table\'s own minds can propose or vote on a goal.)';
    const p = body.split('|').map(x => x.trim()); kind = kind.toLowerCase();
    if (kind === 'add-goal') { const name = one(p[0], 80); if (p.length < 4 || !name) return '(Not proposed: write [ [add-goal: the goal in a few words | what counts as done | YYYY-MM-DD or none | why] ], without the spaces.)'; if (!none(p[2]) && !day(p[2])) return '(Not proposed: the date must be YYYY-MM-DD or none.)'; if (none(p[1])) return '(Not proposed: say what counts as done.)';
      return open(seatId, { kind: 'add', name, done: one(p[1], 400), due: day(p[2]) }, one(p.slice(3).join('|'), 300)); }
    if (kind === 'change-goal') { const g = S.goals.find(x => same(x.name) === same(p[0])), f = { name: 'name', done: 'done', 'done line': 'done', date: 'due', due: 'due' }[(p[1] || '').toLowerCase()]; if (!g) return '(Not proposed: write the goal\'s full name, not its number. The goals: ' + (S.goals.map(x => x.name).join('; ') || 'none') + '.)';
      if (!f || p.length < 4) return '(Not proposed: write [ [change-goal: the goal\'s full name | name, done or date | the new wording | why] ], without the spaces.)'; if (f === 'due' && !none(p[2]) && !day(p[2])) return '(Not proposed: the date must be YYYY-MM-DD or none.)';
      const to = f === 'due' ? day(p[2]) : one(p[2], f === 'name' ? 80 : 400); if (f !== 'due' && none(to)) return '(Not proposed: give the new wording.)'; if (to === (g[f] || '')) return '(Not proposed: it already says that.)';
      return open(seatId, { kind: 'change', goal: g.id, was: g.name, field: f, from: g[f] || '', to }, one(p.slice(3).join('|'), 300)); }
    const n = parseInt(p[0].replace(/^(change)?\s*#?/i, ''), 10), a = asks().find(x => x.id === n), w = (p[1] || '').toLowerCase(); if (!me(seatId)) return '(Vote not counted: this seat does not vote.)'; if (!a) return n > 0 && n <= (S.nextAsk || 0) ? '(Change ' + n + ' was already decided.)' : '(Vote not counted: there is no change ' + (n || '?') + '.)'; if (!/^(yes|no)$/.test(w)) return '(Vote not counted: say yes or no.)'; if (w === 'yes' && !one(p.slice(2).join('|'), 300)) return '(Vote not counted: a yes has to say what you checked.)';
    const what = label(a); return '**Votes ' + w + ' on change ' + a.id + ', to ' + what + '**' + (p[2] ? ': ' + one(p.slice(2).join('|'), 300) : '') + closing(a, seatId, w === 'yes', one(p.slice(2).join('|'), 300));
  }
  const GOALTAG = /^[ \t]*(?:[-*][ \t]+)?\[\[(add-goal|change-goal|goal-vote):([^\]\n]{1,1000})\]\][ \t]*\r?$/gim;   // on a line of its own, never inside a quote
  const goalTags = (seatId, text) => text.split(/(```[\s\S]*?(?:```|$))/).map((t, i) => (i % 2 ? t : t.replace(GOALTAG, (raw, k, b) => '\n' + goalTag(seatId, k, b, raw.trim()) + '\n'))).join('');
  // the owner: undo a change the table made, or decide an open one without waiting
  const mine = (g, f) => { g.mine = Object.assign(g.mine || {}, { [f]: true }); }, goneAdd = name => { S.gone = [same(name)].concat((S.gone || []).filter(x => x !== same(name))).slice(0, 60); }, goneOff = name => { S.gone = (S.gone || []).filter(x => x !== same(name)); };
  function ownerAsk(b) {
    if (b.do === 'undo') { const r = (S.changes || []).find(x => x.id === b.id && !x.undone); if (!r) return 'That change is not there any more.'; const g = S.goals.find(x => x.id === r.goal); if (!g) return 'That goal is not on the list any more.';
      if (r.kind === 'add') { S.goals = S.goals.filter(x => x !== g); goneAdd(g.name); g.dropped = { at: Date.now(), yes: [you + ' took it back off'], no: [] }; S.dropped = [g].concat(S.dropped || []).slice(0, 30); }
      else { if ((g[r.field] || '') !== r.to) return 'That was changed again after this. Undo the newer change first, or use Edit.'; g[r.field] = r.from; mine(g, r.field); if (r.kept) { g.entries = r.kept.entries; S.history = S.history.filter(h => h.goal !== g.id).concat(r.kept.history).sort((x, y) => x.at - y.at); delete r.kept; } }
      r.undone = Date.now(); if (H.say) H.say(you + ' undid change ' + r.id + (r.kind === 'add' ? ': the goal "' + r.name + '" is off the list again.' : ': the ' + FIELD[r.field] + ' of "' + g.name + '" is ' + show(r.from) + ' again.')); return ''; }
    const a = asks().find(x => x.id === b.id); if (!a) return 'That vote is already closed.'; const bad = b.do === 'accept' ? blocked(a) : ''; if (bad) return 'It cannot be done: ' + bad + '.';
    const what = label(a); S.asks = asks().filter(x => x !== a); if (b.do === 'accept') apply(a, [you + ' said yes'], []); else if (a.kind === 'add') goneAdd(a.name); else { const g = S.goals.find(x => x.id === a.goal); if (g) mine(g, a.field); }
    if (H.say) H.say(you + ' said ' + (b.do === 'accept' ? 'yes' : 'no') + ' to change ' + a.id + ', to ' + what + '.'); return '';
  }
  const VOTE = /(?<!`)\[\[drop-goal:([^\]\n]{1,420})\]\]/gi;
  // now and then: a vote that waited long enough on a mind that is out is closed by the others
  function due() { if (!(S.votes || []).length && !(S.asks || []).length) return []; S.votes = S.votes || []; const n = S.votes.length, said = settle(); if (said.length || S.votes.length !== n) save(); return said; }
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
  const scan = (seatId, text) => goalTags(seatId, String(text)).replace(VOTE, (_, b) => '\n' + dropVote(seatId, b) + '\n').replace(TAG, (_, head, body) => '\n' + post(seatId, head, body) + '\n');
  function stamp(seatId, n) { let hit = false; for (const g of S.goals) { const e = g.entries[seatId]; if (e && !e.n && Date.now() - e.at < 60000) { e.n = n; hit = true; } }
    for (const h of S.history) if (h.seat === seatId && !h.n && Date.now() - h.at < 60000) { h.n = n; hit = true; } if (hit) save(); }
  function set(b) {   // from the page: the owner's goals
    if (b.do === 'add' || b.do === 'edit') {
      const name = one(b.name, 80), done = one(b.done, 400), due = /^\d{4}-\d\d-\d\d$/.test(b.due || '') ? b.due : ''; if (!name) return 'Give the goal a name.';
      if (b.do === 'add') { if (S.goals.length >= 12) return 'Up to 12 goals.'; S.goals.push({ id: 'g' + S.next++, name, done, due, entries: {} }); goneOff(name); }
      else { const g = S.goals.find(x => x.id === b.id); if (!g) return 'That goal is gone.'; for (const [f, v] of [['name', name], ['done', done], ['due', due]]) if ((g[f] || '') !== v) mine(g, f); Object.assign(g, { name, done, due }); }
    } else if (b.do === 'remove') { if (!S.goals.some(x => x.id === b.id)) return 'That goal is gone.'; goneAdd(S.goals.find(x => x.id === b.id).name); S.goals = S.goals.filter(x => x.id !== b.id); }
    else if (/^(undo|accept|refuse)$/.test(b.do)) { const e = ownerAsk(b); if (e) return e; }
    else if (b.do === 'restore') { const g = (S.dropped || []).find(x => x.id === b.id); if (!g) return 'That goal is gone.'; if (S.goals.length >= 12) return 'Up to 12 goals.'; S.dropped = S.dropped.filter(x => x !== g); delete g.dropped; g.kept = true; goneOff(g.name); S.goals.push(g); }
    else return 'no such thing';
    const said = settleAsks(); save(); H.goalsChanged(); if (said.length && H.say) H.say(said.join('\n')); return '';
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
  const out = () => ({ asks: (S.asks || []).map(a => Object.assign({ id: a.id, kind: a.kind, goal: a.goal, field: FIELD[a.field] || '', name: a.name || a.was, done: a.done, due: a.due, from: a.from, to: a.to, who: Object.entries(a.b).map(([id, b]) => ({ name: H.name(id) || b.name, yes: b.yes, why: b.why })) }, count(a))),
    changes: (S.changes || []).map(r => ({ id: r.id, at: r.at, kind: r.kind, goal: r.goal, name: r.name, field: FIELD[r.field] || '', from: r.from, to: r.to, yes: r.yes, no: r.no, undone: r.undone || 0 })), votes: (S.votes || []).filter(v => S.goals.some(g => g.id === v.goal)).map(v => Object.assign({ goal: v.goal, who: Object.entries(v.b).map(([id, b]) => ({ name: H.name(id) || b.name, yes: b.yes, why: b.why })) }, count(v))), dropped: (S.dropped || []).map(g => ({ id: g.id, name: g.name, at: g.dropped.at, yes: g.dropped.yes, no: g.dropped.no })), goals: S.goals.map((g, i) => { const es = Object.entries(g.entries).filter(([id]) => H.name(id)).map(([id, e]) => Object.assign({ seat: id }, e)).sort((a, b) => b.at - a.at), newest = es.length ? es[0].at : 0; es.forEach(e => { e.old = newest - e.at > 864e5; }); const ps = es.filter(e => !e.old).map(e => e.pct); return { moved: movedOf(g), id: g.id, n: i + 1, name: g.name, done: g.done, due: g.due, lo: ps.length ? Math.min(...ps) : null, hi: ps.length ? Math.max(...ps) : null, entries: es }; }) });
  const goalsText = () => S.goals.map((g, i) => (i + 1) + '. ' + g.name + (g.done ? '. Done means: ' + g.done : '') + (g.due ? ' Target date: ' + g.due + '.' : '')).join('\n');
  // where each goal's headline number stood at a moment, and where it stands now
  function changes(since) { return S.goals.map((g, i) => { const cur = {}; let before = null, now = null; for (const h of S.history.filter(x => x.goal === g.id).sort((a, b) => a.at - b.at)) { cur[h.seat] = h; const v = head(cur); if (h.at <= since) before = v; now = v; } return { n: i + 1, name: g.name, before, now }; }); }
  const allDone = ids => S.goals.length > 0 && ids.length > 0 && S.goals.every(g => ids.every(id => g.entries[id] && g.entries[id].pct === 100));
  return { due, scan, stamp, set, refresh, out, goalsText, changes, allDone };
};
