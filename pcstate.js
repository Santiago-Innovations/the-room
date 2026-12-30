// pcstate: one look at what the PC is doing, per graphics card, from Windows' own per-program counters.
// Shared by slots.js (the scheduler). Uses sysmon.ps1 for one sample (about 2 seconds).
'use strict';
const path = require('path');
const { execFileSync } = require('child_process');

const WINDOWS_EXE = new Set(['dwm.exe', 'csrss.exe', 'explorer.exe', 'System', 'Registry', 'ShellHost.exe', 'SearchHost.exe', 'StartMenuExperienceHost.exe', 'ShellExperienceHost.exe', 'TextInputHost.exe']);

// Inside a mind's sandbox PowerShell cannot start; then use the Room's snapshot (written every few seconds).
const SNAP = path.join(process.env.ROOM_WORK ? path.join(process.env.ROOM_WORK, 'jobs') : require('./where').JOBS, 'pc.json');
function sample() {
  try { return sampleLive(); } catch (e) {
    const fs = require('fs');
    let st; try { st = fs.statSync(SNAP); } catch (e2) { throw e; }
    if (Date.now() - st.mtimeMs > 60000) throw new Error('cannot read the PC here, and the Room snapshot is ' + Math.round((Date.now() - st.mtimeMs) / 1000) + ' s old (is the Room open?)');
    return JSON.parse(fs.readFileSync(SNAP, 'utf8'));
  }
}
function sampleLive() {
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'sysmon.ps1')], { input: 'go\n', encoding: 'utf8', windowsHide: true, timeout: 30000 });
  return JSON.parse(out.trim().split(/\r?\n/).filter(l => l.startsWith('{')).pop());
}

// Cards with every program using them: how hard (util, and on which engine kind) and how much card memory.
// "heavy" marks real work: compute engines (CUDA) in use, or more than 1.5 GB of card memory.
function perCard(r) {
  const tree = new Map((r.tree || []).map(p => [p.pid, p]));
  const cards = (r.smi || []).map(l => l.split(',').map(x => x.trim())).filter(a => a.length >= 5)
    .map(a => ({ index: +a[0], name: a[1].replace(/^NVIDIA GeForce /, ''), key: (a[1].match(/(\d{4})/) || [, a[0]])[1], util: +a[2], used: +a[3] / 1024, total: +a[4] / 1024, procs: [] }));
  const luidOf = n => (String(n).match(/luid_(0x[0-9A-Fa-f]+_0x[0-9A-Fa-f]+)/) || [])[1];
  const adapters = (r.adapters || []).map(a => ({ luid: luidOf(a.n), b: a.b })).filter(a => a.luid);
  for (const c of cards) {
    let best = null; for (const a of adapters) if (!a.taken && (!best || Math.abs(a.b - c.used * 2 ** 30) < Math.abs(best.b - c.used * 2 ** 30))) best = a;
    if (best) { best.taken = true; c.luid = best.luid; }
  }
  const per = {};
  const slot = (luid, pid) => ((per[luid] = per[luid] || {})[pid] = per[luid][pid] || { types: {}, mem: 0 });
  for (const e of r.gpuEng || []) { const m = String(e.n).match(/^pid_(\d+)_luid_(0x[0-9A-Fa-f]+_0x[0-9A-Fa-f]+).*engtype_(.+)$/); if (m) { const s = slot(m[2], m[1]); s.types[m[3]] = (s.types[m[3]] || 0) + e.u; } }
  for (const e of r.gpuMem || []) { const m = String(e.n).match(/^pid_(\d+)_luid_(0x[0-9A-Fa-f]+_0x[0-9A-Fa-f]+)/); if (m) slot(m[2], m[1]).mem += e.b; }
  for (const c of cards) {
    const ps = per[c.luid] || {};
    c.procs = Object.keys(ps).map(pid => {
      const s = ps[pid], p = tree.get(+pid) || {};
      const kind = Object.keys(s.types).sort((a, b) => s.types[b] - s.types[a])[0] || '';
      const compute = Object.keys(s.types).filter(t => /cuda|compute/i.test(t)).reduce((n, t) => n + s.types[t], 0);
      const util = Math.min(100, kind ? s.types[kind] : 0), memGB = s.mem / 2 ** 30;
      const name = p.name || ('pid ' + pid);
      return { pid: +pid, name, cmd: p.cmd || '', started: p.started ? Date.parse(p.started) : null, util, kind, memGB, heavy: !WINDOWS_EXE.has(name) && (compute >= 5 || (memGB >= 1.5 && !/^(kestrel|firefox|chrome|msedge|brave|opera)\.exe$/i.test(name))) };   // an open browser holds card memory but is not work to wait for
    }).sort((a, b) => (b.heavy - a.heavy) || (b.util - a.util) || (b.memGB - a.memGB));
  }
  return { cards, tree, cpu: r.cpu, memUsed: r.memUsed, memTotal: r.memTotal };
}

// Is this program (or one of its parents) one of the given pids? Used to tell room jobs from outside work.
function descendsFrom(tree, pid, roots) {
  for (let cur = pid, i = 0; cur && i < 40; i++) { if (roots.has(cur)) return true; const p = tree.get(cur); if (!p || p.ppid === cur) break; cur = p.ppid; }
  return false;
}

module.exports = { sample, perCard, descendsFrom };
