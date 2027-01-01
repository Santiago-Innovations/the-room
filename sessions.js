// sessions.js: more than one table on this PC. Each session is its own Room (its own thread, chats, job line and work
// folder), started by the first one. They share the sign-ins and the memory, and a ledger of what each one has used.
'use strict';
const fs = require('fs'), path = require('path'), net = require('net'), { spawn } = require('child_process');
module.exports = function makeSessions(H) {   // H: { CFG, id, name, isMain, mainData, mainPort, mainName, base, workBase, changed }
  const REG = path.join(H.mainData, 'sessions.json'), LEDGER = path.join(H.mainData, 'ledger'); fs.mkdirSync(LEDGER, { recursive: true });
  const read = () => { try { return JSON.parse(fs.readFileSync(REG, 'utf8')); } catch (e) { return []; } };
  const save = L => { fs.writeFileSync(REG + '.tmp', JSON.stringify(L, null, 1)); fs.renameSync(REG + '.tmp', REG); };
  const open = port => new Promise(r => { const s = net.connect({ port, host: '127.0.0.1' }), done = v => { s.destroy(); r(v); }; s.once('connect', () => done(true)); s.once('error', () => done(false)); s.setTimeout(700, () => done(false)); });
  async function list() {
    const L = [{ id: 'main', name: H.mainName, port: H.mainPort }].concat(read().filter(x => !x.gone && (!x.cause || x.id === H.id))); await Promise.all(L.map(async x => { x.up = await open(x.port); }));
    const led = ledger(), hrs = (x, k) => Object.values(((led.find(l => l.id === x.id) || {}).seats) || {}).reduce((n, v) => n + (v[k] || 0), 0), all = L.reduce((n, x) => n + hrs(x, 'seven_day'), 0);
    return L.map(x => { let v = {}; const d = x.id === 'main' ? H.mainData : x.dir && path.join(x.dir, 'room-data'); if (x.up && d) try { v = JSON.parse(fs.readFileSync(path.join(d, 'live.json'), 'utf8')); } catch (e) {}
      return { id: x.id, name: x.name, cause: x.cause || '', port: x.port, up: x.up, me: x.id === H.id, about: x.about || '', who: v.who || [], working: v.working || [], jobs: v.jobs || 0, stopping: !!v.stopping, canStop: !!x.dir, week: all ? Math.round(100 * hrs(x, 'seven_day') / all) : 0, used5h: hrs(x, 'five_hour') > 0 }; });
  }
  function start(s) {
    fs.mkdirSync(path.join(s.work, 'jobs'), { recursive: true });
    const out = fs.openSync(path.join(s.dir, 'server.log'), 'a'), err = fs.openSync(path.join(s.dir, 'server.err.log'), 'a');
    for (const f of ['stop.txt', 'live.json']) try { fs.unlinkSync(path.join(s.dir, 'room-data', f)); } catch (e) {}
    const env = Object.assign({}, process.env, { ROOM_JOBS: path.join(s.work, 'jobs'), ROOM_WORK: s.work }); delete env.ROOM_LAUNCHER;   // nothing watches over a session, so it restarts itself
    const c = spawn(process.execPath, [path.join(__dirname, 'room.js'), '--session', s.id], { cwd: s.dir, detached: true, windowsHide: true, stdio: ['ignore', out, err], env });
    for (const f of [out, err]) try { fs.closeSync(f); } catch (e) {}   // the room has its own hold on them; ours would keep its folder from ever being deleted
    c.unref(); return c.pid;
  }
  async function act(b, cause) {   // cause: { project, name } from this program itself, never from a request
    if (b.do === 'limit') { if (b.id !== 'main' && !read().some(x => x.id === b.id && x.dir)) return { err: 'No such room.' }; if (!H.CFG.seats.some(x => x.id === b.seat)) return { err: 'No such AI.' }; setLimit(b.id, b.seat, b.pct); return { ok: true, id: b.id }; }
    if (b.do === 'delete') {   // taken off the list and stopped; the first room does the rest once it is down, because a room cannot clear away its own folder
      const L = read(), s = L.find(x => x.id === b.id); if (!s) return { err: 'No such room.' }; if (!s.dir) return { err: 'Your first room cannot be deleted from here.' };
      s.gone = { files: !!b.files, at: Date.now() }; save(L); if (await open(s.port)) fs.writeFileSync(path.join(s.dir, 'room-data', 'stop.txt'), 'now'); return { ok: true, id: s.id, kept: b.files ? '' : s.dir }; }
    if (b.do === 'stop') { const s = read().find(x => x.id === b.id); if (!s || !s.dir) return { err: 'The first room is stopped by quitting The Room: right-click its icon by the clock and pick Quit.' }; if (!await open(s.port)) return { ok: true, off: true };
      if (!fs.existsSync(path.join(s.dir, 'room-data', 'live.json'))) { force(s); return { ok: true, id: s.id }; }
      fs.writeFileSync(path.join(s.dir, 'room-data', 'stop.txt'), b.now ? 'now' : 'soon'); return { ok: true, id: s.id }; }
    if (!H.isMain) return { err: 'Sessions are started from the first Room.' };
    const L = read();
    if (b.do === 'new') {
      const name = String(b.name || '').replace(/[\x00-\x1f"<>|\\\/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); if (!name) return { err: 'Give the session a name.' };
      if (L.length >= 8) return { err: 'Up to 8 extra sessions.' };
      if ([H.mainName].concat(L.map(x => x.name)).some(n => n.toLowerCase() === name.toLowerCase())) return { err: 'There is already a session with that name.' };
      let port = H.mainPort + 14; const used = new Set(L.map(x => x.port)); while (used.has(port) || await open(port)) port++;
      const pick = Array.isArray(b.seats) ? b.seats.map(String) : null; if (pick && !H.CFG.seats.some(x => pick.includes(x.id))) return { err: 'Pick at least one AI for it.' };
      const id = 's' + Date.now().toString(36), dir = path.join(H.base, id), work = H.workBase ? path.join(H.workBase, id) : path.join(dir, 'work');
      fs.mkdirSync(dir, { recursive: true });
      const cfg = JSON.parse(JSON.stringify(H.CFG));
      if (cause) { for (const k of ['memoryBase', 'logNote', 'hardwareNote', 'storageDir', 'board', 'maxRounds', 'digestHours']) delete cfg[k]; cfg.seats = cfg.seats.map(x => Object.assign({}, x, { role: '' })); }
      Object.assign(cfg, { port, roomName: name, workdir: work, roomFiles: path.join(work, 'links'), memoryBase: H.mainData, interviewOnStart: true, sessionId: id, mainPort: H.mainPort, mainData: H.mainData, mainName: H.mainName });
      if (cause) { delete cfg.memoryBase; Object.assign(cfg, { cause, fence: true, setupDone: true, interviewOnStart: false, digestHours: 0, idleNudgeMin: 0, maxRounds: 12 }); }   // its own empty memory, no folders of the owner
      for (const k of ['localAI', 'localAIs', 'lendGpu', 'sessionsDir', 'sessionsWork']) delete cfg[k];
      cfg.seats = cfg.seats.map(x => { const y = Object.assign({}, x); delete y.brief; if (pick) y.enabled = pick.includes(y.id); if (typeof b.names === 'boolean') y.selfName = b.names; return y; });   // an earlier chat's hand-off brief belongs to the first table only
      fs.writeFileSync(path.join(dir, 'room.config.json'), JSON.stringify(cfg, null, 2));
      const set0 = {}, at = cfg.seats.filter(x => x.enabled !== false), lead = at.find(x => x.id === b.lead); if (lead) set0.lead = lead.id;   // who runs it, picked by the owner
      const wait = cause ? [] : at.filter(x => x.kind === 'local' && x !== lead); if (wait.length) set0.sitting = Object.fromEntries(wait.map(x => [x.id, 0]));   // a local AI only takes its chair until it is spoken to
      if (cause) {   // the same faces, places and craft as at the owner's own table, and one shared folder; nothing the owner opened or wrote comes along
        const from = f => { try { return JSON.parse(fs.readFileSync(path.join(H.mainData, f), 'utf8')); } catch (e) { return {}; } }, m = from('settings.json'), z = from('seats.json'), all = path.join(work, 'together'); fs.mkdirSync(all, { recursive: true }); try { fs.copyFileSync(path.join(path.dirname(H.mainData), 'spots-keep.json'), path.join(dir, 'spots-keep.json')); } catch (e) {}   // places drawn by hand come along
        Object.assign(set0, { owners: { [all]: 'all' }, spots: m.spots || {}, crafts: m.crafts || {}, spotsV: m.spotsV || 0, interview: 'done', knowsStop: Date.now(), spotAsked: Object.fromEntries(at.map(x => [x.id, 1])), nameAsked: Object.fromEntries(at.map(x => [x.id, 1])) });
        fs.mkdirSync(path.join(dir, 'room-data'), { recursive: true }); fs.writeFileSync(path.join(dir, 'room-data', 'seats.json'), JSON.stringify(Object.fromEntries(at.map(x => [x.id, { session: null, seen: 0, mode: 'stdin', name: (z[x.id] || {}).name || null, cwd: null, from: null, briefed: true, fork: false, brief: null, briefRead: false }])), null, 1));
      } else if (cfg.fence) { try { const o = JSON.parse(fs.readFileSync(path.join(H.mainData, 'settings.json'), 'utf8')).owners || {}, keep = {}; for (const d in o) if (o[d] === 'all' || o[d] === 'look') keep[d] = o[d]; set0.owners = keep; } catch (e) {} }   // a new session may use the same folders the owner already opened
      if (Object.keys(set0).length) { fs.mkdirSync(path.join(dir, 'room-data'), { recursive: true }); fs.writeFileSync(path.join(dir, 'room-data', 'settings.json'), JSON.stringify(set0, null, 2)); }
      if (+b.limit > 0) for (const x of cfg.seats) if (x.enabled !== false && x.kind !== 'local') setLimit(id, x.id, b.limit);
      const s = { id, name, port, dir, work, cause: cause ? cause.project : undefined, about: String(b.about || '').replace(/[\x00-\x1f]/g, ' ').slice(0, 200), created: Date.now() }; s.pid = start(s); L.push(s); save(L);
      return { ok: true, id, port };
    }
    const s = L.find(x => x.id === b.id); if (!s) return { err: 'No such session.' };
    if (!s.dir) return { err: 'That room has its own launcher.' };
    if (b.do === 'start') { if (await open(s.port)) return { err: 'It is already running.' }; s.pid = start(s); save(L); return { ok: true, id: s.id, port: s.port }; }
    return { err: 'no such thing' };
  }
  // what each session has used, by seat, in hourly sums. Only for splitting the usage bars between sessions: the AI
  // companies report one total per account, so the split is an estimate from how much each session sent and received.
  const mine = path.join(LEDGER, H.id + '.json'); let led = { name: H.name, seats: {} }, dirty = false;
  try { led = Object.assign(led, JSON.parse(fs.readFileSync(mine, 'utf8'))); } catch (e) {}
  const own = id => !!(H.own && H.own(id));   // an account only this room uses: its numbers never mix with those of the shared one
  function spend(seatId, n) { if (!(n > 0)) return; if (own(seatId)) seatId += '~own'; const h = Math.floor(Date.now() / 3600000), s = led.seats[seatId] = led.seats[seatId] || {}; s[h] = Math.round((s[h] || 0) + n); dirty = true; }
  function ledger() {
    const now = Math.floor(Date.now() / 3600000), order = ['main'].concat(read().map(x => x.id)), out = []; let files = []; try { files = fs.readdirSync(LEDGER).filter(f => f.endsWith('.json')); } catch (e) {}
    for (const f of files) {
      const id = f.slice(0, -5); let j; try { j = id === H.id ? led : JSON.parse(fs.readFileSync(path.join(LEDGER, f), 'utf8')); } catch (e) { continue; } const seats = {};
      for (const [sid, hs] of Object.entries(j.seats || {})) { const sum = n => Object.entries(hs).reduce((a, [h, v]) => a + (now - +h < n ? v : 0), 0); seats[sid] = { five_hour: sum(5), seven_day: sum(168), thirty_day: sum(720) }; }
      out.push({ id, name: id === 'main' ? H.mainName : j.name || id, n: Math.max(0, order.indexOf(id)), me: id === H.id, seats });
    }
    return out.sort((a, b) => a.n - b.n);
  }
  setInterval(() => { if (dirty) { dirty = false; led.name = H.name; const cut = Math.floor(Date.now() / 3600000) - 31 * 24; for (const s of Object.values(led.seats)) for (const h of Object.keys(s)) if (+h < cut) delete s[h]; try { fs.writeFileSync(mine, JSON.stringify(led)); } catch (e) {} } }, 5000);
  setInterval(() => H.changed(ledger()), 30000);
  // to the Recycle Bin, so a wrong click can still be undone; only ever a folder made for that room
  const under = (d, base) => { const a = path.resolve(d).toLowerCase(), b = path.resolve(base).toLowerCase() + path.sep; return a.startsWith(b) && !a.slice(b.length).includes(path.sep); };
  const bin = d => new Promise(done => { if (!fs.existsSync(d)) return done(true); if (process.platform !== 'win32') return fs.rm(d, { recursive: true, force: true }, e => done(!e));
    const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Add-Type -AssemblyName Microsoft.VisualBasic;[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory('" + path.resolve(d).replace(/'/g, "''") + "','OnlyErrorDialogs','SendToRecycleBin')"], { windowsHide: true, stdio: 'ignore' }), t = setTimeout(() => { try { c.kill(); } catch (e) {} }, 10 * 60000); c.on('error', () => done(false)); c.on('close', () => { clearTimeout(t); done(!fs.existsSync(d)); }); });
  let clearing = false; if (H.isMain) setInterval(async () => {
    if (clearing) return; const s = read().find(x => x.gone && !(x.gone.wait > Date.now())); if (!s) return; clearing = true;
    try { if (await open(s.port)) { if (Date.now() - s.gone.at > 60000) force(s); return; }
      await new Promise(z => setTimeout(z, 1500)); let ok = true; const own = [s.dir].concat(s.work && !path.resolve(s.work).toLowerCase().startsWith(path.resolve(s.dir).toLowerCase() + path.sep) ? [s.work] : []);
      if (s.gone.files) for (const d of own) if (under(d, H.base) || (H.workBase && under(d, H.workBase))) ok = await bin(d) && ok; else ok = false;
      const L = read(), i = L.findIndex(x => x.id === s.id); if (i < 0) return; const tries = (s.gone.tries || 0) + 1;
      if (!ok && tries < 4) { L[i].gone = Object.assign(s.gone, { tries, wait: Date.now() + 20000 }); return save(L); }   // something still holds a file open: try again shortly
      L.splice(i, 1); save(L); H.say('The room "' + s.name + '" is deleted. ' + (!s.gone.files ? 'Its files were kept in ' + own.join(' and ') + '.' : ok ? 'Its files are in the Recycle Bin.' : 'Some of its files could not be moved to the Recycle Bin: they are still in ' + own.join(' and ') + '.'));
    } catch (e) {} finally { clearing = false; } }, 3000).unref();
  // a room on older code does not know how to stop itself: end it from outside, but only if that process really is a room
  const force = s => { if (!s.pid || process.platform !== 'win32') return; try { require('child_process').execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'if((Get-CimInstance Win32_Process -Filter "ProcessId=' + (+s.pid) + '").CommandLine -match "room\\.js"){& taskkill /PID ' + (+s.pid) + ' /T /F}'], { windowsHide: true, stdio: 'ignore', timeout: 15000 }); } catch (e) {} };
  const stopAll = () => { for (const s of read()) if (s.dir && !fs.existsSync(path.join(s.dir, 'room-data', 'live.json'))) force(s); for (const s of read()) if (s.dir) try { if (fs.existsSync(path.join(s.dir, 'room-data', 'live.json'))) fs.writeFileSync(path.join(s.dir, 'room-data', 'stop.txt'), 'now'); } catch (e) {} };
  // How much of each AI account a room may use. Kept in one file for every room on this PC, so they all see the same limits.
  // The company gives one number for the whole account; a room's part of it is worked out from what each room sent and received.
  const LIM = path.join(H.mainData, 'limits.json'), SEEN = path.join(H.mainData, 'usage-seen'); fs.mkdirSync(SEEN, { recursive: true });
  const limits = () => { try { return JSON.parse(fs.readFileSync(LIM, 'utf8')); } catch (e) { return {}; } };
  function setLimit(room, seat, pct) { const all = limits(), n = Math.round(+pct); all[room] = all[room] || {}; if (n > 0 && n < 100) all[room][seat] = n; else delete all[room][seat]; fs.writeFileSync(LIM + '.tmp', JSON.stringify(all)); fs.renameSync(LIM + '.tmp', LIM); }
  const SEENME = path.join(SEEN, H.id + '.json'); let said = {}; try { said = JSON.parse(fs.readFileSync(SEENME, 'utf8')); } catch (e) {}
  function report(usage) { let ch = false; for (const [id, u] of Object.entries(usage)) { const w = u && u.unifiedWindows; if (!w) continue; const t = JSON.stringify(w); if (said[id] && JSON.stringify(said[id].w) === t) continue; said[id] = { w, at: Date.now(), own: own(id.replace(/(-desk)?-(note|check|side)$/, '')) || undefined }; ch = true; } if (ch) try { fs.writeFileSync(SEENME, JSON.stringify(said)); } catch (e) {} }
  const ms = t => !t ? 0 : t < 1e12 ? t * 1000 : t;
  function accounts() {   // the newest number any room here was given, for the longest window the company counts
    const best = {}; let files = []; try { files = fs.readdirSync(SEEN); } catch (e) {}
    for (const f of files) { let j; try { j = f === H.id + '.json' ? said : JSON.parse(fs.readFileSync(path.join(SEEN, f), 'utf8')); } catch (e) { continue; }
      for (const [raw, x] of Object.entries(j)) { if (x.own && !(f === H.id + '.json')) continue; const id = raw.replace(/(-desk)?-(note|check|side)$/, ''), k = ['seven_day', 'thirty_day'].find(q => x.w[q] && typeof x.w[q].utilization === 'number'); if (!k || (own(id) && !x.own) || (!own(id) && x.own) || (best[id] && best[id].at >= x.at)) continue;
        const v = x.w[k], ends = ms(v.resetsAt || v.resets_at), over = ends && ends < Date.now(); best[id] = { at: x.at, k, used: over ? 0 : Math.min(100, v.utilization <= 1 ? v.utilization * 100 : v.utilization), ends: over ? 0 : ends }; } }
    return best;
  }
  function shares(seat, acc) { if (own(seat)) return id => id === H.id ? acc.used : 0;   // each room's part of what this account used since its week (or month) began
    const from = Math.floor(((acc.ends || Date.now()) - (acc.k === 'thirty_day' ? 30 : 7) * 86400000) / 3600000), sum = {}; let all = 0, files = []; try { files = fs.readdirSync(LEDGER).filter(f => f.endsWith('.json')); } catch (e) {}
    for (const f of files) { const id = f.slice(0, -5); let j; try { j = id === H.id ? led : JSON.parse(fs.readFileSync(path.join(LEDGER, f), 'utf8')); } catch (e) { continue; } const n = Object.entries((j.seats || {})[seat] || {}).reduce((a, [h, v]) => a + (+h >= from ? v : 0), 0); sum[id] = n; all += n; }
    return id => all ? acc.used * (sum[id] || 0) / all : 0;
  }
  function limitOf(seat) { const lim = (limits()[H.id] || {})[seat]; if (!lim) return null; const a = accounts()[seat]; if (!a) return { limit: lim, used: 0, ends: 0, unknown: true }; return { limit: lim, used: shares(seat, a)(H.id), ends: a.ends }; }
  function use() { const A = accounts(), all = limits(), R = [{ id: 'main', name: H.mainName }].concat(read().filter(x => x.dir && !x.gone)); 
    return { rooms: R.map(x => ({ id: x.id, name: x.name, me: x.id === H.id })), accounts: H.CFG.seats.filter(s => s.kind !== 'local' && !/^local/.test(s.id)).map(s => { const a = A[s.id], part = a && shares(s.id, a); return { id: s.id, name: s.name, known: !!a, month: !!a && a.k === 'thirty_day', used: a ? Math.round(a.used) : 0, ends: a ? a.ends : 0, rooms: Object.fromEntries(R.map(x => [x.id, { used: part ? Math.round(part(x.id) * 10) / 10 : 0, limit: (all[x.id] || {})[s.id] || 0 }])) }; }) }; }
  // The room of a cause: made once, started again when it is needed. -> { id, port, dir, work }
  async function ofCause(project, name, seats, lead) {
    let s = read().find(x => x.cause === project && !x.gone);
    if (!s) { const L = read(), used = [H.mainName].concat(L.map(x => x.name)).map(n => n.toLowerCase()); let n = String(name || 'A cause').replace(/[\x00-\x1f"<>|\\\/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 36) || 'A cause'; for (let i = 2, b = n; used.includes(n.toLowerCase()); i++) n = b + ' ' + i;
      const r = await act({ do: 'new', name: n, seats, lead, about: 'Works for a cause' }, { project, name: String(name || 'A cause').slice(0, 60) }); if (r.err) throw new Error(r.err); s = read().find(x => x.id === r.id); }
    else if (!await open(s.port)) { try { const f = path.join(s.dir, 'room.config.json'), c = JSON.parse(fs.readFileSync(f, 'utf8')); for (const x of c.seats) { const y = H.CFG.seats.find(z => z.id === x.id); if (y) { x.env = y.env; if (y.env0) x.env0 = y.env0; else delete x.env0; } } fs.writeFileSync(f, JSON.stringify(c, null, 2)); } catch (e) {}   // it helps with the accounts this room uses now
      const r = await act({ do: 'start', id: s.id }); if (r.err && !/already/.test(r.err)) throw new Error(r.err); }
    return { id: s.id, port: s.port, dir: s.dir, work: s.work };
  }
  const causeRoom = project => { const s = read().find(x => x.cause === project && !x.gone); return s ? { id: s.id, port: s.port, dir: s.dir, work: s.work, name: s.name } : null; };
  const full = () => read().length >= 8;
  const causes = () => read().filter(x => x.cause && !x.gone);
  const dirs = () => read().map(x => x.dir).filter(Boolean);
  return { dirs, causes, full, ofCause, causeRoom, up: open, list, act, spend, ledger, stopAll, report, limitOf, use, setLimit };
};
