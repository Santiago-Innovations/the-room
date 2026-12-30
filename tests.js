// tests.js: the results board and blind judging.
// A mind registers a test before it runs: what is tested, who owns it, and the pass rule. The rule is locked from then on.
// The owner posts the result with proof; the others can agree or differ. For a blind test the Room holds the answer key
// (scrambled on disk), locks each round of the judge's answers without showing a score, and does the counting itself
// once the last round is in.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const one = (s, n) => String(s || '').replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const IMG = /\.(png|jpe?g|gif|webp|bmp)$/i;
module.exports = function makeTests(H) {   // H: { DATA, you, seats() -> [{id,name}], name(id), hasMsg(n), job(id), ownDirs(seatId), scrub(file), changed(out) }
  const FILE = path.join(H.DATA, 'tests.json'), SEALED = path.join(H.DATA, 'sealed'), BOARD = path.join(H.DATA, 'results.md');
  let S = { next: 1, tests: [] }; try { S = Object.assign(S, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch (e) {}
  // the answer keys are scrambled with a secret the Room keeps. This stops a mind reading a key by mistake; it would take code written on purpose to undo.
  const secret = () => { fs.mkdirSync(SEALED, { recursive: true }); const f = path.join(SEALED, '.secret'); try { return Buffer.from(fs.readFileSync(f, 'utf8'), 'hex'); } catch (e) { const k = crypto.randomBytes(32); fs.writeFileSync(f, k.toString('hex')); return k; } };
  const seal = (name, text) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', secret(), iv), b = Buffer.concat([c.update(text, 'utf8'), c.final()]); fs.writeFileSync(path.join(SEALED, name), Buffer.concat([iv, c.getAuthTag(), b])); };
  const unseal = name => { const b = fs.readFileSync(path.join(SEALED, name)), d = crypto.createDecipheriv('aes-256-gcm', secret(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); };
  const time = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const find = w => { w = String(w || '').trim().toUpperCase().replace(/^TEST\s*/, ''); return S.tests.find(t => t.id === w) || S.tests.find(t => t.id === 'T' + w) || null; };
  const seatBy = w => { w = String(w || '').trim().toLowerCase(); return H.seats().find(s => s.id === w || s.name.toLowerCase() === w) || null; };
  const fields = body => { const o = { proof: [], pass: [] }; for (const l of String(body).split(/\r?\n/)) { const m = l.match(/^\s*[-*]?\s*\**([A-Za-z][\w ]{0,20}?)\**\s*:\s*\**\s*(.+)$/); if (!m) continue; const k = m[1].trim().toLowerCase(); if (k === 'proof' || k === 'pass') o[k].push(m[2].trim()); else o[k] = (o[k] ? o[k] + ' ' : '') + m[2].trim(); } return o; };
  function proofOf(line) {
    const parts = line.split('|'), note = one(parts.slice(1).join('|'), 300); let ref = parts[0].trim().replace(/^\[[^\]]*\]\((.+)\)$/, '$1').replace(/^file:\/+/i, '').replace(/^["'`]+|["'`]+$/g, '').trim();
    const m = ref.match(/^#(\d+)$/); if (m) return H.hasMsg(+m[1]) ? { ref: '#' + m[1], note, kind: 'msg' } : null;
    if (!path.isAbsolute(ref)) return null; let st; try { st = fs.statSync(ref); } catch (e) { return null; }
    return { ref: path.resolve(ref), note, kind: st.isDirectory() ? 'folder' : IMG.test(ref) ? 'image' : 'file' };
  }
  const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(S, null, 1)); fs.renameSync(FILE + '.tmp', FILE); board(); H.changed(out()); };
  // the pass rule a blind test may carry in a form the Room can count: "round 1 >= 7", "total >= 20"
  const passRule = l => { const m = String(l).toLowerCase().match(/^(round\s*(\d+)|total)\s*(>=|<=|>|<|=)\s*(\d+)$/); return m ? { round: m[2] ? +m[2] : 0, op: m[3], n: +m[4] } : null; };
  const holds = (r, v) => r.op === '>=' ? v >= r.n : r.op === '<=' ? v <= r.n : r.op === '>' ? v > r.n : r.op === '<' ? v < r.n : v === r.n;

  function register(seatId, name, body, blind) {
    const f = fields(body), nm = one(name, 80), rule = one(f.rule, 600); if (!nm) return '(Test not registered: give it a name.)';
    if (!rule) return '(Test "' + nm + '" not registered: it needs a line "rule: ..." with the pass rule in plain words. The rule is locked once it is registered.)';
    const jobs = String(f.jobs || f.job || '').match(/\d+/g) || [], when = []; let late = '';
    for (const id of jobs.map(Number).slice(0, 12)) { const j = H.job(id); if (!j) continue; if (['done', 'failed', 'lost', 'cancelled'].includes(j.state)) { late = 'after'; when.push('#' + id + ' had already ended'); } else if (j.state === 'running') { if (!late) late = 'during'; when.push('#' + id + ' was already running'); } }
    const t = { id: 'T' + S.next, name: nm, what: one(f.what, 400), rule, owner: seatId, at: Date.now(), jobs: jobs.map(Number).slice(0, 12), late, state: 'open', checks: {} };
    if (blind) {
      const judge = seatBy(f.judge), rounds = Math.min(10, Math.max(1, parseInt(f.rounds, 10) || 1));
      if (!judge || judge.id === seatId) return '(Blind test "' + nm + '" not registered: it needs a line "judge: <another mind at this table>".)';
      const pass = f.pass.map(passRule); if (pass.some(x => !x) || pass.some(x => x.round > rounds)) return '(Blind test "' + nm + '" not registered: a "pass:" line must look like "round 1 >= 7" or "total >= 20".)';
      t.blind = { judge: judge.id, rounds, pass, keys: {}, answers: {} };
    }
    S.next++; S.tests.push(t); let extra = '';
    if (blind && f.key) { const e = sealKey(t, seatId, '', f.key); extra = '\n- ' + (e || 'The key could not be read.'); }
    save();
    return '**Test ' + t.id + ' registered: ' + t.name + '**' + (t.what ? '\n- Tests: ' + t.what : '') + '\n- Owner: ' + H.name(seatId) + (blind ? '. Judge: ' + H.name(t.blind.judge) + '. Rounds: ' + t.blind.rounds : '') + '\n- Pass rule, locked ' + time(t.at) + ': ' + t.rule + (blind && t.blind.pass.length ? '\n- The Room counts it: ' + f.pass.join(' and ') : blind ? '\n- The rule is in words, so the Room gives the counts and the owner reads the verdict from them.' : '') + (t.jobs.length ? '\n- Jobs: ' + t.jobs.map(j => '#' + j).join(', ') : '') + (late ? '\n- Registered late: ' + when.join(', ') + '. The board shows that.' : '') + extra;
  }
  // an answer key file: { "item": "answer", ... } for one round, or { "1": {...}, "2": {...} } for several
  function sealKey(t, seatId, round, file) {
    if (!t.blind) return 'Not a blind test.'; if (t.owner !== seatId) return 'Only the owner of ' + t.id + ' hands in its key.'; if (t.state !== 'open') return t.id + ' is closed.';
    let f, raw, j; try { f = fs.realpathSync(path.resolve(String(file).trim().replace(/^["'`]+|["'`]+$/g, ''))); if (fs.statSync(f).size > 2 ** 20) return 'The key file is over 1 MB.'; raw = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); j = JSON.parse(raw); } catch (e) { return 'The key file could not be read as JSON: ' + one(file, 160); }
    if (!H.ownDirs(seatId).some(d => { const r = path.relative(d, f); return r && !r.startsWith('..') && !path.isAbsolute(r); })) return 'The key file must be in your own folder.';
    const flat = m => m && typeof m === 'object' && !Array.isArray(m) && Object.keys(m).length > 0 && Object.keys(m).length <= 500 && Object.entries(m).every(([k, v]) => k.length <= 60 && (typeof v === 'string' || typeof v === 'number') && String(v).length <= 60);
    const multi = Object.keys(j || {}).length > 0 && Object.keys(j).every(k => /^\d+$/.test(k)) && Object.values(j).every(flat), parts = multi ? Object.entries(j).map(([k, v]) => [+k, v]) : flat(j) ? [[parseInt(round, 10) || Object.keys(t.blind.keys).length + 1, j]] : null;
    if (!parts) return 'The key must be a JSON object of item: answer (or of round number: {item: answer}), up to 500 items a round.';
    for (const [r] of parts) { if (!(r >= 1 && r <= t.blind.rounds)) return 'There is no round ' + r + ' in ' + t.id + '.'; if (t.blind.keys[r]) return 'The key for round ' + r + ' is already sealed and cannot be replaced.'; }
    for (const [r, m] of parts) { const txt = JSON.stringify(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, String(v).trim()]))); seal(t.id + '.r' + r + '.bin', txt); t.blind.keys[r] = { n: Object.keys(m).length, items: Object.keys(m), sha: sha(txt), at: Date.now() }; }
    try { fs.unlinkSync(f); H.scrub(f); } catch (e) {}
    return 'Key sealed for round ' + parts.map(p => p[0]).join(', ') + ' of ' + t.id + ' (' + parts.map(p => Object.keys(p[1]).length).join(', ') + ' answers). The Room took the file out of your folder and holds it until the last round is locked.';
  }
  function answers(seatId, head, body) {
    const hp = head.split('|'), t = find(hp[0]), r = parseInt(String(hp[1] || '').replace(/\D+/g, ''), 10) || 0;
    if (!t || !t.blind) return '(Answers not locked: there is no blind test "' + one(hp[0], 20) + '".)';
    if (t.blind.judge !== seatId) return '(Answers not locked: the judge of ' + t.id + ' is ' + H.name(t.blind.judge) + '.)'; if (t.state !== 'open') return '(' + t.id + ' is already closed.)';
    const next = Object.keys(t.blind.answers).length + 1; if (r !== next) return '(Answers not locked: the next round of ' + t.id + ' is round ' + next + '. A locked round cannot be changed.)';
    const k = t.blind.keys[r]; if (!k) return '(Answers not locked: the key for round ' + r + ' of ' + t.id + ' is not sealed yet. ' + H.name(t.owner) + ' hands it in first.)';
    const a = {}; for (const l of String(body).split(/\r?\n/)) { const m = l.match(/^\s*[-*]?\s*`?([^:`]{1,60}?)`?\s*:\s*`?\**\s*([^`*\n]{1,60}?)\**`?\s*$/); if (m) a[m[1].trim()] = m[2].trim(); }
    const miss = k.items.filter(i => a[i] === undefined), extra = Object.keys(a).filter(i => !k.items.includes(i));
    if (miss.length || extra.length) return '(Answers not locked for round ' + r + ' of ' + t.id + ': it needs one line "item: answer" for each of the ' + k.n + ' items.' + (miss.length ? ' Missing: ' + miss.slice(0, 12).join(', ') + (miss.length > 12 ? ' and more' : '') + '.' : '') + (extra.length ? ' Not in this round: ' + extra.slice(0, 12).join(', ') + '.' : '') + ')';
    t.blind.answers[r] = { a, sha: sha(JSON.stringify(a)), at: Date.now() };
    if (r < t.blind.rounds) { save(); return '**Round ' + r + ' of ' + t.blind.rounds + ' locked for ' + t.id + ', ' + t.name + '**: ' + k.n + ' answers, fingerprint ' + t.blind.answers[r].sha.slice(0, 12) + '. No score is shown until the last round is locked.'; }
    return tally(t);
  }
  function tally(t) {
    const rows = []; let total = 0, items = 0, key = {};
    for (let r = 1; r <= t.blind.rounds; r++) { const k = JSON.parse(unseal(t.id + '.r' + r + '.bin')), a = t.blind.answers[r].a, right = Object.keys(k).filter(i => String(a[i]).trim().toLowerCase() === String(k[i]).trim().toLowerCase()).length; rows.push({ r, right, n: Object.keys(k).length }); total += right; items += Object.keys(k).length; key[r] = k; }
    t.blind.counts = rows; const P = t.blind.pass, score = rows.map(x => 'round ' + x.r + ': ' + x.right + ' of ' + x.n).join('; ');
    let shown = ''; try { const d = H.ownDirs(t.owner)[0], f = path.join(d, t.id + '_key_and_answers.json'); fs.writeFileSync(f, JSON.stringify({ test: t.id, name: t.name, key, answers: Object.fromEntries(Object.entries(t.blind.answers).map(([r, x]) => [r, x.a])) }, null, 1)); shown = f; t.blind.shown = f; } catch (e) {}
    if (P.length) { const ok = P.every(p => holds(p, p.round ? rows[p.round - 1].right : total)); Object.assign(t, { state: ok ? 'passed' : 'failed', score, resultAt: Date.now(), counted: true }); }
    else t.score = score;
    save();
    return '**' + t.id + ', ' + t.name + ': all ' + t.blind.rounds + ' round' + (t.blind.rounds > 1 ? 's are' : ' is') + ' locked, and the Room has counted.**\n' + rows.map(x => '- Round ' + x.r + ': ' + x.right + ' of ' + x.n + ' right').join('\n') + '\n- Pass rule, locked ' + time(t.at) + ': ' + t.rule + '\n- ' + (P.length ? '**' + (t.state === 'passed' ? 'PASS' : 'FAIL') + '**, counted by the Room.' : 'The rule is in words: ' + H.name(t.owner) + ' posts the verdict from these counts with a result block.') + (shown ? '\n- Key and answers, open now: ' + shown : '');
  }
  function result(seatId, head, body) {
    const hp = head.split('|').map(x => x.trim()), t = find(hp[0]), v = String(hp[1] || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (!t) return '(Result not saved: there is no test "' + one(hp[0], 20) + '". Register it first; the pass rule is locked then.)';
    if (t.owner !== seatId) return '(Result not saved: ' + H.name(t.owner) + ' owns ' + t.id + '. To agree or differ, use the check block.)';
    if (t.counted) return '(Result not changed: the Room counted ' + t.id + ' itself.)';
    if (!['PASS', 'FAIL', 'VOID'].includes(v)) return '(Result not saved for ' + t.id + ': say PASS, FAIL or VOID.)';
    if (t.blind && v !== 'VOID' && !t.blind.counts) return '(Result not saved: ' + t.id + ' is a blind test and its rounds are not all locked yet.)';
    const open = t.jobs.map(id => H.job(id)).filter(j => j && !['done', 'failed', 'lost', 'cancelled'].includes(j.state)); if (open.length && v !== 'VOID') return '(Result not saved for ' + t.id + ': job #' + open[0].id + ' has not finished.)';
    const f = fields(body), proofs = [], bad = []; for (const l of f.proof.slice(0, 8)) { const p = proofOf(l); if (p) proofs.push(p); else bad.push(one(l.split('|')[0], 120)); }
    if (v !== 'VOID' && !proofs.length && !t.blind) return '(Result not saved for ' + t.id + ': it needs proof the Room can find, as a full file path or a message number like #123.' + (bad.length ? ' Not found: ' + bad.join('; ') + '.' : '') + ')';
    if (t.state !== 'open') t.revised = (t.revised || 0) + 1;
    Object.assign(t, { state: v === 'PASS' ? 'passed' : v === 'FAIL' ? 'failed' : 'void', score: one(hp.slice(2).join(' | '), 200) || t.score || '', note: one(f.note, 400), proofs, resultAt: Date.now() }); t.checks = {}; save();
    return '**' + t.id + ', ' + t.name + ': ' + v + '**' + (t.score ? ' (' + t.score + ')' : '') + '\n- Pass rule, locked ' + time(t.at) + ': ' + t.rule + (t.late ? '\n- Note: the rule was registered ' + (t.late === 'after' ? 'after the run had ended' : 'while the run was going') + '.' : '') + (t.note ? '\n- ' + t.note : '') + proofs.map(p => '\n- Proof: ' + p.ref + (p.note ? ' (' + p.note + ')' : '')).join('') + (bad.length ? '\n- Not counted as proof, the Room could not find it: ' + bad.join('; ') : '');
  }
  function check(seatId, head, body) {
    const hp = head.split('|').map(x => x.trim()), t = find(hp[0]), v = /^(agree|same|yes|confirm)/i.test(hp[1] || '') ? 'agrees' : /^(differ|disagree|no)/i.test(hp[1] || '') ? 'differs' : '';
    if (!t) return '(Check not saved: there is no test "' + one(hp[0], 20) + '".)'; if (t.owner === seatId) return '(Check not saved: the owner of ' + t.id + ' cannot check its own result.)';
    if (t.state === 'open') return '(Check not saved: ' + t.id + ' has no result yet.)'; if (!v) return '(Check not saved for ' + t.id + ': say agree or differ.)';
    t.checks[seatId] = { v, note: one(hp.slice(2).join(' | ') || fields(body).note || body, 300), at: Date.now() }; save();
    return '**' + H.name(seatId) + ' ' + v + ' with ' + t.id + ' (' + (t.state === 'passed' ? 'PASS' : t.state === 'failed' ? 'FAIL' : 'VOID') + ')**' + (t.checks[seatId].note ? ': ' + t.checks[seatId].note : '');
  }
  function key(seatId, head, body) { const hp = head.split('|'), t = find(hp[0]); if (!t) return '(Key not sealed: there is no test "' + one(hp[0], 20) + '".)'; const f = fields(body).key || String(body).trim().split(/\r?\n/)[0]; const e = sealKey(t, seatId, String(hp[1] || '').replace(/\D+/g, ''), f); save(); return '(' + e + ')'; }
  const BLOCK = /\[\[(test|blind|key|answers|result|check):([^\]\n]{1,200})\]\]([\s\S]*?)(?:\[\[\/\1\]\]|(?=\[\[(?:test|blind|key|answers|result|check):)|$)/gi;
  const scan = (seatId, text) => String(text).replace(BLOCK, (_, kind, head, body) => { kind = kind.toLowerCase(); let r; try { r = kind === 'test' ? register(seatId, head, body, false) : kind === 'blind' ? register(seatId, head, body, true) : kind === 'key' ? key(seatId, head, body) : kind === 'answers' ? answers(seatId, head, body) : kind === 'result' ? result(seatId, head, body) : check(seatId, head, body); } catch (e) { r = '(The Room could not read that ' + kind + ' block: ' + one(e.message, 120) + ')'; } return '\n' + r + '\n'; });
  function stamp(seatId, n) { let hit = false; for (const t of S.tests) { if (t.owner === seatId && !t.n && Date.now() - t.at < 60000) { t.n = n; hit = true; } if (t.owner === seatId && t.resultAt && !t.rn && Date.now() - t.resultAt < 60000) { t.rn = n; hit = true; } } if (hit) save(); }
  const pub = t => ({ id: t.id, name: t.name, what: t.what, rule: t.rule, owner: t.owner, at: t.at, n: t.n, rn: t.rn, jobs: t.jobs, late: t.late, state: t.state, score: t.score || '', note: t.note || '', proofs: t.proofs || [], resultAt: t.resultAt, revised: t.revised || 0, counted: !!t.counted, checks: Object.entries(t.checks || {}).map(([s, c]) => ({ seat: s, v: c.v, note: c.note })),
    blind: t.blind ? { judge: t.blind.judge, rounds: t.blind.rounds, sealed: Object.keys(t.blind.keys).length, locked: Object.keys(t.blind.answers).length, counts: t.blind.counts || null, shown: t.blind.shown || '' } : null });
  const out = () => ({ tests: S.tests.slice(-80).reverse().map(pub) });
  function board() {   // the same board as a file the minds can read after their memory is shortened
    const L = ['# Results board', '', 'Kept by the Room. A pass rule is locked when its test is registered. Newest first.', '', '| Test | What | Owner | Pass rule (locked) | Jobs | Result | Score | Checked by |', '|---|---|---|---|---|---|---|---|'];
    for (const t of S.tests.slice().reverse()) L.push('| ' + [t.id + ' ' + t.name, t.what || '', H.name(t.owner) || t.owner, t.rule + ' (' + time(t.at) + (t.late ? ', registered late' : '') + ')', t.jobs.map(j => '#' + j).join(' '), t.state === 'open' ? (t.blind ? 'open, round ' + Object.keys(t.blind.answers).length + ' of ' + t.blind.rounds + ' locked' : 'open') : (t.state === 'passed' ? 'PASS' : t.state === 'failed' ? 'FAIL' : 'VOID') + (t.counted ? ' (counted by the Room)' : ''), t.score || '', Object.entries(t.checks || {}).map(([s, c]) => (H.name(s) || s) + ' ' + c.v).join(', ')].map(x => String(x).replace(/\|/g, '/').replace(/\n/g, ' ')).join(' | ') + ' |');
    try { fs.writeFileSync(BOARD, L.join('\n') + '\n'); } catch (e) {}
  }
  board();
  return { scan, stamp, out, BOARD };
};
