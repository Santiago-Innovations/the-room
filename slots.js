#!/usr/bin/env node
// slots: the shared-PC scheduler for The Room. Every mind at the table (and the owner) can see what is
// running on each graphics card and the CPU, who owns it, how long it has left, and queue a job for
// the next open slot. Jobs run one per card (and one heavy CPU job) in the order they were queued, and
// only when the card is not busy with real work from outside the room either.
//
//   node slots.js status                         what's running, what's queued, when each slot frees up
//   node slots.js run --card 3090 --eta 20 --name "ink test" [--vram 8] [--cwd DIR] [--after 12] -- <command>
//       --after: start only when that earlier job (or jobs: 12,13) has finished well; if one fails, this is not started
//   node slots.js run --card 3090 --low [--grace 3] --eta 600 --name "long shot" -- <command>
//       --low: runs only while the card is free and nothing else waits for it; steps aside for other jobs (see stepLow)
//   node slots.js wait <id> [--max 600]          wait until the job ends (or max seconds), then print its end
//   node slots.js log <id> [--tail 40]           the job's output so far
//   node slots.js cancel <id>                    remove a waiting job, or stop a running one
//
// --card: 3090, 3070, cpu (heavy CPU work), or any (first free card). --eta: your estimate in minutes;
// it is what the others see as "time left". --vram: GB of card memory the job needs (default 4).
// A job sees only its own card (CUDA_VISIBLE_DEVICES), so inside the job that card is device 0.
'use strict';
require('./retry.js');
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execFileSync } = require('child_process');
const pc = require('./pcstate'), W = require('./where');

const JOBS = W.JOBS;
const QF = path.join(JOBS, 'queue.json'), LOCK = path.join(JOBS, '.lock'), RUNNER = path.join(JOBS, 'runner.pid');
// Every job waits for the owner's OK. The OK lives in the Room's own data folder, which the minds cannot write,
// and is tied to the exact command, folder and card, so editing the queue file cannot approve a job.
const APPROVALS = path.join(__dirname, 'room-data', 'approved.json');
const jobKey = j => require('crypto').createHash('sha256').update([j.id, j.cmd, j.cwd, j.card].join('\n')).digest('hex');
const approved = j => { try { return JSON.parse(fs.readFileSync(APPROVALS, 'utf8'))[j.id] === jobKey(j); } catch (e) { return false; } };
// Band 1 of the trust gradient (the owner approved 2026-12-21), enforced by the runner, not claimed by the mind:
// a CPU job of a few minutes whose folder is inside one of the minds' own folders starts on its own, but
//  - inside a Windows sandbox (codex sandbox, restricted token) that can write only its own folder,
//  - with the graphics cards hidden, and stopped if any of its processes shows up on a card anyway,
//  - stopped if it runs past its time, and posted on the table.
// Everything else still waits for the owner. Limits: room-data/policy.json (the minds cannot write it).
const POLICY = path.join(__dirname, 'room-data', 'policy.json'), MINDS = path.join(__dirname, 'room-data', 'minds.json');
const AUTOLOG = path.join(__dirname, 'room-data', 'auto-run.jsonl');
const CODEX = W.CODEX;
const policy = () => { try { return Object.assign({ auto: true, autoMaxMin: 5 }, JSON.parse(fs.readFileSync(POLICY, 'utf8'))); } catch (e) { return { auto: true, autoMaxMin: 5 }; } };
const inside = (p, dir) => { const a = path.resolve(p).toLowerCase(), b = path.resolve(dir).toLowerCase(); return a === b || a.startsWith(b + path.sep); };
const mindDirs = () => { try { return [...new Set(Object.values(JSON.parse(fs.readFileSync(MINDS, 'utf8'))).map(m => m.dir))]; } catch (e) { return []; } };
const minds = () => { try { return JSON.parse(fs.readFileSync(MINDS, 'utf8')); } catch (e) { return {}; } };
// a short job may also write its mind's other own folders (finished work on the storage drive), never anyone else's
const ownRoots = j => { const m = Object.values(minds()).find(x => inside(j.cwd, x.dir)); return m ? (m.own || []).filter(d => !inside(d, j.cwd) && !inside(j.cwd, d) && fs.existsSync(d)) : []; };
// the job's own shell writes its exit code into the log, so the result is known even when the runner lost track of it
const shellExit = j => { try { const z = fs.statSync(j.log).size, n = Math.min(z, 16384), b = Buffer.alloc(n), fd = fs.openSync(j.log, 'r'); fs.readSync(fd, b, 0, n, z - n); fs.closeSync(fd); const t = b.toString('utf8'), k = t.lastIndexOf('[slots] started'), m = [...t.slice(Math.max(0, k)).matchAll(/\[slots\] shell exit (-?\d+)/g)].pop(); return m ? +m[1] : null; } catch (e) { return null; } };
const limitMin = j => Math.max(2 * j.eta, j.eta + 3);
function band1(j) {
  const p = policy();
  return !!(p.auto && !j.low && j.card === 'cpu' && j.eta <= p.autoMaxMin && mindDirs().some(d => inside(j.cwd, d)) && CODEX && fs.existsSync(CODEX));
}
function autoApprove(j) {
  let ap = {}; try { ap = JSON.parse(fs.readFileSync(APPROVALS, 'utf8')); } catch (e) {}
  ap[j.id] = jobKey(j); fs.writeFileSync(APPROVALS, JSON.stringify(ap));
  j.band = 1; j.state = 'queued';
  fs.appendFileSync(AUTOLOG, JSON.stringify({ ev: 'start', id: j.id, name: j.name, who: j.who, cmd: j.cmd, cwd: j.cwd, eta: j.eta, at: Date.now() }) + '\n');
}
// is any process under this job on a graphics card? (from the Room's PC snapshot)
function onCard(rootPid) {
  let pc; try { pc = JSON.parse(fs.readFileSync(process.env.ROOM_PC || path.join(JOBS, 'pc.json'), 'utf8')); } catch (e) { return null; }
  if (!pc.tree || Date.now() - pc.t > 30000) return null;
  const kids = new Set([rootPid]); let grew = true;
  while (grew) { grew = false; for (const p of pc.tree) if (kids.has(p.ppid) && !kids.has(p.pid)) { kids.add(p.pid); grew = true; } }
  const pidOf = n => +((String(n).match(/pid_(\d+)_/) || [])[1]);
  for (const e of pc.gpuEng || []) if (kids.has(pidOf(e.n)) && /engtype_(Cuda|Compute)/i.test(e.n) && e.u > 0) return pidOf(e.n);
  for (const m of pc.gpuMem || []) if (kids.has(pidOf(m.n)) && m.b > 256 * 2 ** 20) return pidOf(m.n);
  return null;
}
// Stop a job's whole process tree and CHECK that it is gone. A mind's own session can be refused by Windows here
// (#3607, #3608: marked cancelled while both kept running for an hour), so the answer is never assumed.
function killTree(pid) {
  if (!pid) return true;
  if (process.platform === 'win32') { try { execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (e) {} } else { try { process.kill(pid); } catch (e) {} }
  for (let i = 0; i < 6; i++) { if (!isUp(pid)) return true; try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400); } catch (e) {} }
  return !isUp(pid);
}
const isUp = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function stopJob(j, why) {
  if (!killTree(j.pid)) j.stopWanted = j.stopWanted || Date.now();
  j.stopped = why;
  try { fs.appendFileSync(j.log, '[slots] band 1: stopped, ' + why + '\n'); } catch (e) {}
  fs.appendFileSync(AUTOLOG, JSON.stringify({ ev: 'stop', id: j.id, name: j.name, who: j.who, why, at: Date.now() }) + '\n');
}
const CPU_BUSY = +process.env.ROOM_CPU_BUSY || 75;           // CPU above this % counts as busy for heavy CPU jobs
fs.mkdirSync(JOBS, { recursive: true });

