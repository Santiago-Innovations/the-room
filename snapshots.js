// snapshots.js: the way back (book A11 band 3, A16 "never destroy").
// Every few minutes each mind's folders are copied into the Room's own data folder, which no mind can
// write. Unchanged files are hard links to the previous copy, so a snapshot costs only what changed.
// A file that disappears between two looks is moved into "held", which only the owner can restore or empty.
// Big outputs are skipped so G: does not fill up; those are not protected and the Room says so.
'use strict';
const fs = require('fs'), path = require('path');

const MAX_FILE = 1.5 * 2 ** 20;         // scripts, logs and tables are copied; data files over 1.5 MB are not (they filled the drive)
const MAX_DIR = 2 * 2 ** 30;            // and a folder stops being copied past 2 GB in total
// thinning: every snapshot for a day, one per hour for a week, one per day for 90 days
const DAY = 86400000;
const SKIP_DIRS = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'venv']);

module.exports = function makeSnapshots(DATA) {
  const SNAP = path.join(DATA, 'snapshots'), HELD = path.join(DATA, 'held');
  const keyOf = dir => path.resolve(dir).replace(/[:\\\/]+/g, '_').replace(/^_+|_+$/g, '');

  function walk(root) {
    const out = {}, skipped = [], all = [];
    let total = 0;
    const go = (d, rel) => {
      let items = []; try { items = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
      for (const it of items) {
        const full = path.join(d, it.name), r = rel ? rel + '\\' + it.name : it.name;
        if (it.isDirectory()) { if (!SKIP_DIRS.has(it.name)) go(full, r); continue; }
        if (!it.isFile()) continue;
        let st; try { st = fs.statSync(full); } catch (e) { continue; }
        all.push({ file: r, size: st.size, mtime: Math.round(st.mtimeMs) });
      }
    };
    go(root, '');
    // smallest first: when a folder is over the limit, scripts and results stay covered and the biggest files drop out
    all.sort((a, b) => a.size - b.size);
    for (const f of all) { if (f.size > MAX_FILE || total + f.size > MAX_DIR) { skipped.push(f); continue; } total += f.size; out[f.file] = { size: f.size, mtime: f.mtime }; }
    return { files: out, skipped, total };
  }
  const lastOf = key => {
    let list = []; try { list = fs.readdirSync(path.join(SNAP, key)).filter(n => /^\d{8}-\d{6}$/.test(n)).sort(); } catch (e) {}
    return list;
  };
  const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const manifestOf = (key, s) => { try { return JSON.parse(fs.readFileSync(path.join(SNAP, key, s, '.manifest.json'), 'utf8')); } catch (e) { return null; } };
  function place(src, dst) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    try { fs.linkSync(src, dst); } catch (e) { fs.copyFileSync(src, dst); }
  }

  // One look at one folder. Returns what happened, for the room's notes.
  function take(dir, owner) {
    if (!fs.existsSync(dir)) return null;
    const key = keyOf(dir), now = walk(dir);
    const snaps = lastOf(key), prevS = snaps[snaps.length - 1], prev = prevS ? manifestOf(key, prevS) : null;
    const same = prev && Object.keys(prev.files).length === Object.keys(now.files).length &&
      Object.keys(now.files).every(f => prev.files[f] && prev.files[f].size === now.files[f].size && prev.files[f].mtime === now.files[f].mtime);
    if (same) return { key, changed: false, skippedList: now.skipped };
    const s = stamp(), dst = path.join(SNAP, key, s);
    fs.mkdirSync(dst, { recursive: true });
    for (const f of Object.keys(now.files)) {
      const p = prev && prev.files[f];
      try {
        if (p && p.size === now.files[f].size && p.mtime === now.files[f].mtime) place(path.join(SNAP, key, prevS, f), path.join(dst, f));   // unchanged: link the old copy
        else { fs.mkdirSync(path.dirname(path.join(dst, f)), { recursive: true }); fs.copyFileSync(path.join(dir, f), path.join(dst, f)); }   // new or changed: a real copy
      } catch (e) {}
    }
    fs.writeFileSync(path.join(dst, '.manifest.json'), JSON.stringify({ dir, owner, at: Date.now(), files: now.files, skipped: now.skipped }));
    // anything that was there last time and is gone now goes to held
    const gone = prev ? Object.keys(prev.files).filter(f => !now.files[f] && !fs.existsSync(path.join(dir, f))) : [];   // not covered any more is not the same as gone
    for (const f of gone) {
      const h = path.join(HELD, key, s, f);
      try { place(path.join(SNAP, key, prevS, f), h); } catch (e) {}
    }
    if (gone.length) fs.writeFileSync(path.join(HELD, key, s, '.held.json'), JSON.stringify({ dir, owner, at: Date.now(), files: gone }));
    // keep the last KEEP snapshots (held copies are separate and stay until the owner empties them)
    thin(key);
    return { key, changed: true, stamp: s, files: Object.keys(now.files).length, gone, skipped: now.skipped.length, skippedList: now.skipped };
  }

  const timeOf = st => Date.UTC(+st.slice(0, 4), +st.slice(4, 6) - 1, +st.slice(6, 8), +st.slice(9, 11), +st.slice(11, 13), +st.slice(13, 15));
  function thin(key) {
    const all = lastOf(key), now = Date.now(), seen = new Set();
    for (const st of all.slice().reverse()) {   // newest first: the newest in each hour/day bucket survives
      const age = now - timeOf(st);
      const bucket = age < DAY ? 'k' + st : age < 7 * DAY ? 'h' + st.slice(0, 11) : age < 90 * DAY ? 'd' + st.slice(0, 8) : null;
      if (st === all[all.length - 1] || (bucket && !seen.has(bucket))) { if (bucket) seen.add(bucket); continue; }
      try { fs.rmSync(path.join(SNAP, key, st), { recursive: true, force: true }); } catch (e) {}
    }
  }
  function heldList() {
    const out = [];
    let keys = []; try { keys = fs.readdirSync(HELD); } catch (e) {}
    for (const key of keys) {
      let stamps = []; try { stamps = fs.readdirSync(path.join(HELD, key)); } catch (e) {}
      for (const s of stamps) {
        let meta = null; try { meta = JSON.parse(fs.readFileSync(path.join(HELD, key, s, '.held.json'), 'utf8')); } catch (e) {}
        if (!meta) continue;
        for (const f of meta.files) if (fs.existsSync(path.join(HELD, key, s, f))) out.push({ key, stamp: s, file: f, dir: meta.dir, owner: meta.owner, at: meta.at, held: path.join(HELD, key, s, f) });
      }
    }
    return out.sort((a, b) => b.at - a.at);
  }
  function restore(key, s, f) {
    const meta = JSON.parse(fs.readFileSync(path.join(HELD, key, s, '.held.json'), 'utf8'));
    if (!meta.files.includes(f)) throw new Error('not a held file');
    let dst = path.join(meta.dir, f);
    if (fs.existsSync(dst)) dst = dst.replace(/(\.[^.\\]*)?$/, '.restored$1');
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(HELD, key, s, f), dst);
    fs.unlinkSync(path.join(HELD, key, s, f));
    return dst;
  }
  function empty() { const n = heldList().length; fs.rmSync(HELD, { recursive: true, force: true }); return n; }
  function lastTaken() {
    let best = 0; let keys = []; try { keys = fs.readdirSync(SNAP); } catch (e) {}
    for (const k of keys) { const l = lastOf(k).pop(); if (l) { const m = manifestOf(k, l); if (m && m.at > best) best = m.at; } }
    return best;
  }
  return { take, heldList, restore, empty, lastTaken, SNAP, HELD };
};
