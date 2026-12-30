// lend.js: this computer's side. The owner's sliders say what may be used; this program holds to them, not the AIs.
// Processor and memory are capped by Windows itself (lend_run.ps1). The graphics slider is top power: the card's own limit
// where Windows allows it, otherwise rests between pieces that keep its average down. A computer can belong to several
// projects; with a schedule, each gets it only in its own time slot or in one they all share. Each project can also have a most
// it may use a night (counted from noon to noon, so a night is never cut in two); at that mark its work stops. Off until the owner turns it on.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, execFile, execFileSync } = require('child_process');
const R = require('./recipes'), SOURCES = require('./sources');
const TOTAL = Math.round(os.totalmem() / 2 ** 30), DEF = { on: false, cpu: 30, gpu: 80, ram: Math.max(2, Math.round(TOTAL / 4)), idle: true, plugged: true, slots: [], hostFiles: false, sources: [], gb: 5 };   // hostFiles: also take files a Host Room sends; sources: places this owner added; gb: most to download a night
const DAYMIN = 1440, inSlot = (s, m) => s.from < s.to ? m >= s.from && m < s.to : m >= s.from || m < s.to;   // a slot may run past midnight
const minutesOf = s => { const o = []; for (let m = s.from; m !== s.to; m = (m + 5) % DAYMIN) o.push(m); return o; };
module.exports = function makeLend(H) {   // H: { DATA, workDir, ai() -> {url, model}|null, file(sha,size,project) -> path, projects() -> [{id,name}], gpu, changed }
  const FILE = path.join(H.DATA, 'lend.json');
  let S = {}; try { S = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
  S = Object.assign({}, DEF, { week: '', shares: {}, day: '', used: 0, pieces: 0, limits: {}, by: {}, down: 0 }, S);   // limits: minutes a night by project; by: seconds used tonight by project
  const save = () => fs.writeFileSync(FILE, JSON.stringify(S, null, 1));
  let pc = null, pcAt = 0, mon = null, queue = [], got = [], cur = null, rest = 0, lastErr = '', power = '', turn = 0;
  const today = () => { const d = new Date(); d.setHours(d.getHours() - 12); return d.toLocaleDateString('en-CA'); };
  const roll = () => { if (S.day !== today()) { S.day = today(); S.used = 0; S.by = {}; S.down = 0; } };
  const left = () => { roll(); return Math.max(0, S.gb * 2 ** 30 - S.down); };   // bytes it may still download tonight
  const usedBy = id => (S.by[id] || 0) + (cur && cur.j.project === id && cur.began ? (Date.now() - cur.began) / 1000 : 0);
  const spent = id => { roll(); return S.limits[id] > 0 && usedBy(id) >= S.limits[id] * 60; };
  function watch() {
    if (!S.on) { if (mon) { mon.kill(); mon = null; } return; } if (mon || process.platform !== 'win32') return;
    mon = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'lend_pc.ps1')], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); let b = '';
    mon.stdout.on('data', d => { b += d; const p = b.split(/\r?\n/); b = p.pop(); for (const l of p) try { pc = JSON.parse(l); pcAt = Date.now(); } catch (e) {} }); mon.on('error', () => { mon = null; }); mon.on('exit', () => { mon = null; });
  }
  // The calendar: 168 marks, one an hour, Monday midnight first. '' = any hour. It replaces the older time slots.
  // Shares: how much of that time each project gets. A project with no work leaves its time to the others.
  const weekOn = () => { const d = new Date(); return S.week[((d.getDay() + 6) % 7) * 24 + d.getHours()] === '1'; }, weekHours = () => S.week ? S.week.split('1').length - 1 : 168;
  function shares() { const P = H.projects().map(p => p.id), set = P.filter(id => S.shares[id] !== undefined), o = {}; if (!set.length) { P.forEach(id => { o[id] = 100 / P.length; }); return o; } const w = P.map(id => S.shares[id] === undefined ? 100 / P.length : S.shares[id]), t = w.reduce((a, x) => a + x, 0); P.forEach((id, i) => { o[id] = t ? 100 * w[i] / t : 0; }); return o; }
  const slotNow = () => { const d = new Date(), m = d.getHours() * 60 + d.getMinutes(); return S.slots.find(s => inSlot(s, m) && (s.project === '*' || H.projects().some(p => p.id === s.project))); };
  const active = id => !spent(id) && shares()[id] !== 0 && (S.week ? weekOn() : (!S.slots.length || ['*', id].includes((slotNow() || {}).project)));   // no schedule, or a shared slot: every project may ask, in turn
  function whyNot() {   // '' = may work now
    roll(); if (!S.on) return 'off'; if (!H.projects().length) return 'not in any project yet'; if (S.week && !weekOn()) return S.week.includes('1') ? 'waiting for the next time on your calendar' : 'no hours are marked on your calendar'; if (!S.week && S.slots.length && !slotNow()) return 'waiting for the next time slot'; if (!H.projects().some(p => active(p.id))) return 'the hours for tonight are used up';
    if (process.platform === 'win32') { if (!pc || Date.now() - pcAt > 45000) return 'checking the computer'; if (S.idle && pc.idle < 300) return 'you are using the computer'; if (S.plugged && !pc.plugged) return 'not plugged in'; if (!cur && pc.freeMB < S.ram * 1024 + 1024) return 'not enough free memory right now'; }
    return '';
  }
  // are this room's AIs answering right now? (they may be resting while something else has the card)
  const aiList = () => (H.ais && H.ais().length ? H.ais() : H.ai() ? [H.ai()] : []); const okAt = {};
  const probe = async () => { await Promise.all(aiList().map(a => fetch(String(a.url).replace(/\/v1\/?$/, '') + '/health', { signal: AbortSignal.timeout(2500) }).then(r => { if (r.ok) okAt[a.url] = Date.now(); else delete okAt[a.url]; }, () => { delete okAt[a.url]; }))); return aiUp(); };
  const aiUp = () => aiList().length > 0 && aiList().every(a => Date.now() - (okAt[a.url] || 0) < 30000);
  setInterval(() => { if (S.on) probe().catch(() => {}); }, 10000);
  const can = () => Object.keys(R).filter(n => R[n].uses === 'gpu' ? S.gpu > 0 && aiUp() && (R[n].needs !== 'vision' || (H.ais ? H.ais() : []).some(a => a.vision)) : S.cpu > 0);
  // what this room says when it checks in with the project
  function report(id) { const why = whyNot(), g = got.filter(x => x.project === id).slice(0, 20); return { body: { pc: offer(id), can: can(), hostFiles: S.hostFiles, left: left(), from: SOURCES.allOf(S.sources).map(x => x.at), want: why || !active(id) || queue.filter(j => j.project === id).length ? 0 : 2, got: g.map(x => ({ w: x.w, i: x.i, out: x.out, err: x.err, pass: x.pass, secs: x.secs, back: x.back })) }, sent: () => { got = got.filter(x => !g.includes(x)); } }; }
  // what this computer offers a project on the public board, inside the owner's limits: sizes only, no names or serial numbers
  function offer(id) {
    const mins = S.slots.filter(s => s.project === id || s.project === '*').reduce((a, s) => a + ((s.to - s.from + 1440) % 1440 || 1440), 0), part = shares()[id] === undefined ? 100 : shares()[id], day = (S.week ? weekHours() * 60 / 7 : S.slots.length ? Math.min(1440, mins) : 1440) * part / 100, ais = H.ais ? H.ais() : [];
    return { cores: S.on && S.cpu ? Math.max(1, Math.round(os.cpus().length * S.cpu / 100)) : 0, ram: S.on ? S.ram : 0, vram: S.on && S.gpu && H.vram ? H.vram() : 0, ais: S.on && S.gpu ? ais.length : 0, sees: !!(S.on && S.gpu && ais.some(a => a.vision)), hours: Math.round(Math.min(day, S.limits[id] || 1440) / 6) / 10, gb: S.gb };
  }
  const has = id => got.some(x => x.project === id);   // an answer waiting to be handed in
  function take(list, project) { for (const j of (Array.isArray(list) ? list : []).slice(0, 4)) if (j && Object.prototype.hasOwnProperty.call(R, j.recipe) && R[j.recipe].ok(j.params || {}) && Array.isArray(j.files) && j.files.length === R[j.recipe].files && j.files.every(f => f && /^[0-9a-f]{64}$/.test(f.sha) && f.size >= 0 && (f.url && SOURCES.sourceOf(f.url, S.sources) || S.hostFiles)) && (j.pass === undefined || R.rules.passOk(j.recipe, j.pass)) && (j.needs === undefined || R.rules.needsOk(j.needs)) && (j.min === undefined || (R.rules.minOk(j.min) && R.rules.fits(j.min, offer(project)))) && can().includes(j.recipe) && queue.filter(q => q.project === project).length < 8) queue.push({ project, w: String(j.w), i: +j.i, title: String(j.title || '').replace(/[\x00-\x1f]/g, ' ').slice(0, 140), recipe: j.recipe, params: j.params || {}, pass: j.pass, needs: j.needs || {}, files: j.files.map(f => ({ sha: f.sha, size: f.size, url: f.url && SOURCES.sourceOf(f.url, S.sources) ? f.url : undefined })) }); }
  function halt(why) { if (!cur) return; cur.stopped = cur.stopped || why; cur.stop.abort(); if (cur.child) cur.child.kill(); }   // stops a download as well as the work itself
  const giveBack = j => got.push({ project: j.project, w: j.w, i: j.i, back: true, secs: 0 });
  // top power: set the card's own limit for the length of a piece, then put back exactly what was there before
  const smi = a => new Promise(ok => execFile('nvidia-smi', a, { windowsHide: true, timeout: 8000 }, (e, so) => ok(e ? null : String(so).trim())));
  const share = (j, k) => Math.min(S[k], j.needs[k] || S[k]);   // a job may ask for less; the owner's limit always wins
  async function capOn(top) {
    power = 'rest'; if (top >= 100) { power = 'card'; return; } if (S.gpuWas) await capOff();
    const all = (await smi(['--query-gpu=index,power.limit,power.min_limit,power.max_limit', '--format=csv,noheader,nounits']) || '').split('\n').map(l => l.split(',').map(x => parseFloat(x))).filter(x => x.length === 4 && x.every(Number.isFinite));
    const c = H.gpu === undefined ? (all.length === 1 ? all[0] : null) : all.find(x => x[0] === H.gpu); if (!c) return;   // two cards and nobody said which: leave them alone
    const want = Math.round(c[1] * top / 100); if (want < c[2]) return;   // the card cannot go that low: rest instead
    S.gpuWas = { i: c[0], w: c[1] }; save(); if (await smi(['-i', String(c[0]), '-pl', String(want)]) === null) { delete S.gpuWas; save(); return; } power = 'card';
  }
  async function capOff() { if (!S.gpuWas) return; const g = S.gpuWas; if (await smi(['-i', String(g.i), '-pl', String(g.w)]) !== null) { delete S.gpuWas; save(); } }
  if (S.gpuWas) capOff();   // the Room stopped in the middle of a piece
  async function work(j) {
    const t0 = cur.began = Date.now(), dir = path.join(H.workDir, 'run'); fs.mkdirSync(dir, { recursive: true }); const spec = path.join(dir, 'spec.json'), out = path.join(dir, 'out.json'); let r = null;
    const fetching = { signal: cur.stop.signal, bytes: n => { S.down += n; }, may: size => { if (size > left()) { cur.stopped = 'the download limit for tonight'; throw new Error(cur.stopped); } } };
    try {
      const files = []; for (const f of j.files) { files.push(await H.file(f.sha, f.size, j.project, f.url, fetching)); if (cur.stopped) throw new Error(cur.stopped); }
      const no1 = whyNot() || (active(j.project) ? '' : 'its time ended'); if (no1) { cur.stopped = no1; throw new Error(no1); }   // things may have changed during a long download
      const ai = H.ai() || {}; fs.writeFileSync(spec, JSON.stringify({ recipe: j.recipe, params: j.params, files, ai: ai.url, model: ai.model, ais: H.ais ? H.ais() : null })); try { fs.unlinkSync(out); } catch (e) {}
      cur.ran = Date.now(); if (R[j.recipe].uses === 'gpu') await capOn(share(j, 'gpu')); if (cur.stopped) throw new Error(cur.stopped);
      await new Promise((ok, no) => {
        const js = path.join(__dirname, 'recipes.js'), env = { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TEMP, windir: process.env.SystemRoot, PATHEXT: '.COM;.EXE;.BAT;.CMD', PATH: process.env.PATH };   // none of the owner's sign-ins or settings
        const c = cur.child = process.platform === 'win32' ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'lend_run.ps1'), '-Node', process.execPath, '-Script', js, '-Spec', spec, '-Out', out, '-Cpu', String(share(j, 'cpu')), '-RamMB', String(share(j, 'ram') * 1024)], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env, cwd: dir })
          : spawn('nice', ['-n', '19', process.execPath, '--max-old-space-size=' + share(j, 'ram') * 1024, js, spec, out], { stdio: ['ignore', 'ignore', 'pipe'], env, cwd: dir });
        let e = ''; c.stderr.on('data', d => { e = (e + d).slice(-400); }); c.on('error', no); const t = setTimeout(() => halt('took too long'), 12 * 60000); c.on('exit', () => { clearTimeout(t); fs.existsSync(out) ? ok() : no(new Error(cur.stopped || 'it went over the limits or stopped early')); if (e.trim()) lastErr = e.trim(); });
      });
      r = JSON.parse(fs.readFileSync(out, 'utf8'));
    } catch (e) { r = { err: String(e.message || e).slice(0, 160) }; }
    const secs = (Date.now() - t0) / 1000, ran = cur.ran ? (Date.now() - cur.ran) / 1000 : 0; roll(); S.used += secs; S.by[j.project] = (S.by[j.project] || 0) + secs; cur.began = 0;
    if (R[j.recipe].uses === 'gpu') await capOff();
    if (r.err && R[j.recipe].uses === 'gpu' && !(await probe().catch(() => false))) cur.stopped = cur.stopped || 'the local AIs went to rest';   // the card was needed elsewhere
    if (cur.stopped && cur.stopped !== 'took too long') giveBack(j);   // the owner came back or the slot ended: another room can have it, nobody is blamed
    else { got.push({ project: j.project, w: j.w, i: j.i, out: r.out, err: r.err, pass: j.pass && r.out ? R.rules.passed(j.pass, r.out) : undefined, secs: Math.round(secs) }); if (r.out) S.pieces++; }
    if (R[j.recipe].uses === 'gpu' && power !== 'card') rest = Date.now() + Math.min(ran * 1000 * (100 - share(j, 'gpu')) / share(j, 'gpu'), 10 * 60000);
    save(); return !cur.stopped;
  }
  setInterval(() => {
    watch(); if (cur && spent(cur.j.project)) return halt('its hours for tonight are used up'); const why = whyNot(); if (why && cur) return halt(why);
    if (cur && !active(cur.j.project)) return halt('its time slot ended');
    const out2 = queue.filter(j => !active(j.project) || !S.on || (R[j.recipe].uses === 'gpu' && !aiUp())); if (out2.length) { queue = queue.filter(j => !out2.includes(j)); out2.forEach(giveBack); }
    if (cur || why || !queue.length) return;
    const sh = shares(), ps = [...new Set(queue.map(j => j.project))]; if (Object.keys(S.shares).length) { ps.sort((a, b) => usedBy(a) / (sh[a] || .01) - usedBy(b) / (sh[b] || .01)); turn = 0; }   // whoever is furthest below its share tonight goes first
    const next = queue.filter(j => j.project === ps[turn % ps.length]).concat(queue).find(j => R[j.recipe].uses !== 'gpu' || Date.now() >= rest); if (!next) return;
    const j = next; turn++; queue.splice(queue.indexOf(j), 1); cur = { j, at: Date.now(), stop: new AbortController() }; H.changed(); work(j).catch(() => {}).finally(() => { cur = null; H.changed(); if (H.nudge) H.nudge(); });
  }, 2000);
  process.on('exit', () => { if (S.gpuWas) try { execFileSync('nvidia-smi', ['-i', String(S.gpuWas.i), '-pl', String(S.gpuWas.w)], { windowsHide: true, timeout: 5000 }); } catch (e) {} if (mon) mon.kill(); if (cur && cur.child) cur.child.kill(); });
  function set(b) {
    const n = (k, lo, hi) => { if (b[k] !== undefined && Number.isFinite(+b[k])) S[k] = Math.min(hi, Math.max(lo, Math.round(+b[k]))); };
    n('cpu', 0, 100); n('gpu', 0, 100); n('ram', 1, Math.max(1, TOTAL - 2)); n('gb', 0, 500); for (const k of ['on', 'idle', 'plugged', 'hostFiles']) if (typeof b[k] === 'boolean') S[k] = b[k];
    if (Array.isArray(b.slots)) {
      const L = b.slots.slice(0, 24).map(s => ({ project: String(s.project), from: +s.from, to: +s.to })), used = new Set();
      for (const s of L) { if (![s.from, s.to].every(x => Number.isInteger(x) && x >= 0 && x < DAYMIN && x % 5 === 0) || s.from === s.to) return 'Each time slot needs a start and an end, on a 5-minute mark.'; if (s.project !== '*' && !H.projects().some(p => p.id === s.project)) return 'Pick a project for each time slot.'; for (const m of minutesOf(s)) { if (used.has(m)) return 'Two time slots overlap at ' + String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + '.'; used.add(m); } }
      S.week = ''; S.slots = L.sort((x, y) => x.from - y.from);
    }
    if (b.week !== undefined) { if (b.week !== '' && !/^[01]{168}$/.test(b.week)) return 'The calendar did not arrive whole. Try again.'; S.week = b.week; S.slots = []; }
    if (b.shares && typeof b.shares === 'object') { const P = H.projects().map(p => p.id).filter(id => Object.hasOwn(b.shares, id)); if (P.some(id => !Number.isInteger(b.shares[id]) || b.shares[id] < 0 || b.shares[id] > 100)) return 'Each share must be between 0 and 100 percent.'; for (const id of P) S.shares[id] = b.shares[id]; }
    if (b.addSource !== undefined) { const a = SOURCES.place(b.addSource); if (!a) return 'That needs to be a public https address, like https://data.example.org/scans/'; if (!S.sources.includes(a) && S.sources.length < 20) S.sources.push(a); }
    if (b.dropSource !== undefined) S.sources = S.sources.filter(x => x !== b.dropSource);
    if (b.limits && typeof b.limits === 'object') for (const p of H.projects()) if (Object.hasOwn(b.limits, p.id)) { const v = +b.limits[p.id]; if (!Number.isFinite(v) || v < 0 || v > DAYMIN) return 'The hours a night must be between 0 and 24.'; S.limits[p.id] = Math.round(v); }
    save(); watch(); if (!S.on) { halt('off'); } else if (cur && (b.cpu !== undefined || b.ram !== undefined)) halt('limits changed'); H.changed(); return '';
  }
  const out = () => { roll(); return { on: S.on, cpu: S.cpu, gpu: S.gpu, ram: S.ram, ramMax: Math.max(1, TOTAL - 2), idle: S.idle, plugged: S.plugged, gb: S.gb, downMB: Math.round(S.down / 2 ** 20), hostFiles: S.hostFiles, sources: SOURCES.allOf(S.sources).map((x, i) => ({ name: x.name, at: x.at, mine: i >= SOURCES.OFFICIAL.length })), slots: S.slots, week: S.week, weekHours: weekHours(), projects: H.projects().map(p => ({ id: p.id, name: p.name, limit: S.limits[p.id] || 0, share: Math.round(shares()[p.id]), used: Math.floor(usedBy(p.id) / 60) })), turnOf: S.slots.length ? ((slotNow() && H.projects().find(p => p.id === slotNow().project)) || {}).name || '' : '', power, usedMin: Math.round(S.used / 60), pieces: S.pieces, why: whyNot(), now: cur ? cur.j.title : '', waiting: queue.length, aiUp: aiUp(), ai: (H.ais && H.ais().length ? H.ais().map(a => a.model).join(', ') : (H.ai() || {}).model) || '', lastErr }; };
  const dropProject = id => { delete S.limits[id]; delete S.by[id]; delete S.shares[id]; S.slots = S.slots.filter(s => s.project !== id); queue = queue.filter(j => j.project !== id); got = got.filter(x => x.project !== id); if (cur && cur.j.project === id) halt('left the project'); save(); };
  const machine = () => ({ cores: os.cpus().length, ram: Math.round(os.totalmem() / 2 ** 30), vram: H.vram ? H.vram() : 0, cards: H.cards ? H.cards() : [], ais: (H.ais ? H.ais() : []).length });   // what is in the machine, for its owner to see
  return { report, take, has, offer, pc: machine, set, out, dropProject, places: () => S.sources };
};
