// The pop-out monitor (LiteTask, our own light task manager). It is a real Windows program, so it keeps going while the page is
// closed or out of sight, and it can stay on top or be pinned to a screen. The Room starts it and, while it is open, writes the
// few lines it shows about the table: who is working and what runs on the job line.
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
module.exports = o => {   // { src, dir, state: () => ({ ais, jobs }), changed }
  const can = process.platform === 'win32' && fs.existsSync(o.src), exe = path.join(o.dir, 'LiteTask.exe'), read = f => { try { return fs.readFileSync(path.join(o.dir, f), 'utf8').replace(/^\uFEFF/, ''); } catch (e) { return ''; } };
  let was = false, last = '', at = 0;
  const isOpen = () => { const pid = +read('open.txt'); if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  function open() {
    if (!can) return { err: 'The pop-out monitor is for Windows.' };
    try { fs.mkdirSync(o.dir, { recursive: true }); const a = fs.readFileSync(o.src); let b = null; try { b = fs.readFileSync(exe); } catch (e) {} if (!b || !a.equals(b)) try { fs.writeFileSync(exe, a); } catch (e) { if (!b) throw e; }   // it runs from a copy, so an update is never blocked by an open window
      tell(true); const p = spawn(exe, ['--data', o.dir], { detached: true, stdio: 'ignore', cwd: o.dir }); p.on('error', () => {}); p.unref(); return { ok: true }; } catch (e) { return { err: 'The monitor could not be opened: ' + String(e.message || e).slice(0, 160) }; }
  }
  function tell(force) { const t = JSON.stringify(o.state()); if (!force && t === last && Date.now() - at < 10000) return; last = t; at = Date.now(); const f = path.join(o.dir, 'room.json'); try { fs.writeFileSync(f + '.tmp', t); fs.renameSync(f + '.tmp', f); } catch (e) {} }
  if (can) { setInterval(() => { const n = isOpen(); if (n !== was) { was = n; o.changed(); } if (n) tell(); }, 2000).unref();
    setTimeout(() => { try { if (JSON.parse(read('settings.json') || '{}').WithRoom && !isOpen()) open(); } catch (e) {} }, 5000).unref(); }
  return { can, open, isOpen: () => was };
};
