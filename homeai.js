// Local AIs the Room sets up by itself. It looks at this computer's graphics card and memory, suggests a set of
// minds that fits (two or more), downloads the program that runs them (llama.cpp) and the models, checks what it
// can against known fingerprints, and keeps them running while the Room runs.
// The suggestion is only a default: the owner can add any model file, any link to a model file, and remove any mind.
// Nothing here is specific to one computer; a config may replace the lists.
'use strict';
const uses = b => ' It takes about ' + (Math.round((b / 1e9 * 1.05 + 1.3) * 2) / 2) + ' GB of memory while it runs.';   // measured 12-31: the 1.2 GB one settles at 2.6 GB
const net = require('net');
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');

const REL = 'https://github.com/ggml-org/llama.cpp/releases/download/b13584/';
const RUNNERS = {
  cuda: [
    { name: 'llama-b13584-bin-win-cuda-13.5-x64.zip', url: REL + 'llama-b13584-bin-win-cuda-13.5-x64.zip', bytes: 239833341, sha: '3517d60026fdd97df5e972770d32ac14096fe00934a475dadf09d3ad52d573cd' },
    { name: 'cudart-llama-bin-win-cuda-13.5-x64.zip', url: REL + 'cudart-llama-bin-win-cuda-13.5-x64.zip', bytes: 426314199, sha: 'c2bf4cc202bfbaaa7a0b75f5082457c3811326947bb216059b72839d844e9cba' }],
  vulkan: [
    { name: 'llama-b13584-bin-win-vulkan-x64.zip', url: REL + 'llama-b13584-bin-win-vulkan-x64.zip', bytes: 31125428, sha: '7d4e626f47b5e200819ab21745386cd745dbcf0e8fc5015418ee30740eb5cf0f' }]
};
const HF = (repo, file) => 'https://huggingface.co/' + repo + '/resolve/main/' + file;
// The models the suggestion draws from, best first. Different makers on purpose: two minds should not be one mind twice.
const MODELS = [
  { id: 'muse-glimmer-30b', name: 'Muse Glimmer 1.5 (30B)', by: 'Meta', file: 'Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf', url: HF('meta-models/Muse-Glimmer-1.5-30B-GGUF', 'Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf'), bytes: 15686273440, sha: 'ded20b3bb3e98b9872a53e6e4c59b4b2e4c77d793c9559ac5c534d415addeb91' },
  { id: 'minicpm5-15b', name: 'MiniCPM 5 (15B)', by: 'OpenBMB', file: 'MiniCPM5-15B-A2.5B-Q4_K_M.gguf', url: HF('openbmb/MiniCPM5-15B-A2.5B-GGUF', 'MiniCPM5-15B-A2.5B-Q4_K_M.gguf'), bytes: 9115883936, sha: '658e7b698a9ad0a7bd061b9a676a48c5c6acc0cf8bb98e327d6b3c8b306cf523' },
  { id: 'qwen3.5-9b', name: 'Qwen 3.5 (9B)', by: 'Alibaba', file: 'Qwen3.5-9B-Q4_K_M.gguf', url: HF('unsloth/Qwen3.5-9B-GGUF', 'Qwen3.5-9B-Q4_K_M.gguf'), bytes: 5680522464, sha: '03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8' },
  { id: 'gemma-4-e4b', name: 'Gemma 4 (E4B)', by: 'Google', file: 'gemma-4-E4B-it-Q4_K_M.gguf', url: HF('unsloth/gemma-4-E4B-it-GGUF', 'gemma-4-E4B-it-Q4_K_M.gguf'), bytes: 4977171584, sha: '85a896a047553e842f25297ee5b031d64ff30147d9c4af17b1e4b394cd1fab87' },
  { id: 'nemotron-bolt-e4b', name: 'Nemotron 3.5 Bolt (E4B)', by: 'NVIDIA', file: 'NVIDIA-Nemotron-3.5-Bolt-E4B-UD-Q4_K_XL.gguf', url: HF('unsloth/NVIDIA-Nemotron-3.5-Bolt-E4B-GGUF', 'NVIDIA-Nemotron-3.5-Bolt-E4B-UD-Q4_K_XL.gguf'), bytes: 5060482240, sha: '84ff34f5834b929043f5ae74799e8d562d4056998f6a5923ceb44831e8ad84d6' },
  { id: 'dr-tulu2-4b', name: 'DR Tulu 2 (4B)', by: 'Allen Institute for AI', file: 'allenai_DR-Tulu2-4B-Q4_K_M.gguf', url: HF('bartowski/allenai_DR-Tulu2-4B-GGUF', 'allenai_DR-Tulu2-4B-Q4_K_M.gguf'), bytes: 2736583872, sha: '06507ef35b9f538131b44a64bf49708578ecc615747a51edaba4d45e7e51dc08' }
];
// For small graphics cards and for computers without one. Measured 12-30 on a laptop with a 2 GB MX550 and 16 GB of memory, words out
// per second (tokens): this one whole on the card 57, on the processor alone 14; the 4B split between card and memory 8, processor alone 6.
const TINY = { id: 'qwen3.5-2b', name: 'Qwen 3.5 (2B)', by: 'Alibaba', file: 'Qwen3.5-2B-Q4_K_M.gguf', url: HF('unsloth/Qwen3.5-2B-GGUF', 'Qwen3.5-2B-Q4_K_M.gguf'), bytes: 1280835840, sha: 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223' };
const gb = n => (n / 1e9 >= 10 ? Math.round(n / 1e9) : Math.round(n / 1e8) / 10) + ' GB';

module.exports = function homeAI(opt) {
  opt = opt || {};
  const tiny = opt.tiny || (opt.models ? null : TINY);
  const DIR = opt.dir, PORT = opt.port || 8191, models = opt.models || MODELS, runners = opt.runners || RUNNERS;
  const RUN = path.join(DIR, 'runner'), MOD = path.join(DIR, 'models'), GOT = path.join(DIR, 'got'), MARK = path.join(DIR, 'installed.json');
  const st = { step: '', text: '', pct: 0, err: '', busy: false };
  const procs = {}; let wanted = false, mine = null, theCard = null;
  const have = f => { try { return fs.statSync(f).size; } catch (e) { return -1; } };
  const slug = f => path.basename(String(f)).replace(/\.gguf$/i, '').replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 60) || 'model';

  function card() {
    if (theCard) return theCard;
    if (opt.card) return theCard = opt.card;
    try {
      const rows = cp.execFileSync('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 8000 }).toString().trim().split(/\r?\n/).map(r => r.split(',').map(x => x.trim())).filter(r => +r[1] > 0);
      if (rows.length) { rows.sort((a, b) => b[1] - a[1]); return theCard = { kind: 'cuda', name: rows[0][0], mb: +rows[0][1] }; }
    } catch (e) {}
    return theCard = { kind: 'vulkan', name: '', mb: 0 };
  }
  // What fits this computer. On a card: as many different models as fit beside each other (up to four), each needing its
  // file size plus working room. If two different ones do not fit, one model serves two minds. A small card, or none, gets the
  // small model: whole on the card it answers about seven times faster than a bigger one that is split with normal memory.
  function recommend() {
    const c = card(), ramMB = Math.round(os.totalmem() / 1048576), small = models[models.length - 1];
    const need = m => m.bytes / 1048576 + Math.max(1500, m.bytes / 1048576 * .3), room0 = c.mb - 1200;   // the file, plus its memory for a 16k chat and working room
    if (room0 >= need(small)) {
      for (let from = 0; from < models.length; from++) {   // the best set of different models that fit side by side
        let room = room0; const set = [];
        for (const m of models.slice(from)) { if (set.length >= 4) break; if (need(m) <= room) { set.push(m); room -= need(m); } }
        if (set.length >= 2) return set.map(m => ({ src: 'auto', model: m, np: 1, ctx: 16384 }));
      }
      const one = models.find(m => need(m) <= room0) || small;   // only one fits: it serves two minds
      return [{ src: 'auto', model: one, np: 2, ctx: 16384 }];
    }
    if (tiny) return [{ src: 'auto', model: tiny, np: 2, ctx: 8192 }];
    return [{ src: 'auto', model: small, np: 2, ctx: ramMB >= 15000 && !c.mb ? 16384 : 8192 }];
  }
  const ctxFor = () => { const mb = card().mb; return mb >= 10000 ? 32768 : mb >= 5000 ? 16384 : 8192; };
  const slots = () => mine || recommend();
  const minds = () => slots().reduce((a, s) => a + (s.np || 1), 0);
  // the owner's own additions: a model file already on this computer, or a link to any model file
  function add(c) {
    const cur = slots().slice(); let s;
    if (c && c.file) { const f = path.resolve(String(c.file).replace(/^"|"$/g, '')); if (!/\.gguf$/i.test(f)) return 'That is not a model file. Pick a file that ends in .gguf'; if (have(f) <= 0) return 'That file was not found: ' + f.slice(0, 160); if (cur.some(x => x.model.path === f)) return 'That file is already on the list.'; s = { src: 'file', model: { id: slug(f), name: path.basename(f), by: 'your own file', path: f, file: path.basename(f), bytes: have(f), own: true }, np: 1, ctx: ctxFor() }; }
    else if (c && c.url) { let u; try { u = new URL(String(c.url).replace(/\/blob\//, '/resolve/')); } catch (e) { return 'That link could not be read.'; } if (!/^https?:$/.test(u.protocol) || !/\.gguf$/i.test(u.pathname)) return 'The link has to point at a model file that ends in .gguf'; if (cur.some(x => x.model.url === u.href)) return 'That link is already on the list.'; const nm = decodeURIComponent(path.posix.basename(u.pathname)); s = { src: 'url', model: { id: slug(nm), name: nm, by: u.host, url: u.href, file: nm.replace(/[^A-Za-z0-9._-]+/g, '-'), bytes: 0 }, np: 1, ctx: ctxFor() }; }
    else return 'Nothing to add.';
    let id = s.model.id, n = 2; while (cur.some(x => x.model.id === id)) id = s.model.id + '-' + n++; s.model.id = id;
    cur.push(s); mine = cur; clear(); return '';
  }
  function remove(i) { const cur = slots().slice(); if (!(i >= 0 && i < cur.length)) return 'No such mind.'; cur.splice(i, 1); mine = cur; clear(); return ''; }
  function twice(i, np) { const cur = slots().map(s => Object.assign({}, s)); if (!cur[i]) return 'No such mind.'; cur[i].np = Math.max(1, Math.min(4, +np || 1)); mine = cur; clear(); return ''; }
  function reset() { mine = null; clear(); }
  function clear() { if (!st.busy) Object.assign(st, { err: '', step: '', pct: 0, text: '' }); }

  const mfile = m => m.path || path.join(MOD, m.file);
  // two builds of the program can be here: the one for NVIDIA's own CUDA, and the Vulkan one, which also runs on older drivers
  const RUNVK = path.join(DIR, 'runner-vulkan'), runDir = () => (mark() || {}).run === 'runner-vulkan' ? RUNVK : RUN;
  const exe = () => path.join(runDir(), 'llama-server.exe');
  const mark = () => { try { return JSON.parse(fs.readFileSync(MARK, 'utf8')); } catch (e) { return null; } };
  const keyOf = s => (s.model.path || s.model.url || s.model.id) + '*' + (s.np || 1);
  function installed() { const m = mark(); return !!(m && Array.isArray(m.slots) && m.slots.length && fs.existsSync(exe()) && m.slots.every(s => have(s.path) === s.bytes)); }
  function ready() { const m = mark(); return installed() && ((!mine && m.mine) || m.slots.map(s => s.key).join('|') === slots().map(keyOf).join('|')); }
  // The Room's own earlier suggestion, now that it knows better: what it would pick today, or null. A list the owner made is never touched.
  function better() { const m = mark(); if (!installed() || m.mine || mine) return null; const r = recommend(); if (m.slots.map(s => s.key).join('|') === r.map(keyOf).join('|') || r[0].model !== tiny) return null; return { name: tiny.name, gb: Math.round(tiny.bytes / 1e8) / 10, busy: st.busy, pct: st.pct, err: st.err }; }
  function plan() {
    const c = card(), run = runners[c.kind] || runners.vulkan, sl = slots(), unknown = sl.some(s => !s.model.own && !s.model.bytes);
    const need = (fs.existsSync(exe()) ? 0 : run.reduce((a, r) => a + r.bytes, 0)) + sl.reduce((a, s) => a + (s.model.own || have(mfile(s.model)) === s.model.bytes ? 0 : s.model.bytes), 0);
    let free = -1; try { fs.mkdirSync(DIR, { recursive: true }); const s = fs.statfsSync(DIR); free = s.bavail * s.bsize; } catch (e) {}
    const n = minds(), ramMB = Math.round(os.totalmem() / 1048576);
    const what = c.mb ? 'your ' + c.name + ' (' + Math.round(c.mb / 1024) + ' GB)' : 'this computer\'s own memory (' + Math.round(ramMB / 1024) + ' GB), with no NVIDIA graphics card to help';
    return { card: c, run, slots: sl, bytes: need, free, minds: n, suggested: !mine,
      line: (mine ? 'Your list: ' : 'Suggested for this computer: ') + n + ' mind' + (n === 1 ? '' : 's') + ' on ' + what + '. ' + (!mine && sl[0] && sl[0].model === tiny ? 'A small model on purpose: on this computer a bigger one would answer very slowly. You can still pick any other below. ' : '') + (need ? 'Download: ' + gb(need) + (unknown ? ' plus the models you linked' : '') + '.' : 'Nothing to download.') };
  }
  // The table's own chooser: every model the owner can take, each with how it would run on this computer. Only advice: any of them can be picked.
  function fit(bytes) {
    const c = card(), mb = bytes / 1048576, ram = os.totalmem() / 1048576;
    if (c.mb && mb + 400 <= c.mb - 150) return 'Fits on your graphics card. Fast.';
    if (mb + 2500 > ram * .8) return 'Too big for this computer\'s memory. It may not start.';
    if (c.mb && mb < c.mb * 2.5) return 'Only partly fits on your graphics card. Slower.';
    return 'Runs from normal memory. ' + (mb < 1700 ? 'Fairly slow.' : 'Slow.');
  }
  function choices() {
    const m = mark(), out = [], rec = recommend().map(s => s.model.id); for (const s of (m && m.slots) || []) if (!s.via && have(s.path) === s.bytes && !out.some(x => x.id === s.id)) out.push({ id: s.id, name: s.name, by: s.by || '', gb: Math.round(s.bytes / 1e8) / 10, have: true, fit: fit(s.bytes) + uses(s.bytes) });
    for (const x of models.concat(tiny && !models.includes(tiny) ? [tiny] : []).slice().sort((a, b) => a.bytes - b.bytes)) if (!out.some(y => y.id === x.id)) out.push({ id: x.id, name: x.name, by: x.by, gb: Math.round(x.bytes / 1e8) / 10, have: have(mfile(x)) === x.bytes, fit: fit(x.bytes) + uses(x.bytes) });
    for (const x of out) x.best = rec.includes(x.id); return out.sort((a, b) => b.best - a.best || b.have - a.have || a.gb - b.gb);
  }
  // Get one model (nothing is fetched twice) and give back what a seat needs. what: { id } from the list, { file } or { url }.
  async function getOne(what) {
    if (st.busy) throw new Error('Another model is on its way. Wait for it first.'); if (process.platform !== 'win32') throw new Error('The built-in local AI is for Windows so far.');
    const old = mark(), slot0 = old && old.slots.find(s => s.id === what.id && have(s.path) === s.bytes); if (slot0 && fs.existsSync(exe()) && !what.runner) return seatOf(slot0);
    let model = what.id && models.concat(tiny || []).find(x => x.id === what.id), ctx;
    if (!model) { const keep = mine; mine = []; let e, s; try { e = add(what); s = mine && mine[0]; } finally { mine = keep; } if (e) throw new Error(e); model = s.model; ctx = s.ctx; const same = old && old.slots.find(x => x.path === mfile(model) && have(x.path) === x.bytes); if (same && fs.existsSync(exe()) && !what.runner) return seatOf(same); while (old && old.slots.some(x => x.id === model.id && x.path !== mfile(model))) model.id += '-b'; }
    model = Object.assign({}, model); ctx = ctx || (model.id === (tiny || {}).id ? 8192 : card().mb >= 5000 ? 16384 : 8192);
    Object.assign(st, { busy: true, err: '', step: 'download', pct: 0, text: 'Getting ' + model.name });
    try {
      for (const d of [RUN, MOD, GOT]) fs.mkdirSync(d, { recursive: true });
      const run = fs.existsSync(exe()) && !what.runner ? [] : runners[card().kind] || runners.vulkan, items = run.map(r => ({ it: r, dest: path.join(GOT, r.name) })); if (!model.own) items.push({ it: model, dest: mfile(model) });
      const all = items.reduce((a, x) => a + (have(x.dest) === x.it.bytes ? 0 : x.it.bytes || 0), 0); let free = -1; try { const s = fs.statfsSync(DIR); free = s.bavail * s.bsize; } catch (e) {} if (free >= 0 && all && free < all * 1.1 + 2e9) throw new Error('Not enough room on the drive: this needs about ' + gb(all * 1.1 + 2e9) + ' free.');
      let done = 0; for (const x of items) { await fetchOne(x.it, x.dest, (label, at) => { st.pct = Math.min(99, Math.floor((done + at) / (all || x.it.bytes || 1) * 100)); st.text = 'Getting ' + label; }); done += x.it.bytes || 0; }
      for (const r of run) await unzip(path.join(GOT, r.name), RUN); if (!fs.existsSync(exe())) throw new Error('The program that runs the models did not unpack.'); for (const r of run) fs.rmSync(path.join(GOT, r.name), { force: true });
      const m = mark() || { runner: card().kind, run: path.basename(RUN), at: Date.now(), slots: [] }, was = m.slots.find(x => x.path === mfile(model)); if (was) { was.bytes = have(was.path); fs.writeFileSync(MARK, JSON.stringify(m, null, 1)); Object.assign(st, { step: 'ready', text: '', pct: 100 }); return seatOf(was); }   // a piece put back: same seat, same port
      let port = PORT; while (m.slots.some(s => s.port === port)) port++;
      const s = { key: (model.path || model.url || model.id) + '*1', id: model.id, name: model.name, by: model.by, path: mfile(model), bytes: have(mfile(model)), ctx, np: 1, port }; m.slots.push(s); m.mine = true; fs.writeFileSync(MARK, JSON.stringify(m, null, 1));
      Object.assign(st, { step: 'ready', text: '', pct: 100 }); return seatOf(s);
    } catch (e) { st.err = String(e.message || e).slice(0, 300); st.step = 'failed'; st.text = ''; throw e; } finally { st.busy = false; }
  }
  // The pieces one seat needs, in plain words. deep: also start the program once (without a model), which shows a missing Windows file or a block.
  async function check(port, deep) {
    const m = mark(), s = m && m.slots.find(x => x.port === port), out = [], say = (what, ok, t, label) => out.push({ what, ok, say: t, label });
    if (!s) { say('Its model', false, 'No model is installed for it yet.', 'Get the best fit'); return out; }
    if (have(s.path) === s.bytes) say('Its model', true, s.name + ' is here.'); else say('Its model', false, s.name + (fs.existsSync(s.path) ? ' is incomplete.' : ' is missing from this computer.'));
    if (!fs.existsSync(exe())) { say('The program that runs it', false, 'It is missing. An antivirus may have removed it.'); return out; }
    if (deep) { runtime(); const code = await new Promise(r => { try { cp.execFile(exe(), ['--version'], { windowsHide: true, timeout: 30000, cwd: path.dirname(exe()) }, e => r(e ? (typeof e.code === 'number' ? e.code >>> 0 : e.code || 1) : 0)); } catch (e) { r('damaged or blocked'); } }); say('The program that runs it', code === 0, code === 0 ? 'Works on this computer.' : 'It does not start: ' + (CODES[code] || (typeof code === 'string' ? code : 'code ' + code)) + '.', 'Get a fresh copy'); }
    else say('The program that runs it', true, 'Installed.');
    return out;
  }
  async function repair(port) {
    const m = mark(), s = m && m.slots.find(x => x.port === port); if (!s) { const r = recommend()[0]; return getOne({ id: r.model.id }); }
    const bad = (await check(port, true)).find(c => !c.ok && /program/.test(c.what)), key = String(s.key || '').replace(/\*\d+$/, '');
    if (have(s.path) !== s.bytes && !models.concat(tiny || []).some(x => x.id === s.id) && !/^https?:/i.test(key)) throw new Error('its model file is gone from ' + s.path + '. Put it back, or pick another model on its card.');
    if (have(s.path) !== s.bytes && fs.existsSync(s.path) && String(s.path).startsWith(MOD)) fs.renameSync(s.path, s.path + '.broken');
    return getOne(Object.assign({ runner: !!bad }, models.concat(tiny || []).some(x => x.id === s.id) ? { id: s.id } : /^https?:/i.test(key) ? { url: key } : { file: s.path }));
  }
  // The real proof: load it and have it answer once.
  async function tryOut(port) {
    const m = mark(), s = m && m.slots.find(x => x.port === port); if (!s) throw new Error('no model is installed for it yet'); const t0 = Date.now(); if (!(await start(port))) throw new Error(problem(port)); const t1 = Date.now();
    const r = await fetch('http://127.0.0.1:' + port + '/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: s.id, messages: [{ role: 'user', content: 'Say hello in one short, friendly sentence.' }], max_tokens: 60, chat_template_kwargs: { enable_thinking: false } }), signal: AbortSignal.timeout(180000) }), j = await r.json(), text = String((((j.choices || [])[0] || {}).message || {}).content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (!text) throw new Error('it loaded, but gave an empty answer'); return { text: text.slice(0, 300), load: Math.round((t1 - t0) / 1000), secs: Math.round((Date.now() - t1) / 100) / 10 };
  }
  // A slot may carry its own start settings (args), or be looked after by a program of its own (kept): then the Room only talks to it.
  const seatOf = s => s.kept ? { baseUrl: 'http://127.0.0.1:' + s.port + '/v1', model: s.id, ctxWindow: s.ctx || 8192, modelName: s.name, managed: false } : Object.assign({ baseUrl: 'http://127.0.0.1:' + s.port + '/v1', model: s.id, ctxWindow: s.ctx || 8192, homePort: s.port, modelName: s.name }, tiny && s.id === tiny.id ? { thinking: 'off' } : {});
  const sha = f => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no); });

  // one file: from a folder on this computer (a test, or a copy handed over on a stick) or from the web, picked up where it stopped
  async function fetchOne(item, dest, prog) {
    if (item.bytes && have(dest) === item.bytes) return;
    const part = dest + '.part', from = item.from, label = item.name || item.file;
    if (from && fs.existsSync(from)) { st.text = 'Copying ' + label + '\u2026'; await fs.promises.copyFile(from, part); if (!item.bytes) item.bytes = have(part); }
    else {
      for (let attempt = 0; ; attempt++) {
        let at = Math.max(0, have(part)); if (item.bytes && at > item.bytes) { fs.rmSync(part, { force: true }); at = 0; }
        if (item.bytes && at === item.bytes) break;
        try {
          const r = await fetch(item.url, { headers: at ? { Range: 'bytes=' + at + '-' } : {}, redirect: 'follow' });
          if (!(r.status === 200 || r.status === 206)) { const er = new Error(label + ': the server answered ' + r.status + (r.status === 401 || r.status === 403 ? '. That model needs a sign-in on its own site; download it there and add the file instead.' : r.status === 404 ? '. Check the link.' : '')); er.final = r.status >= 400 && r.status < 500 && r.status !== 429; throw er; }
          if (r.status === 200 && at) { fs.rmSync(part, { force: true }); at = 0; }
          if (!item.bytes) { const cr = /\/(\d+)\s*$/.exec(r.headers.get('content-range') || ''), cl = +r.headers.get('content-length') || 0; item.bytes = cr ? +cr[1] : cl ? cl + at : 0; if (!item.bytes) throw new Error('the server did not say how big the file is'); let fr = -1; try { const s = fs.statfsSync(DIR); fr = s.bavail * s.bsize; } catch (e) {} if (fr >= 0 && fr < (item.bytes - at) + 2e9) { try { await r.body.cancel(); } catch (e) {} const er = new Error('Not enough room on the drive for ' + label + ' (' + gb(item.bytes) + ').'); er.final = true; throw er; } }
          const out = fs.createWriteStream(part, { flags: at ? 'a' : 'w' }); let last = 0;
          for await (const chunk of r.body) { if (!out.write(chunk)) await new Promise(x => out.once('drain', x)); at += chunk.length; if (Date.now() - last > 700) { last = Date.now(); prog(label, at, item.bytes); } }
          await new Promise((x, y) => out.end(e => e ? y(e) : x()));
          if (at >= item.bytes) break;
        } catch (e) { if (e.final) throw e; if (attempt >= 6) throw new Error('The download kept stopping (' + String(e.message || e).slice(0, 80) + '). Click again to carry on from where it stopped.'); await new Promise(x => setTimeout(x, 3000)); }
      }
    }
    if (have(part) !== item.bytes) throw new Error(label + ' came out the wrong size. Click again to retry.');
    if (item.sha) { st.text = 'Checking ' + label + '\u2026'; if (await sha(part) !== item.sha) { fs.rmSync(part, { force: true }); throw new Error(label + ' did not match its fingerprint, so it was thrown away. Click again to retry.'); } }
    fs.renameSync(part, dest);
  }
  const unzip = (zip, into) => new Promise((ok, no) => { fs.mkdirSync(into, { recursive: true });
    const wtar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), fail = () => no(new Error('Could not unpack ' + path.basename(zip)));
    const ps = () => cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Expand-Archive -LiteralPath $env:RZIP -DestinationPath $env:RINTO -Force'], { windowsHide: true, timeout: 900000, env: Object.assign({}, process.env, { RZIP: zip, RINTO: into }) }, e => e ? fail() : ok());
    if (fs.existsSync(wtar)) cp.execFile(wtar, ['-xf', zip, '-C', into], { windowsHide: true, timeout: 600000 }, e => e ? ps() : ok()); else ps(); });

  async function install() {
    if (st.busy) return; if (ready()) { st.step = 'ready'; return; }
    Object.assign(st, { busy: true, err: '', step: 'download', pct: 0, text: 'Starting\u2026' });
    try {
      if (process.platform !== 'win32') throw new Error('The built-in local AI is for Windows so far.');
      const p = plan(), sl = p.slots.map(s => Object.assign({}, s, { model: Object.assign({}, s.model) })); if (!sl.length) throw new Error('There is no mind on the list.');
      if (p.free >= 0 && p.free < p.bytes * 1.3 + 2e9) throw new Error('Not enough room on the drive: this needs about ' + gb(p.bytes * 1.3 + 2e9) + ' free.');
      for (const d of [RUN, MOD, GOT]) fs.mkdirSync(d, { recursive: true });
      const items = []; if (!fs.existsSync(exe())) for (const r of p.run) items.push({ it: r, dest: path.join(GOT, r.name) });
      for (const s of sl) if (!s.model.own) items.push({ it: Object.assign(s.model, { name: s.model.name }), dest: path.join(MOD, s.model.file) });
      let done = 0;
      for (let k = 0; k < items.length; k++) { const x = items[k];
        await fetchOne(x.it, x.dest, (label, at, of) => { const all = items.reduce((a, y) => a + (y.it.bytes || 0), 0) || 1; st.pct = Math.min(99, Math.floor((done + at) / all * 100)); st.text = 'Downloading ' + label + ' (' + (k + 1) + ' of ' + items.length + '): ' + gb(at) + ' of ' + gb(of); });
        done += x.it.bytes || 0; }
      st.step = 'unpack'; st.text = 'Unpacking\u2026'; st.pct = 99;
      if (!fs.existsSync(exe())) for (const r of p.run) await unzip(path.join(GOT, r.name), RUN);
      if (!fs.existsSync(exe())) throw new Error('The program that runs the models did not unpack.');
      fs.writeFileSync(MARK, JSON.stringify({ runner: p.card.kind, run: path.basename(runDir()), mine: !!mine, at: Date.now(), slots: sl.map((s, i) => ({ key: keyOf(p.slots[i]), id: s.model.id, name: s.model.name, by: s.model.by, path: mfile(s.model), bytes: have(mfile(s.model)), ctx: s.ctx || 8192, np: s.np || 1, port: PORT + i })) }, null, 1));
      for (const r of p.run) fs.rmSync(path.join(GOT, r.name), { force: true });
      Object.assign(st, { step: 'ready', text: '', pct: 100 });
    } catch (e) { st.err = String(e.message || e).slice(0, 300); st.step = 'failed'; st.text = ''; }
    st.busy = false;
  }

  const upAt = async port => { try { return (await fetch('http://127.0.0.1:' + port + '/health', { signal: AbortSignal.timeout(2500) })).ok; } catch (e) { return false; } };
  // The model program needs three Microsoft runtime files that a fresh Windows may not have. The Room carries them, and puts
  // them beside the program only where Windows has none.
  function runtime() { try { const from = path.join(__dirname, 'vcrt'), sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
    for (const f of fs.readdirSync(from)) if (/\.dll$/i.test(f) && (opt.vcrt || !fs.existsSync(path.join(sys, f))) && !fs.existsSync(path.join(runDir(), f))) fs.copyFileSync(path.join(from, f), path.join(runDir(), f)); } catch (e) {} }
  const CODES = { 3221225781: 'a Windows runtime file it needs is missing', 3221225501: 'this processor is too old for it', 3221225477: 'it crashed while loading', 3221225622: 'Windows or an antivirus blocked it' };
  // The card's driver is older than the CUDA build wants: get the Vulkan build once, and use that from then on.
  let swap = null; const cudaTrouble = why => /\bcuda\b|\bPTX\b|cudart|nvcuda/i.test(why || '') && !/out of memory/i.test(why);
  function toVulkan() {
    return swap = swap || (async () => {
      if (opt.note) opt.note('The graphics driver on this computer is older than the local AI program expects. The Room is getting the version that works with it (' + Math.round(runners.vulkan[0].bytes / 1048576) + ' MB). Nothing for you to do.');
      fs.mkdirSync(GOT, { recursive: true });
      for (const r of runners.vulkan) { const z = path.join(GOT, r.name); await fetchOne(Object.assign({}, r), z, () => {}); await unzip(z, RUNVK); fs.rmSync(z, { force: true }); }
      if (!fs.existsSync(path.join(RUNVK, 'llama-server.exe'))) throw new Error('the other version did not unpack');
      fs.writeFileSync(MARK, JSON.stringify(Object.assign(mark(), { run: 'runner-vulkan' }), null, 1));
    })().catch(e => { swap = null; throw e; });
  }
  // Does all of it fit on the card right now? Then say so outright: left to fit itself, the program keeps half a gigabyte free, which on a 2 GB card splits the model.
  function whole(s) { if (!tiny || s.id !== tiny.id || card().kind !== 'cuda') return false; try { const free = opt.freeMB !== undefined ? opt.freeMB : Math.max(...cp.execFileSync('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 8000 }).toString().trim().split(/\r?\n/).map(Number)); return free >= s.bytes / 1048576 + 400; } catch (e) { return false; } }
  function launch(s) {
    if (procs[s.port] && procs[s.port].proc) return;
    const P = procs[s.port] = procs[s.port] || { tries: 0 }; P.resting = false;
    runtime();
    const log = fs.openSync(path.join(DIR, 'server-' + s.port + '.log'), 'a');
    // It did not start last time? Ask for less each time: let the program fit itself to the card, then a shorter memory, then the processor alone.
    P.rung = Math.min(3, Math.max(P.rung || 0, P.tries)); const ctx = P.rung >= 2 ? Math.min(s.ctx || 8192, 8192) : s.ctx || 8192; try { P.logAt = fs.fstatSync(log).size; } catch (e) { P.logAt = 0; }
    const args = ['-m', s.path, '--host', '127.0.0.1', '--port', String(s.port)].concat(P.rung === 0 ? (whole(s) ? ['-ngl', '999'] : ['-fitt', '512']) : P.rung === 3 ? ['-ngl', '0', '--device', 'none'] : [], ['-np', String(Math.max(2, s.np || 1)), '-c', String(ctx), '-kvu'], ['--jinja', '-a', s.id, '--no-webui'], P.plain ? [] : ['--cache-ram', '256', '--ctx-checkpoints', '4'], opt.args || [], P.rung === 3 ? [] : s.args || [])   // old prompts kept in normal memory: without a limit they may grow to 8 GB;
    const pr = cp.spawn(exe(), args, { cwd: runDir(), windowsHide: true, stdio: ['ignore', log, log] }); P.proc = pr; fs.closeSync(log);
    pr.on('error', e => { P.why = String(e.message || e); P.tries = 5; if (P.proc === pr) P.proc = null; });
    pr.on('exit', code => { if (pr.rested) { if (P.proc === pr) P.proc = null; return; } if (P.off) return; P.why = whyNot(s.port, P.logAt) || CODES[code] || 'the program stopped with code ' + code; if (P.proc === pr) P.proc = null;
      if (wanted && !P.plain && /invalid argument|unknown argument|unrecognized/i.test(P.why)) { P.plain = true; return launch(s); }   // a version that does not know the two memory limits starts without them
      if (wanted && cudaTrouble(P.why) && runDir() === RUN) { P.swapping = true; toVulkan().then(() => { P.tries = 0; P.rung = 0; P.swapping = false; if (wanted) launch(s); }, e => { P.swapping = false; P.tries = 5; P.why = 'the graphics driver is too old for it, and the version for older drivers could not be fetched: ' + String(e.message || e).slice(0, 120) + '. Updating the NVIDIA driver also fixes it'; }); return; }
      if (wanted && P.tries++ < 5) P.timer = setTimeout(async () => { if (!(await upAt(s.port))) launch(s); }, 4000 * P.tries); });   // another Room may have brought it up meanwhile
  }
  // the last thing the model program complained about, in its own words
  function whyNot(port, from) { try { const f = path.join(DIR, 'server-' + port + '.log'), t = fs.readFileSync(f).subarray(from || 0).toString('utf8').split(/\r?\n/).filter(l => /error|fail|unable|not enough|out of|unknown|unsupported|cannot|invalid argument/i.test(l)); return (t.pop() || '').replace(/^[\d.\s|IWEDiwed:-]+/, '').slice(0, 200); } catch (e) { return ''; } }
  const problem = port => { if (!mark()) return 'no model is installed'; if (!fs.existsSync(exe())) return 'the program that runs the model is missing'; const s = mark().slots.find(x => x.port === port); if (!s) return 'this model is no longer on the list'; if (have(s.path) !== s.bytes) return 'the model file is missing or incomplete: ' + s.path; const P = procs[port]; return (P && P.why) || 'the model was still loading after 6 minutes'; };
  // how much of the model went onto the graphics card, from the program's own log
  function onCard(s) { try { const t = fs.readFileSync(path.join(DIR, 'server-' + s.port + '.log')).subarray((procs[s.port] || {}).logAt || 0).toString('utf8'), m = [...t.matchAll(/offloaded (\d+)\/(\d+) layers to GPU/g)].pop(); return m ? [+m[1], +m[2]] : null; } catch (e) { return null; } }
  function tellSpeed(s) { const P = procs[s.port], c = onCard(s); if (!P || P.told || !opt.note || card().kind !== 'cuda') return; const n = P.rung === 3 ? 0 : c ? c[0] : -1, of = c ? c[1] : 0; if (n < 0 || (of && n >= of)) return; P.told = true;   // once: it loads again after every rest
    opt.note(s.name + (n ? ' only fits partly on the graphics card (' + n + ' of ' + of + ' layers). The rest runs from normal memory, so it answers slower.' : ' did not fit on the graphics card, so it runs from normal memory and answers slowly.') + ' A smaller model, or one model for both seats, would be faster.'); }
  // start every mind (or the one on a given port) and wait until it answers
  // Two models that do not both fit: a seat on normal memory is far slower than two seats sharing the one that is on the card.
  // Only for a list the Room suggested itself; a list the owner made is left as it is, and the table is told.
  const doors = {};
  function door(s) { if (doors[s.port]) return Promise.resolve(); return new Promise(ok => { const d = net.createServer(c => { const u = net.connect(s.via, '127.0.0.1'); c.on('error', () => u.destroy()); u.on('error', () => c.destroy()); c.pipe(u); u.pipe(c); }); d.on('error', () => ok()); d.listen(s.port, '127.0.0.1', () => { doors[s.port] = d; d.unref(); ok(); }); }); }
  async function share(s) {
    const m = mark(), P = procs[s.port], c = onCard(s); if (!m || m.mine || !P || !P.proc || card().kind !== 'cuda') return false;
    if (P.rung !== 3 && (!c || c[0] >= c[1])) return false;
    const a = m.slots.find(x => { const q = procs[x.port], k = x.port !== s.port && !x.via && q && q.proc && q.rung !== 3 && onCard(x); return k && k[0] >= k[1]; }); if (!a) return false;
    const pr = P.proc; P.off = true; P.proc = null; await new Promise(ok => { pr.once('exit', ok); try { pr.kill(); } catch (e) {} setTimeout(ok, 5000); });
    s.via = a.port; m.slots.find(x => x.port === s.port).via = a.port; fs.writeFileSync(MARK, JSON.stringify(m, null, 1)); await door(s);
    if (opt.note) opt.note(s.name + ' does not fit on the graphics card next to ' + a.name + ', so both local seats now run on ' + a.name + '. That is much faster than running from normal memory.');
    return true;
  }
  // One at a time: a model measures the free room on the card when it loads, so two loading together would both claim it.
  let line = Promise.resolve();
  async function bring(s) {
    if (s.via) { const a = mark().slots.find(x => x.port === s.via); if (a && !a.via) { const ok = await bring(a); await door(s); return ok; } }
    if (await upAt(s.port)) return true;
    let P = procs[s.port]; if (P && !P.proc && !P.swapping && P.tries >= 5) { P.tries = 0; P.rung = 0; }
    if (!P || (!P.proc && !P.swapping)) { if (P) clearTimeout(P.timer); launch(s); }
    for (let i = 0; i < 180 && wanted; i++) {
      if (await upAt(s.port)) { P = procs[s.port]; if (P) P.tries = 0; if (!(await share(s))) tellSpeed(s); return true; }
      P = procs[s.port]; if (P && P.swapping) i = 0; else if (P && !P.proc && P.tries >= 5) return false;
      await new Promise(x => setTimeout(x, 2000));
    }
    return false;
  }
  async function start(port) {
    wanted = true; if (!mark() || !fs.existsSync(exe())) return false;
    const list = mark().slots.filter(s => !s.kept && (!port || s.port === port) && have(s.path) === s.bytes); if (!list.length) return false;
    let all = true;
    for (const s of list) { const p = line.then(() => bring(s)); line = p.catch(() => {}); if (!(await p)) all = false; }
    return all;
  }
  // A model nobody has talked to for a while gives its memory back; its next turn loads it again. Its own log grows with every
  // question, whichever Room asked, so a quiet log means a quiet model.
  const REST = +opt.restMin || 0, TICK = opt.restTick || 60000;
  const restMs = s => (REST || (os.freemem() < os.totalmem() * 0.15 ? 5 : (s.bytes || 0) > 6e9 ? 30 : 10)) * 60000;
  const touch = port => { const s = mark() && mark().slots.find(x => x.port === port), P = procs[(s && s.via) || port]; if (P) P.used = Date.now(); };
  // not loaded right now, but nothing is wrong: it was put to rest here, or nobody has needed it since this Room opened
  const rested = port => { const m = mark(), s = m && m.slots.find(x => x.port === port), a = s && s.via ? m.slots.find(x => x.port === s.via) : s; if (!a || a.kept || have(a.path) !== a.bytes || !fs.existsSync(exe())) return false; const P = procs[a.port]; return !P || (!P.proc && !P.swapping && !!P.resting && P.tries < 5); };
  const working = async port => { try { const r = await fetch('http://127.0.0.1:' + port + '/slots', { signal: AbortSignal.timeout(2500) }); const j = r.ok && await r.json(); return Array.isArray(j) && j.some(x => x.is_processing); } catch (e) { return e && e.name === 'TimeoutError'; } };
  async function restOne(s) {
    const P = procs[s.port]; if (!P || !P.proc || P.swapping) return;
    let size = 0; try { size = fs.statSync(path.join(DIR, 'server-' + s.port + '.log')).size; } catch (e) {}
    if (size !== P.size || !P.used) { P.size = size; P.used = Date.now(); return; }
    if (Date.now() - P.used < restMs(s) || await working(s.port) || !P.proc || Date.now() - P.used < restMs(s)) return;
    const pr = P.proc; pr.rested = true; P.resting = true; P.proc = null; P.used = 0; P.size = -1; try { pr.kill(); } catch (e) {}
    await new Promise(ok => { if (pr.exitCode !== null || pr.signalCode) return ok(); pr.once('exit', ok); setTimeout(ok, 5000); });
  }
  if (opt.restMin !== 0) setInterval(() => { const m = mark(); if (m) for (const s of m.slots) if (!s.kept && !s.via) if (procs[s.port] && procs[s.port].proc) line = line.then(() => restOne(s)).catch(() => {}); }, TICK).unref();
  function stop() { wanted = false; for (const k in procs) { clearTimeout(procs[k].timer); if (procs[k].proc) { try { procs[k].proc.kill(); } catch (e) {} procs[k].proc = null; } } }
  process.on('exit', () => { for (const k in procs) if (procs[k].proc) try { procs[k].proc.kill(); } catch (e) {} });

  return { choices, getOne, check, repair, tryOut, better, problem, plan, recommend, slots, minds, add, remove, twice, reset, install, ready, installed, start, stop, touch, rested, port: PORT, mark, card,
    status: () => Object.assign({}, st, { ready: ready(), running: Object.values(procs).some(p => p.proc) }),
    // the small model answers straight away: long thinking would fill its short memory
    // one seat per mind: a model that serves two minds gives two seats on the same address
    seats: () => { const m = mark(); if (!m) return []; const out = []; for (const s of m.slots) for (let i = 0; i < (s.np || 1); i++) out.push(seatOf(s)); return out; } };
};