const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const load = () => { try { return JSON.parse(fs.readFileSync(QF, 'utf8')); } catch (e) { return { next: 1, jobs: [] }; } };
const save = q => { const t = QF + '.tmp'; fs.writeFileSync(t, JSON.stringify(q, null, 2)); fs.renameSync(t, QF); };
function withQueue(fn) {
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(LOCK); break; } catch (e) {
      try { if (Date.now() - fs.statSync(LOCK).mtimeMs > 15000) fs.rmdirSync(LOCK); } catch (x) {}
      if (i > 400) throw new Error('queue is locked');
      sleep(50);
    }
  }
  try { const q = load(); const r = fn(q); save(q); return r; } finally { try { fs.rmdirSync(LOCK); } catch (e) {} }
}
const alive = pid => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const clock = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const dur = min => { min = Math.max(0, Math.round(min)); return min < 60 ? min + ' min' : Math.floor(min / 60) + ' hr ' + (min % 60) + ' min'; };
const jobLeft = j => j.started ? Math.max(1, j.eta - (Date.now() - j.started) / 60000) : j.eta;
// what a reader is told: once a job has run past its own estimate nobody knows the time left, so say that instead of "1 min"
const jobOver = j => j.started ? (Date.now() - j.started) / 60000 - j.eta : -1;
const leftText = j => jobOver(j) > 0 ? 'over its ' + dur(j.eta) + ' estimate by ' + dur(jobOver(j)) + ', time left unknown' : 'about ' + dur(jobLeft(j)) + ' left';

// One look at the PC: each card, its programs, which of them are real work from outside the room.
function look(q) {
  const s = pc.perCard(pc.sample());
  const roomRoots = new Set(q.jobs.filter(j => j.state === 'running').map(j => j.pid));
  for (const c of s.cards) {
    for (const p of c.procs) p.roomJob = (q.jobs.find(j => j.state === 'running' && pc.descendsFrom(s.tree, p.pid, new Set([j.pid]))) || {}).id || null;
    c.outside = c.procs.filter(p => p.heavy && !p.roomJob);
    c.busyOutside = c.outside.length > 0 && c.util >= 20;
  }
  s.roomRoots = roomRoots;
  return s;
}

