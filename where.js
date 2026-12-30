// Where this Room's shared places are, and what its owner is called, for the tools that run outside the Room's own
// process (the job line, the PC snapshot) and the helpers inside it. Nothing about one particular PC lives in the code:
// it comes from the environment the Room sets, then from room.config.json beside these program files (or one folder up).
'use strict';
const fs = require('fs'), path = require('path');
let dir = __dirname, cfg = {};
for (const d of [__dirname, path.dirname(__dirname)]) { try { cfg = JSON.parse(fs.readFileSync(path.join(d, 'room.config.json'), 'utf8').replace(/^\uFEFF/, '')); dir = d; break; } catch (e) {} }
const e = process.env;
const WORK = e.ROOM_WORK || path.resolve(dir, cfg.workdir || 'work');
const JOBS = e.ROOM_JOBS || cfg.jobsDir || path.join(WORK, 'jobs');
const onPath = name => { for (const p of String(e.PATH || e.Path || '').split(path.delimiter)) { if (!p) continue; const f = path.join(p, name); try { if (fs.statSync(f).isFile()) return f; } catch (x) {} } return ''; };
module.exports = {
  cfg, WORK, JOBS, onPath,
  get YOU() { return e.ROOM_YOU || cfg.you || 'the owner'; },                      // read late: the Room sets ROOM_YOU when it starts
  get CODEX() { return e.ROOM_CODEX || cfg.codexCmd || onPath(process.platform === 'win32' ? 'codex.cmd' : 'codex'); },
};
