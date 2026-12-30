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
    const L = [{ id: 'main', name: H.mainName, port: H.mainPort }].concat(read()); await Promise.all(L.map(async x => { x.up = await open(x.port); }));
    return L.map(x => ({ id: x.id, name: x.name, port: x.port, up: x.up, me: x.id === H.id, about: x.about || '' }));
  }
  function start(s) {
    fs.mkdirSync(path.join(s.work, 'jobs'), { recursive: true });
    const out = fs.openSync(path.join(s.dir, 'server.log'), 'a'), err = fs.openSync(path.join(s.dir, 'server.err.log'), 'a');
    const c = spawn(process.execPath, [path.join(__dirname, 'room.js'), '--session', s.id], { cwd: s.dir, detached: true, windowsHide: true, stdio: ['ignore', out, err], env: Object.assign({}, process.env, { ROOM_JOBS: path.join(s.work, 'jobs'), ROOM_WORK: s.work }) });
    c.unref(); return c.pid;
  }
  async function act(b) {
    if (!H.isMain) return { err: 'Sessions are started from the first Room.' };
    const L = read();
    if (b.do === 'new') {
      const name = String(b.name || '').replace(/[\x00-\x1f"<>|\\\/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); if (!name) return { err: 'Give the session a name.' };
      if (L.length >= 8) return { err: 'Up to 8 extra sessions.' };
      if ([H.mainName].concat(L.map(x => x.name)).some(n => n.toLowerCase() === name.toLowerCase())) return { err: 'There is already a session with that name.' };
      let port = H.mainPort + 14; const used = new Set(L.map(x => x.port)); while (used.has(port) || await open(port)) port++;
      const id = 's' + Date.now().toString(36), dir = path.join(H.base, id), work = H.workBase ? path.join(H.workBase, id) : path.join(dir, 'work');
      fs.mkdirSync(dir, { recursive: true });
      const cfg = JSON.parse(JSON.stringify(H.CFG));
      Object.assign(cfg, { port, roomName: name, workdir: work, roomFiles: path.join(work, 'links'), memoryBase: H.mainData, interviewOnStart: true, sessionId: id, mainPort: H.mainPort, mainData: H.mainData, mainName: H.mainName });
      for (const k of ['localAI', 'localAIs', 'lendGpu', 'sessionsDir', 'sessionsWork']) delete cfg[k];
      cfg.seats = cfg.seats.map(x => { const y = Object.assign({}, x); delete y.brief; return y; });   // an earlier chat's hand-off brief belongs to the first table only
      fs.writeFileSync(path.join(dir, 'room.config.json'), JSON.stringify(cfg, null, 2));
      if (cfg.fence) { try { const o = JSON.parse(fs.readFileSync(path.join(H.mainData, 'settings.json'), 'utf8')).owners || {}, keep = {}; for (const d in o) if (o[d] === 'all' || o[d] === 'look') keep[d] = o[d]; fs.mkdirSync(path.join(dir, 'room-data'), { recursive: true }); fs.writeFileSync(path.join(dir, 'room-data', 'settings.json'), JSON.stringify({ owners: keep }, null, 2)); } catch (e) {} }   // a new session may use the same folders the owner already opened
      const s = { id, name, port, dir, work, about: String(b.about || '').replace(/[\x00-\x1f]/g, ' ').slice(0, 200), created: Date.now() }; s.pid = start(s); L.push(s); save(L);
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
  function spend(seatId, n) { if (!(n > 0)) return; const h = Math.floor(Date.now() / 3600000), s = led.seats[seatId] = led.seats[seatId] || {}; s[h] = Math.round((s[h] || 0) + n); dirty = true; }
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
  return { list, act, spend, ledger };
};