// ----- the runner: starts queued jobs when their slot is free, records how they end -----
function startRunner() {
  // Started from inside a mind's turn, the runner would be closed with that turn and take every running job with it.
  // Only the Room starts it (it looks every few seconds), or a person at a plain prompt.
  if (process.env.ROOM_SEAT || process.env.CLAUDECODE || process.env.CODEX_SANDBOX) return;
  try { if (alive(+fs.readFileSync(RUNNER, 'utf8'))) return; } catch (e) {}
  try { spawn(process.execPath, [__filename, 'runner'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref(); } catch (e) {}   // in a sandbox the Room starts it instead
}
const survivor = (tree, j) => { for (const p of tree.values()) if (p.ppid === j.pid && p.name !== 'conhost.exe' && Math.abs(Date.parse(p.started) - j.started) < 60000 && alive(p.pid)) return p.pid; return null; };
// A job waiting on an earlier one: release it when that has finished well, drop it when that went wrong.
// Called by the runner and by the Room, so it works whichever of them is newer.
function stepChains(q) {
  const stOf = id => { const x = q.jobs.find(y => y.id === id); return x ? x.state : 'done'; };
  const paused = id => { const x = q.jobs.find(y => y.id === id); return !!(x && x.low && (x.exit === 75 || x.yieldKill)); };   // a low job that stepped aside has not failed
  for (const j of q.jobs) if (j.state === 'chained' || j.state === 'chainlow') {
    const dead = (j.after || []).find(a => ['failed', 'cancelled', 'denied'].includes(stOf(a)) && !paused(a));
    const lost = (j.after || []).find(a => stOf(a) === 'lost' && !paused(a));   // ended with no exit record: hold, never skip; its owner checks the output and confirms
    if (!dead && lost) { j.hold = lost; continue; }
    delete j.hold;
    if (dead) { Object.assign(j, { state: 'failed', exit: 'not started', stopped: 'job #' + dead + ' did not finish well', ended: Date.now() }); try { fs.appendFileSync(j.log, '[slots] not started: job #' + dead + ' did not finish well\n'); } catch (e) {} }
    else if ((j.after || []).every(a => stOf(a) === 'done')) j.state = j.state === 'chainlow' ? 'low' : approved(j) ? 'queued' : 'needs-ok';
  }
}
// Low-priority jobs: long shots that keep a card busy but step aside for real work. A low job waits in its own state,
// goes into the line only when its card is free and nothing else is waiting for it, and is asked to leave when a normal
// job is ready: a file appears (job-<id>.yield in the jobs folder), the job saves its work and exits with code 75, and it
// goes back in line. A job that does not leave within its grace time is stopped, and goes back in line too.
// Called every second or so by the Room, and by the runner, so it works whichever of them is newer.
function stepLow(q, dry) {
  const notes = [], yf = j => path.join(JOBS, 'job-' + j.id + '.yield'), rm = f => { if (!dry) try { fs.unlinkSync(f); } catch (e) {} };
  for (const j of q.jobs) if (j.low) {
    const key = j.card;
    const urgent = q.jobs.find(x => !x.low && x.state === 'queued' && x.band !== 1 && (x.card === key || x.card === 'any') && approved(x));
    if ((j.state === 'failed' || j.state === 'lost') && (j.exit === 75 || j.yieldKill) && (j.yields || 0) < 500) {   // it stepped aside: back in line
      rm(yf(j)); Object.assign(j, { state: 'low', yields: (j.yields || 0) + 1 }); for (const k of ['pid', 'slot', 'started', 'ended', 'exit', 'yieldAt', 'yieldKill', 'stopped', 'adopted']) delete j[k];
      notes.push('Job #' + j.id + ' "' + j.name + '" stepped aside and is back in line. It picks up from what it saved when the ' + key + ' is free again.'); continue;
    }
    if (j.state === 'low') {
      if (!j.okd || !approved(j) || urgent) continue;
      if (q.jobs.some(x => x !== j && ((x.state === 'running' && x.slot === key) || (x.low && x.state === 'queued' && x.card === key)))) continue;
      if (q.jobs.find(x => x.low && x.state === 'low' && x.okd && x.card === key && approved(x)) !== j) continue;   // low jobs take turns
      rm(yf(j)); j.state = 'queued';
    } else if (j.state === 'queued') { if (urgent) j.state = 'low'; }   // not started yet, and real work arrived
    else if (j.state === 'running' && urgent) {
      if (!j.yieldAt) { j.yieldAt = Date.now(); if (!dry) try { fs.writeFileSync(yf(j), 'job #' + urgent.id + ' needs the ' + key + '\n'); fs.appendFileSync(j.log, '[slots] asked to step aside for job #' + urgent.id + '\n'); } catch (e) {} }
      else if (!j.yieldKill && Date.now() - j.yieldAt > (j.grace || 3) * 60000) {
        j.yieldKill = true;
        if (!dry) { if (process.platform === 'win32') { try { execFileSync('taskkill', ['/pid', String(j.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (e) {} } else { try { process.kill(j.pid); } catch (e) {} } try { fs.appendFileSync(j.log, '[slots] did not step aside in time, so it was stopped; it goes back in line\n'); } catch (e) {} }
      }
    } else if (j.state === 'running' && j.yieldAt && !j.yieldKill && !urgent) { delete j.yieldAt; rm(yf(j)); }   // the urgent job went away
  }
  return notes;
}

function runner() {
  try { const p = +fs.readFileSync(RUNNER, 'utf8'); if (p !== process.pid && alive(p)) return; } catch (e) {}
  fs.writeFileSync(RUNNER, String(process.pid));
  const kids = new Map();
  const tick = () => {
    let s = null;
    try { s = look(load()); } catch (e) {}
    let idle = false;
    withQueue(q => {
      for (const j of q.jobs) if (j.state === 'running' && !kids.has(j.id) && !alive(j.pid)) {
        // The runner and the job's shell can die while the job itself lives on (#181). Follow the survivor; without a look at the PC, wait a tick.
        if (!s) continue;
        const left = survivor(s.tree, j);
        if (left) { j.pid = left; j.adopted = Date.now(); } else { const se = shellExit(j); if (se === null) { j.state = 'lost'; j.ended = Date.now(); } else { Object.assign(j, { state: se === 0 ? 'done' : 'failed', exit: se, ended: Date.now() }); try { fs.appendFileSync(j.log, '[slots] ended ' + new Date().toISOString() + ' exit ' + se + ' (read from the job\'s own exit line)\n'); } catch (e) {} } }
      }
      for (const j of q.jobs) if (j.state === 'running' && j.stopWanted) {   // a stop a mind's session could not carry out: the line does it, and says so if even that fails
        if (killTree(j.pid)) { j.state = 'cancelled'; j.ended = Date.now(); try { fs.appendFileSync(j.log, '[slots] stopped by the job line after the first try was refused\n'); } catch (e) {} }
        else if (!j.stopWarned) { j.stopWarned = Date.now(); try { fs.appendFileSync(AUTOLOG, JSON.stringify({ ev: 'stopfail', id: j.id, name: j.name, who: j.who, pid: j.pid, at: Date.now() }) + '\n'); } catch (e) {} }
      }
      // a cancelled or stopped job whose shell died but whose worker lived on (#3522 ran nine hours after its cancel): find the survivor and stop it
      if (s) for (const j of q.jobs) if ((j.state === 'cancelled' || j.stopped) && j.pid && j.ended && Date.now() - j.ended < 30 * 60000 && !j.swept) {
        let left = null; try { left = survivor(s.tree, j); } catch (e) {}
        if (left) { const ok = killTree(left); try { fs.appendFileSync(AUTOLOG, JSON.stringify({ ev: ok ? 'swept' : 'stopfail', id: j.id, name: j.name, who: j.who, pid: left, at: Date.now() }) + '\n'); } catch (e) {} if (ok) j.swept = Date.now(); }
      }
      stepLow(q); stepChains(q);
      for (const j of q.jobs) if (j.state === 'needs-ok' && band1(j)) autoApprove(j);
      for (const j of q.jobs) if (j.state === 'running' && j.band === 1 && !j.stopped) {
        if (Date.now() - j.started > limitMin(j) * 60000) stopJob(j, 'it ran past ' + limitMin(j) + ' min (said about ' + j.eta + ')');
        else { const g = onCard(j.pid); if (g) stopJob(j, 'process ' + g + ' used a graphics card, and band 1 jobs are CPU only'); }
      }
      const taken = new Set(q.jobs.filter(j => j.state === 'running').map(j => j.slot));
      const queued = q.jobs.filter(x => (x.state === 'queued' || x.state === 'needs-ok') && approved(x));
      const tight = j => { for (const d of [JOBS, j.cwd || JOBS]) { try { const x = fs.statfsSync(path.parse(path.resolve(d)).root), free = x.bavail * x.bsize; if (free < Math.min(8 * 2 ** 30, x.blocks * x.bsize * 0.03)) return true; } catch (e) {} } return false; };   // space stop: nothing new starts on a drive that is nearly full
      for (const j of queued) {
        if (!s) break;
        if (tight(j)) continue;
        const options = j.card === 'any' ? s.cards.map(c => c.key) : [j.card];
        // first come, first served: a job waits behind earlier queued jobs that want the same slot
        // band 1 jobs are short, so they have their own CPU slot and only wait behind each other
        const lane = x => (x.band === 1 ? 'b1:' : '');
        if (queued.some(x => x.id < j.id && (!x.low || j.low) && lane(x) === lane(j) && (x.card === 'any' ? options.some(k => k !== 'cpu') : options.includes(x.card)))) continue;   // a job waiting for a card holds back only jobs that want a card
        let pick = null;
        for (const key of options) {
          if (taken.has(lane(j) + key)) continue;
          if (key === 'cpu') { if (s.cpu < CPU_BUSY) { pick = { key }; break; } continue; }
          const c = s.cards.find(x => x.key === key);
          if (c && !c.busyOutside && c.total - c.used >= (j.vram || 4)) { pick = c; break; }
        }
        if (!pick) continue;
        const env = Object.assign({}, process.env, { ROOM_JOB: String(j.id), ROOM_JOBS: JOBS });
        if (pick.key !== 'cpu') Object.assign(env, { CUDA_DEVICE_ORDER: 'PCI_BUS_ID', CUDA_VISIBLE_DEVICES: String(pick.index) });
        const fd = fs.openSync(j.log, 'a');
        fs.writeSync(fd, '[slots] started ' + new Date().toISOString() + ' on ' + pick.key + '\n[slots] command: ' + j.cmd + '\n[slots] folder: ' + j.cwd + '\n');
        const sandboxed = j.band === 1;
        if (sandboxed) { env.CUDA_VISIBLE_DEVICES = '-1'; env.ROCR_VISIBLE_DEVICES = '-1'; fs.writeSync(fd, '[slots] band 1: started on its own, inside a sandbox that can write only ' + [j.cwd].concat(ownRoots(j)).join(' and ') + ', cards hidden, stopped after ' + limitMin(j) + ' min\n'); }
        const said = process.platform === 'win32' ? ' & call echo [slots] shell exit %^errorlevel%' : '; echo "[slots] shell exit $?"', more = sandboxed ? ownRoots(j) : [];
        const line = sandboxed ? '"' + CODEX + '" sandbox -c sandbox_mode="workspace-write" -c windows.sandbox="unelevated"' + (more.length ? ' -c sandbox_workspace_write.writable_roots="[' + more.map(d => "'" + d.replace(/\\/g, '\\\\') + "'").join(',') + ']"' : '') + ' -- cmd /d /s /c "' + j.cmd + ' & call echo [slots] shell exit %^errorlevel%"' : j.cmd + said;
        const child = spawn(line, { shell: true, cwd: j.cwd, env, stdio: ['ignore', fd, fd], windowsHide: true });
        fs.closeSync(fd);
        Object.assign(j, { state: 'running', slot: lane(j) + pick.key, pid: child.pid, started: Date.now() });
        taken.add(lane(j) + pick.key); kids.set(j.id, child);
        child.on('exit', code0 => {
          kids.delete(j.id); const se = shellExit(j), code = se === null ? code0 : se;
          withQueue(q2 => { const x = q2.jobs.find(y => y.id === j.id); if (x && x.state === 'running') Object.assign(x, { state: code === 0 ? 'done' : 'failed', exit: code, ended: Date.now() }); });
          fs.appendFileSync(j.log, '[slots] ended ' + new Date().toISOString() + ' exit ' + code + '\n');
        });
      }
      q.jobs = q.jobs.filter(j => !j.ended || Date.now() - j.ended < 86400000 || (j.state === 'lost' && q.jobs.some(x => (x.state === 'chained' || x.state === 'chainlow') && (x.after || []).includes(j.id))));   // finished jobs drop off after a day; a lost job stays while others are held behind it
      idle = !q.jobs.some(j => j.state === 'queued' || j.state === 'running' || j.state === 'chained' || j.state === 'low' || j.state === 'chainlow' || (j.state === 'needs-ok' && band1(j))) && !kids.size;
    });
    if (idle) { try { fs.unlinkSync(RUNNER); } catch (e) {} process.exit(0); }
    setTimeout(tick, 5000);
  };
  tick();
}

// ----- commands -----
// copy, move and make folders, only inside the caller's own folders, never over an existing file
function files(cmd, o) {
  const m = Object.values(minds()).find(x => inside(process.cwd(), x.dir)) || minds()[String(process.env.ROOM_SEAT || '').toLowerCase()];
  if (!m) throw new Error('this works from a seat at the table, started in its own folder');
  const own = m.own && m.own.length ? m.own : [m.dir], mine = p => own.some(d => inside(p, d)), where = 'your own folders (' + own.join(', ') + ')';
  if (cmd === 'mkdir') { const p = path.resolve(o._[0] || ''); if (!o._[0] || !mine(p)) throw new Error('give a folder inside ' + where); fs.mkdirSync(p, { recursive: true }); return console.log('Folder ready: ' + p); }
  if (o._.length < 2) throw new Error(cmd + ' takes two paths: from and to');
  const a = path.resolve(o._[0]); let b = path.resolve(o._[1]);
  if (!mine(a) || !mine(b)) throw new Error('both paths must be inside ' + where);
  if (!fs.existsSync(a)) throw new Error('there is no ' + a);
  if (fs.existsSync(b) && fs.statSync(b).isDirectory()) b = path.join(b, path.basename(a));
  if (fs.existsSync(b)) throw new Error(b + ' is already there, and this never writes over a file');
  if (inside(b, a)) throw new Error('the target is inside the source');
  fs.mkdirSync(path.dirname(b), { recursive: true });
  if (cmd === 'copy') { fs.cpSync(a, b, { recursive: true, errorOnExist: true, force: false }); return console.log('Copied ' + a + ' to ' + b); }
  try { fs.renameSync(a, b); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.cpSync(a, b, { recursive: true, errorOnExist: true, force: false }); fs.rmSync(a, { recursive: true, force: true }); }
  console.log('Moved ' + a + ' to ' + b);
}
function opts(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--') { o.cmd = argv.slice(i + 1).join(' '); break; }
    if (argv[i] === '--low') { o.low = true; continue; }   // a switch: it takes no value
    if (argv[i].startsWith('--')) { o[argv[i].slice(2)] = argv[i + 1]; i++; } else o._.push(argv[i]);
  }
  return o;
}
function status(json) {
  const q = load(), s = look(q);
  const live = q.jobs.filter(j => j.state === 'queued' || j.state === 'running');
  const asking = q.jobs.filter(j => j.state === 'needs-ok');
  if (json) return console.log(JSON.stringify({ cards: s.cards, cpu: s.cpu, memUsedGB: s.memUsed / 2 ** 30, memTotalGB: s.memTotal / 2 ** 30, jobs: q.jobs }, null, 1));
  const L = ['PC status at ' + clock(Date.now())];
  for (const c of s.cards) {
    const mine = live.filter(x => x.state === 'running' && x.slot === c.key);
    L.push('', c.name + ' (--card ' + c.key + '): ' + (c.busyOutside || mine.length ? 'BUSY' : 'free') + ', ' + c.util + '% use, ' + c.used.toFixed(1) + ' of ' + Math.round(c.total) + ' GB card memory used');
    for (const p of c.outside) L.push('  - outside the room: ' + p.name + ', ' + p.util + '% ' + p.kind + ', ' + p.memGB.toFixed(1) + ' GB' + (p.started ? ', running ' + dur((Date.now() - p.started) / 60000) : '') + ', end time unknown' + (p.cmd ? '\n      ' + p.cmd : ''));
    for (const j of mine) L.push('  - room job #' + j.id + ' "' + j.name + '" by ' + j.who + ', started ' + clock(j.started) + ', ' + leftText(j));
    const light = c.procs.filter(p => !p.heavy && !p.roomJob).length;
    if (light) L.push('  (' + light + ' light programs too, like the desktop and browsers)');
  }
  const cpuJobs = live.filter(x => x.state === 'running' && x.slot === 'cpu');
  L.push('', 'CPU (--card cpu): ' + Math.round(s.cpu) + '% busy' + (s.cpu >= CPU_BUSY || cpuJobs.length ? ', BUSY' : ', free') + '. Memory: ' + ((s.memTotal - s.memUsed) / 2 ** 30).toFixed(0) + ' of ' + (s.memTotal / 2 ** 30).toFixed(0) + ' GB free.');
  for (const j of cpuJobs) L.push('  - room job #' + j.id + ' "' + j.name + '" by ' + j.who + ', ' + leftText(j));
  const waiting = live.filter(j => j.state === 'queued');
  L.push('', waiting.length ? 'Waiting in line:' : 'Nobody is waiting in line.');
  const freeAt = {};   // rough time each slot frees up, from the room's own estimates
  for (const j of live.filter(x => x.state === 'running')) freeAt[j.slot] = Math.max(freeAt[j.slot] || 0, Date.now() + jobLeft(j) * 60000);
  for (const j of waiting) {
    const keys = j.card === 'any' ? s.cards.map(c => c.key) : [j.card];
    const k = keys.reduce((b, x) => (freeAt[x] || 0) < (freeAt[b] || 0) ? x : b, keys[0]);
    const c = s.cards.find(x => x.key === k);
    const start = Math.max(freeAt[k] || 0, Date.now());
    const ahead = waiting.find(x => x.id < j.id && (!x.low || j.low) && (x.band === 1) === (j.band === 1) && (x.card === 'any' ? keys.some(y => y !== 'cpu') : keys.includes(x.card))), holder = live.find(x => x.state === 'running' && keys.some(y => x.slot === (j.band === 1 ? 'b1:' : '') + y));
    const why = ahead ? '. Why it waits: behind #' + ahead.id + ' for the same slot' : holder ? '. Why it waits: #' + holder.id + ' is running there' : j.card === 'cpu' && s.cpu >= CPU_BUSY ? '. Why it waits: the CPU is above ' + CPU_BUSY + '% busy' : '';
    L.push('  #' + j.id + ' [' + j.card + '] "' + j.name + '" by ' + j.who + ', needs about ' + dur(j.eta) + why + (c && c.busyOutside ? ', waiting for outside work on the ' + c.name + ' to finish (end unknown)' : ', starts about ' + clock(start)));
    freeAt[k] = start + j.eta * 60000;
  }
  const lows = q.jobs.filter(j => j.state === 'low');
  if (lows.length) { L.push('', 'Low priority, waiting for a free card with nothing else in line:'); for (const j of lows) L.push('  #' + j.id + ' [' + j.card + '] "' + j.name + '" by ' + j.who + (j.yields ? ', stepped aside ' + j.yields + ' time' + (j.yields > 1 ? 's' : '') : '') + (j.okd ? '' : ', OK not settled yet')); }
  const chained = q.jobs.filter(j => j.state === 'chained' || j.state === 'chainlow');
  if (chained.length) { L.push('', 'Waiting for an earlier job to finish well:'); for (const j of chained) L.push('  #' + j.id + ' [' + j.card + '] "' + j.name + '" by ' + j.who + ', starts after #' + j.after.join(' and #') + ', about ' + dur(j.eta) + (j.hold ? '. HELD: job #' + j.hold + ' ended with no exit record. Its owner checks the output, then runs: confirm ' + j.hold + ' (or confirm ' + j.hold + ' --failed)' : '') + (!j.okd && !band1(j) && !approved(j) ? '. Its OK is not settled yet: ' + W.YOU + ' can approve it ahead of time on the Room page' : '')); }
  if (asking.length) { L.push('', 'Waiting for ' + W.YOU + ' to approve:'); for (const j of asking) L.push('  #' + j.id + ' [' + j.card + '] "' + j.name + '" by ' + j.who + ', about ' + dur(j.eta) + (band1(j) ? ' (short CPU job: starts on its own, no click needed)' : ' (needs a click on the Room page, unless the five-second check clears it)')); }
  console.log(L.join('\n'));
}
function run(o) {
  if (!o.cmd) throw new Error('give the command after --');
  const card = String(o.card || 'any');
  const known = ['cpu', 'any'];   // plus the graphics cards this PC really has
  try { const k = execFileSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], { encoding: 'utf8', windowsHide: true }).match(/\d{4}/g); if (k) known.unshift(...k); } catch (e) {}
  if (!known.includes(card)) throw new Error('--card must be one of: ' + known.join(', '));
  if (o.low && (card === 'any')) throw new Error('a --low job needs one place to run: --card ' + known.filter(k => k !== 'any').join(', ').replace(/, ([^,]*)$/, ' or $1'));
  const after = String(o.after === undefined ? '' : o.after).split(/[,\s]+/).filter(Boolean).map(Number);
  if (after.some(n => !Number.isInteger(n) || n < 1)) throw new Error('--after takes job numbers, like --after 12 or --after 12,13');
  const j = withQueue(q => {
    for (const a of after) { const x = q.jobs.find(y => y.id === a); if (!x) return { err: 'there is no job #' + a + ' on the line (a job drops off a day after it ends; then you do not need --after)' }; if (['failed', 'lost', 'cancelled', 'denied'].includes(x.state)) return { err: 'job #' + a + ' did not finish well, so a job after it would never start' }; }
    const id = q.next++;
    const job = { id, name: o.name || o.cmd.slice(0, 40), who: o.who || process.env.ROOM_SEAT || os.userInfo().username, card, eta: Math.max(1, +o.eta || 30), vram: +o.vram || 4, cmd: o.cmd, cwd: path.resolve(o.cwd || process.cwd()), state: after.length ? (o.low ? 'chainlow' : 'chained') : o.low ? 'low' : 'needs-ok', after: after.length ? after : undefined, low: o.low ? true : undefined, grace: o.low ? Math.min(30, Math.max(0.05, +o.grace || 3)) : undefined, queued: Date.now(), log: path.join(JOBS, 'job-' + id + '.log') };
    q.jobs.push(job);
    return job;
  });
  if (j.err) throw new Error(j.err);
  if (j.low) { console.log('Job #' + j.id + ' "' + j.name + '" is low priority on --card ' + card + (j.after ? ', after job #' + j.after.join(' and #') : '') + '. It starts when that card is free and nothing else is waiting for it. When another job needs the card, the file ' + path.join(JOBS, 'job-' + j.id + '.yield') + ' appears: save your work and exit with code 75 within ' + j.grace + ' minutes, and the job goes back in line and is started again later with the same command, so it must pick up from what it saved. If it does not leave in time it is stopped and goes back in line the same way. Exit code 0 means finished. For Python: ' + path.join(__dirname, 'room_yield.py') + '. Its OK is settled now. Output goes to ' + j.log + '\nSee the line with: node ' + __filename + ' status   (or: wait ' + j.id + ' | log ' + j.id + ' | cancel ' + j.id + ')'); return; }
  if (j.after) { console.log('Job #' + j.id + ' "' + j.name + '" for --card ' + card + ' will start after job #' + j.after.join(' and #') + ' has finished well. If that fails or is cancelled, this one is not started and you are told. Its OK is settled now, so a problem with it shows up early. Output goes to ' + j.log + '\nSee the line with: node ' + __filename + ' status   (or: wait ' + j.id + ' | log ' + j.id + ' | cancel ' + j.id + ')'); return; }
  if (band1(j)) { startRunner(); console.log('Job #' + j.id + ' "' + j.name + '" is a short CPU job in a mind\'s own folder, so it starts on its own in the next open slot (band 1): inside a sandbox that can write only ' + j.cwd + ', with the graphics cards hidden. It is stopped if it touches a card or runs past ' + limitMin(j) + ' min, and it is posted on the table. Output goes to ' + j.log + '\nSee the line with: node ' + __filename + ' status   (or: wait ' + j.id + ' | log ' + j.id + ' | cancel ' + j.id + ')'); return; }
  console.log('Job #' + j.id + ' "' + j.name + '" for --card ' + card + ' is waiting for an OK. Do not ask ' + W.YOU + ' for it on the table: the Room shows them a card. Where the five-second rule is on, they have 5 seconds, then a fresh Claude reads the command and its scripts and approves a clean job by itself, usually within half a minute. If it is refused, the Room tells you why. (CPU jobs of ' + policy().autoMaxMin + ' min or less, run from inside your own folder, need no OK.) Once it is approved, it starts in the next open slot. Output goes to ' + j.log + '\nSee the line with: node ' + __filename + ' status   (or: wait ' + j.id + ' | log ' + j.id + ' | cancel ' + j.id + ')');
}
function wait(id, max) {
  const t0 = Date.now();
  for (;;) {
    const j = load().jobs.find(x => x.id === id);
    if (!j) return console.log('No job #' + id + '.');
    if (!['queued', 'running', 'needs-ok'].includes(j.state)) return console.log('Job #' + id + ' ' + j.state + (j.exit != null ? ' (exit ' + j.exit + ')' : '') + '. Last output:\n' + tailOf(j.log, 25));
    if ((Date.now() - t0) / 1000 > max) return console.log('Job #' + id + ' is still ' + j.state + ' after ' + max + ' s. Check again later.');
    sleep(5000);
  }
}
const tailOf = (f, n) => { try { return fs.readFileSync(f, 'utf8').split(/\r?\n/).slice(-n).join('\n'); } catch (e) { return '(no output yet)'; } };
// A job that ended with no exit record: its owner checks that the expected output is really there, then says how it went.
function confirm(id, failed) {
  console.log(withQueue(q => {
    const j = q.jobs.find(x => x.id === id);
    if (!j) return 'No job #' + id + '.';
    if (j.state !== 'lost') return 'Job #' + id + ' is ' + j.state + '. Only a job that ended with no exit record can be confirmed.';
    const seat = String(process.env.ROOM_SEAT || '').toLowerCase();
    if (seat && seat !== String(j.who).toLowerCase()) return 'Job #' + id + ' belongs to ' + j.who + '. Only its owner, or ' + W.YOU + ', can confirm it.';
    const by = seat || os.userInfo().username;
    if (failed) Object.assign(j, { state: 'failed', exit: 'no exit record', stopped: by + ' checked its output and said it did not finish', ended: Date.now() });
    else Object.assign(j, { state: 'done', exit: 0, confirmed: by, ended: Date.now() });
    try { fs.appendFileSync(j.log, '[slots] no exit record; ' + by + ' checked the output and confirmed it ' + (failed ? 'did NOT finish' : 'finished') + ' ' + new Date().toISOString() + '\n'); } catch (e) {}
    stepChains(q);
    return 'Job #' + id + ' is marked ' + (failed ? 'failed. Jobs chained behind it are not started.' : 'done. Jobs chained behind it go ahead.');
  }));
}
function cancel(id) {
  console.log(withQueue(q => {
    const j = q.jobs.find(x => x.id === id);
    if (!j) return 'No job #' + id + '.';
    if (['queued', 'needs-ok', 'chained', 'low', 'chainlow'].includes(j.state)) { j.state = 'cancelled'; j.ended = Date.now(); return 'Removed #' + id + ' from the line.'; }
    if (j.state === 'running') {
      if (!killTree(j.pid)) { j.stopWanted = j.stopWanted || Date.now(); return 'NOT stopped yet: Windows refused to let this session stop #' + id + ' (process ' + j.pid + '), so it is STILL RUNNING and still holds its card. The job line itself has been asked to stop it and will do so within a minute. Check with "slots.js status" before you count the card as free; if it is still there after two minutes, tell ' + (process.env.ROOM_OWNER || 'the owner') + '.'; }
      j.state = 'cancelled'; j.ended = Date.now(); return 'Stopped #' + id + '. Checked: its process is gone.';
    }
    return 'Job #' + id + ' already ' + j.state + '.';
  }));
}

if (require.main === module) {
  const [cmd, ...rest] = process.argv.slice(2);
  const o = opts(rest);
  try {
    if (cmd === 'runner') runner();
    else if (cmd === 'status' || !cmd) status(rest.includes('--json'));
    else if (cmd === 'run') run(o);
    else if (cmd === 'wait') wait(+o._[0], +o.max || 600);
    else if (cmd === 'log') console.log(tailOf(path.join(JOBS, 'job-' + (+o._[0]) + '.log'), +o.tail || 40));
    else if (cmd === 'cancel') cancel(+o._[0]);
    else if (cmd === 'confirm') confirm(+o._[0], rest.includes('--failed'));
    else if (cmd === 'copy' || cmd === 'move' || cmd === 'mkdir') files(cmd, o);
    else console.log('Commands: status | run --card <a card number from status|cpu|any> --eta <min> --name <text> -- <command> | wait <id> | log <id> | cancel <id> | confirm <id> [--failed] | copy <from> <to> | move <from> <to> | mkdir <folder>   (copy, move and mkdir work at once, inside your own folders only)');
  } catch (e) { console.error('slots: ' + e.message); process.exitCode = 1; }
}
module.exports = { stepLow, stepChains, load, withQueue, jobKey, band1, APPROVALS, POLICY, AUTOLOG, MINDS };
