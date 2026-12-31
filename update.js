// Updates for The Room. The Room asks one address for the newest version, and only takes a version that carries the
// maker's signature. The owner sees a notice and decides when; nothing changes while the table is working.
// The owner's settings, records and work are never part of an update: only the program files beside this one.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');

const ADDRESS = 'https://santiago-innovations.com/the-room/updates/latest.json';
const MAKER_KEY = 'MCowBQYDK2VwAyEAhFa5qFQJ+t5vB/CdPlZMwo+xQh8/jKrNLOgw/n2ivzs=';
const SAFE_PATH = /^[A-Za-z0-9._ -]+(\/[A-Za-z0-9._ -]+)*$/;

const parts = v => String(v || '0').trim().split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
const early = v => String(v || '').trim().includes('-');
function newer(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return early(b) && !early(a);
}
const signed = (version, sum, sig, key) => { try { return crypto.verify(null, Buffer.from(version + '\n' + sum), crypto.createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }), Buffer.from(String(sig), 'base64')); } catch (e) { return false; } };
const allowed = url => /^https:\/\//i.test(url) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(url);

module.exports = ({ appDir, root, cfg, restart, working, changed }) => {
  const dir = path.join(root, 'update'), marker = path.join(dir, 'applied.json');
  const address = cfg.updateUrl === undefined ? ADDRESS : String(cfg.updateUrl || ''), key = cfg.updateKey || MAKER_KEY;
  const version = (() => { try { return fs.readFileSync(path.join(appDir, 'VERSION'), 'utf8').trim(); } catch (e) { return '0.0.0'; } })();
  const state = { version, latest: '', notes: '', state: address ? 'unknown' : 'off', error: '', checked: 0 };
  let found = null;
  const tell = () => { try { changed && changed(status()); } catch (e) {} };
  const status = () => Object.assign({}, state);
  const fail = message => { state.state = 'error'; state.error = message; tell(); return status(); };

  async function get(url, binary) {
    if (!allowed(url)) throw new Error('The update address must start with https.');
    const res = await fetch(url, { signal: AbortSignal.timeout(binary ? 300000 : 20000), redirect: 'follow', cache: 'no-store' });
    if (!res.ok) throw new Error('The update address answered ' + res.status + '.');
    return binary ? Buffer.from(await res.arrayBuffer()) : res.text();
  }

  // quiet = the regular look every few minutes: it speaks up only when there is something new, never about a bad connection
  async function check(quiet) {
    if (!address || ['getting', 'restarting', 'waiting'].includes(state.state)) return status();
    const was = state.state + state.latest;
    try {
      const m = JSON.parse(await get(address));
      state.checked = Date.now();
      if (!m.version || !m.sha256 || !m.bundle) return fail('The update notice is incomplete.');
      if (!signed(m.version, m.sha256, m.sig, key)) return fail('The update notice is not signed by the maker, so it was ignored.');
      found = newer(m.version, version) ? m : null;
      Object.assign(state, { latest: m.version, notes: String(m.notes || '').slice(0, 600), state: found ? 'ready' : 'current', error: '' });
      if (!quiet || state.state + state.latest !== was) tell();
    } catch (e) { if (!quiet) fail(String(e.message || e)); }
    return status();
  }

  function unpack(buffer) {
    const bundle = JSON.parse(zlib.gunzipSync(buffer).toString('utf8'));
    if (bundle.version !== found.version || !Array.isArray(bundle.files) || !bundle.files.length) throw new Error('The download does not match the update notice.');
    for (const name of bundle.files.map(f => f.path).concat(bundle.remove || [])) {
      if (!SAFE_PATH.test(name) || name.split('/').includes('..') || /^room-data(\/|$)/i.test(name) || /^room\.config\.json$/i.test(name)) throw new Error('The download holds a file it may not touch: ' + name);
    }
    return bundle;
  }

  async function apply() {
    if (!found) await check();
    if (!found) return { err: state.error || 'This is already the newest version.' };
    if (working && working()) {   // it installs by itself as soon as the table is between answers
      if (state.state !== 'waiting') { state.state = 'waiting'; tell(); const t = setInterval(() => { if (working()) return; clearInterval(t); state.state = 'ready'; apply(); }, 2000); t.unref(); }
      return { ok: true, waiting: true, version: found.version };
    }
    try {
      state.state = 'getting'; tell();
      const buffer = await get(new URL(found.bundle, address).href, true);
      if (crypto.createHash('sha256').update(buffer).digest('hex') !== found.sha256) throw new Error('The download is damaged or was changed on the way. Nothing was installed.');
      const bundle = unpack(buffer), backup = path.join(dir, 'before-' + bundle.version);
      fs.rmSync(backup, { recursive: true, force: true });
      const keep = name => { const from = path.join(appDir, name); if (!fs.existsSync(from)) return; const to = path.join(backup, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
      fs.mkdirSync(backup, { recursive: true });
      for (const f of bundle.files) keep(f.path);
      for (const name of bundle.remove || []) keep(name);
      fs.writeFileSync(marker, JSON.stringify({ from: version, to: bundle.version, backup, files: bundle.files.map(f => f.path), at: Date.now() }));
      for (const f of bundle.files) {
        const to = path.join(appDir, f.path), part = to + '.new';
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(part, Buffer.from(f.data, 'base64'));
        fs.renameSync(part, to);
      }
      for (const name of bundle.remove || []) fs.rmSync(path.join(appDir, name), { force: true });
      state.state = 'restarting'; tell();
      restart();
      return { ok: true, version: bundle.version };
    } catch (e) { fail(String(e.message || e)); return { err: state.error }; }
  }

  function settle() { try { fs.rmSync(marker, { force: true }); } catch (e) {} }

  function start() {
    setTimeout(settle, 45000).unref();
    if (!address) return;
    setTimeout(() => check(true), 20000).unref();
    setInterval(() => check(true), cfg.updateEveryMs || 5 * 60000).unref();
  }

  return { status, check, apply, start, newer };
};
