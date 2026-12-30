// Local AIs the Room sets up by itself. It looks at this computer's graphics card and memory, suggests a set of
// minds that fits (two or more), downloads the program that runs them (llama.cpp) and the models, checks what it
// can against known fingerprints, and keeps them running while the Room runs.
// The suggestion is only a default: the owner can add any model file, any link to a model file, and remove any mind.
// Nothing here is specific to one computer; a config may replace the lists.
'use strict';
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
const gb = n => (n / 1e9 >= 10 ? Math.round(n / 1e9) : Math.round(n / 1e8) / 10) + ' GB';

module.exports = function homeAI(opt) {
  opt = opt || {};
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
  // file size plus working room. If two different ones do not fit, one model serves two minds. Without a card the
  // computer's own memory is the limit and the smallest model serves two minds.
  function recommend() {
    const c = card(), ramMB = Math.round(os.totalmem() / 1048576), small = models[models.length - 1];
    const need = m => m.bytes / 1048576 + (m.bytes > 8e9 ? 1800 : 1300), room0 = c.mb - 1200;
    if (room0 >= need(small)) {
      for (let from = 0; from < models.length; from++) {   // the best set of different models that fit side by side
        let room = room0; const set = [];
        for (const m of models.slice(from)) { if (set.length >= 4) break; if (need(m) <= room) { set.push(m); room -= need(m); } }
        if (set.length >= 2) return set.map(m => ({ src: 'auto', model: m, np: 1, ctx: 16384 }));
      }
      const one = models.find(m => need(m) + 800 <= room0) || small;   // only one fits: it serves two minds
      return [{ src: 'auto', model: one, np: 2, ctx: 16384 }];
    }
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
  const exe = () => path.join(RUN, 'llama-server.exe');
  const mark = () => { try { return JSON.parse(fs.readFileSync(MARK, 'utf8')); } catch (e) { return null; } };
  const keyOf = s => (s.model.path || s.model.url || s.model.id) + '*' + (s.np || 1);
  function installed() { const m = mark(); return !!(m && Array.isArray(m.slots) && m.slots.length && fs.existsSync(exe()) && m.slots.every(s => have(s.path) === s.bytes)); }
  function ready() { const m = mark(); return installed() && (!mine || m.slots.map(s => s.key).join('|') === slots().map(keyOf).join('|')); }
  function plan() {
    const c = card(), run = runners[c.kind] || runners.vulkan, sl = slots(), unknown = sl.some(s => !s.model.own && !s.model.bytes);
    const need = (fs.existsSync(exe()) ? 0 : run.reduce((a, r) => a + r.bytes, 0)) + sl.reduce((a, s) => a + (s.model.own || have(mfile(s.model)) === s.model.bytes ? 0 : s.model.bytes), 0);
    let free = -1; try { fs.mkdirSync(DIR, { recursive: true }); const s = fs.statfsSync(DIR); free = s.bavail * s.bsize; } catch (e) {}
    const n = minds(), ramMB = Math.round(os.totalmem() / 1048576);
    const what = c.mb ? 'your ' + c.name + ' (' + Math.round(c.mb / 1024) + ' GB)' : 'this computer\'s own memory (' + Math.round(ramMB / 1024) + ' GB), with no NVIDIA graphics card, so they will be slow';
    return { card: c, run, slots: sl, bytes: need, free, minds: n, suggested: !mine,
      line: (mine ? 'Your list: ' : 'Suggested for this computer: ') + n + ' mind' + (n === 1 ? '' : 's') + ' on ' + what + '. ' + (need ? 'Download: ' + gb(need) + (unknown ? ' plus the models you linked' : '') + '.' : 'Nothing to download.') };
  }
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
      fs.writeFileSync(MARK, JSON.stringify({ runner: p.card.kind, at: Date.now(), slots: sl.map((s, i) => ({ key: keyOf(p.slots[i]), id: s.model.id, name: s.model.name, by: s.model.by, path: mfile(s.model), bytes: have(mfile(s.model)), ctx: s.ctx || 8192, np: s.np || 1, port: PORT + i })) }, null, 1));
      for (const r of p.run) fs.rmSync(path.join(GOT, r.name), { force: true });
      Object.assign(st, { step: 'ready', text: '', pct: 100 });
    } catch (e) { st.err = String(e.message || e).slice(0, 300); st.step = 'failed'; st.text = ''; }
    st.busy = false;
  }

  const upAt = async port => { try { return (await fetch('http://127.0.0.1:' + port + '/health', { signal: AbortSignal.timeout(2500) })).ok; } catch (e) { return false; } };
  function launch(s) {
    if (procs[s.port] && procs[s.port].proc) return;
    const P = procs[s.port] = procs[s.port] || { tries: 0 };
    const log = fs.openSync(path.join(DIR, 'server-' + s.port + '.log'), 'a');
    const args = ['-m', s.path, '--host', '127.0.0.1', '--port', String(s.port), '-ngl', '999', '-np', String(s.np || 1), '-c', String((s.ctx || 8192) * (s.np || 1)), '--jinja', '-a', s.id, '--no-webui'].concat(opt.args || []);
    const pr = cp.spawn(exe(), args, { cwd: RUN, windowsHide: true, stdio: ['ignore', log, log] }); P.proc = pr; fs.closeSync(log);
    pr.on('error', () => { if (P.proc === pr) P.proc = null; });
    pr.on('exit', () => { if (P.proc === pr) P.proc = null; if (wanted && P.tries++ < 5) P.timer = setTimeout(() => launch(s), 4000 * P.tries); });
  }
  // start every mind (or the one on a given port) and wait until it answers
  async function start(port) {
    wanted = true; if (!installed()) return false;
    const list = mark().slots.filter(s => !port || s.port === port); if (!list.length) return false;
    for (const s of list) if (!(await upAt(s.port))) launch(s);
    for (let i = 0; i < 120; i++) { let ok = true; for (const s of list) if (!(await upAt(s.port))) ok = false; if (ok) { for (const s of list) if (procs[s.port]) procs[s.port].tries = 0; return true; } if (list.some(s => procs[s.port] && !procs[s.port].proc && procs[s.port].tries >= 5)) return false; await new Promise(x => setTimeout(x, 2000)); }
    return false;
  }
  function stop() { wanted = false; for (const k in procs) { clearTimeout(procs[k].timer); if (procs[k].proc) { try { procs[k].proc.kill(); } catch (e) {} procs[k].proc = null; } } }
  process.on('exit', () => { for (const k in procs) if (procs[k].proc) try { procs[k].proc.kill(); } catch (e) {} });

  return { plan, recommend, slots, minds, add, remove, twice, reset, install, ready, installed, start, stop, port: PORT, mark, card,
    status: () => Object.assign({}, st, { ready: ready(), running: Object.values(procs).some(p => p.proc) }),
    // one seat per mind: a model that serves two minds gives two seats on the same address
    seats: () => { const m = mark(); if (!m) return []; const out = []; for (const s of m.slots) for (let i = 0; i < (s.np || 1); i++) out.push({ baseUrl: 'http://127.0.0.1:' + s.port + '/v1', model: s.id, ctxWindow: s.ctx || 8192, homePort: s.port, modelName: s.name }); return out; } };
};
