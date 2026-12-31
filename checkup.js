// The checkup: does every AI at this table have all the pieces it needs on this computer? The Room looks by itself (when it
// starts, when somebody sits down, and twice a day), puts back what it can put back by itself, and says in plain words what
// only the owner can do (install a maker's own tool, sign in), with one button for it.
'use strict';
module.exports = o => {   // { seats, name, ais, setupSeat, run1, findBins, HAI, WEB, serverModels, changed, note, isLocal, working }
  let rows = [], looking = null, at = 0; const healed = {};
  const good = (what, say) => ({ what, ok: true, say }), bad = (what, say, fix) => ({ what, ok: false, say, fix: fix || null });
  async function look(s, deep) {
    const out = [];
    if (o.isLocal(s)) {
      if (s.managed) { for (const c of await o.HAI.check(s.homePort || 8191, deep)) out.push(c.ok ? good(c.what, c.say) : bad(c.what, c.say, { do: 'repair', label: c.label || 'Put it back' })); }
      else { const L = await o.serverModels(s.baseUrl); out.push(!L ? Object.assign(bad('Its server', 'Nothing answers at ' + s.baseUrl + '. Start that program, or pick a model the Room runs itself.', { do: 'model', label: 'Pick a model' }), { quiet: true }) : s.model && !L.includes(s.model) && L.length && !/llama/i.test(L[0]) ? bad('Its model', 'The server is running, but does not have ' + s.model + '.', { do: 'model', label: 'Pick a model' }) : good('Its server', 'Answering.')); }
      if (s.kind === 'local') { const w = o.WEB.browser(); out.push(w ? good('A browser for looking things up', w.name === 'Kestrel' ? 'Kestrel, our preferred browser for The Room.' : 'Using ' + w.name + '. Kestrel is our preferred browser for The Room, because it uses very little memory and processor while it is out of sight. The Room switches to it by itself when it is installed.') : Object.assign(bad('A browser for looking things up', 'No Kestrel, Edge, Chrome or Firefox was found, so it cannot search the web. Everything else works.'), { soft: true })); }
      return out;
    }
    const a = o.ais.find(x => x.kind === s.kind); if (!a || !s.cmd) return out;
    const cmd = String(s.cmd), first = cmd.split(' ')[0], full = /[\\/]/.test(first), there = full ? require('fs').existsSync(cmd.replace(/^"|"$/g, '')) || require('fs').existsSync(first.replace(/"/g, '')) : (await o.run1((process.platform === 'win32' ? (process.env.SystemRoot || 'C:\\Windows') + '\\System32\\where.exe ' : 'command -v ') + first, s.env)).code === 0;
    if (!there) return [bad(a.label + '\'s own program', 'It is not on this computer yet.', { do: 'install', label: 'Install it' })];
    out.push(good(a.label + '\'s own program', 'Installed.'));
    if (deep && a.status) { const r = await o.run1((full && /\s/.test(cmd) && !/^"/.test(cmd) ? '"' + cmd + '"' : cmd) + ' ' + a.status, s.env); out.push(a.ok(r.out, r.code) ? good('Your account', 'Signed in.') : bad('Your account', 'It is not signed in.', { do: 'signin', label: 'Sign in' })); }
    return out;
  }
  async function run(deep) {
    if (looking) return looking;
    looking = (async () => { o.findBins(); const list = [];
      for (const s of o.seats()) { let c; try { c = await look(s, deep); } catch (e) { c = [bad('The check', String(e.message || e).slice(0, 200))]; } list.push({ id: s.id, name: o.name(s), color: s.color, local: o.isLocal(s), checks: c }); }
      rows = list; at = Date.now(); looking = null; o.changed(); return rows; })().catch(e => { looking = null; throw e; });
    return looking;
  }
  // The Room's own pieces (the program that runs a local model, and the model the owner picked) come back without asking.
  async function heal() {
    await run(false);
    for (const s of o.seats()) { const r = rows.find(x => x.id === s.id), b = r && r.checks.find(c => !c.ok && c.fix && c.fix.do === 'repair'); if (!b || healed[s.homePort] >= 2) continue;
      healed[s.homePort] = (healed[s.homePort] || 0) + 1; o.note(o.name(s) + ' was missing a piece (' + b.what.toLowerCase() + '). The Room is getting it again. Nothing for you to do.');
      try { await o.HAI.repair(s.homePort || 8191); o.note(o.name(s) + ' has everything it needs again.'); } catch (e) { o.note(o.name(s) + ' still cannot run: ' + String(e.message || e).slice(0, 200)); } await run(false); }
  }
  const need = () => { const n = {}; for (const r of rows) { const b = r.checks.find(c => !c.ok && !c.soft && !c.quiet); if (b) n[r.id] = { what: b.what, say: b.say, fix: b.fix }; } return n; };
  const auto = () => { if (!o.working()) heal().catch(() => {}); };
  for (const s of [12, 90]) setTimeout(auto, s * 1000).unref(); setInterval(auto, 12 * 3600000).unref();
  return { run, heal, need, out: () => ({ at, rows, looking: !!looking }) };
};
