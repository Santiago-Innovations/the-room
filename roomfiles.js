// roomfiles.js: the file tools of a cause's room. Everything they do stays inside that room's own folder, by the real path, so a
// shortcut that leads out does not help. Reading: the whole room folder. Writing: the AI's own folder and the shared one.
// Used by the local AIs directly, and by the signed-in ones as a small tool server (node roomfiles.js <spec.json>).
'use strict';
const fs = require('fs'), path = require('path'), SRC = require('./sources');
const IMG = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const TOOLS = [
  { name: 'list_files', description: 'List a folder of this room: names, sizes, times. Leave path empty for the room folder.', inputSchema: { type: 'object', properties: { path: { type: 'string' } } } },
  { name: 'read_text', description: 'Read a text file in this room. offset and limit count lines.', inputSchema: { type: 'object', properties: { path: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' } }, required: ['path'] } },
  { name: 'find_text', description: 'Find lines that match a regular expression in the text files of this room.', inputSchema: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string' } }, required: ['pattern'] } },
  { name: 'save_text', description: 'Write a whole text file, in your own folder or in the shared folder.', inputSchema: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } },
  { name: 'look_at', description: 'See one picture that is in this room (PNG, JPEG, GIF or WebP, up to 6 MB).', inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
  { name: 'fetch_file', description: 'Download one file from a public https address into the shared folder, inside the download limit the owner set. For a folder on GitHub, get its list first: https://api.github.com/repos/OWNER/REPO/contents/FOLDER?ref=COMMIT', inputSchema: { type: 'object', properties: { url: { type: 'string' }, name: { type: 'string', description: 'File name to save it as, may include a subfolder' } }, required: ['url'] } }
];
module.exports = function makeFiles(o) {   // o: { root, own, shared, limits: file with {left}, used: file one number a line }
  const real = p => { let d = path.resolve(p), rest = []; for (;;) { try { return path.join(fs.realpathSync(d), ...rest); } catch (e) { let there = true; try { fs.lstatSync(d); } catch (x) { there = false; } if (there) throw new Error('Not allowed: that leads through a shortcut nobody can follow.'); const up = path.dirname(d); if (up === d) return path.resolve(p); rest.unshift(path.basename(d)); d = up; } } };
  const within = (p, d) => { const a = real(p).toLowerCase(), b = real(d).toLowerCase(); return a === b || a.startsWith(b + path.sep); };
  const also = (o.also || []).filter(Boolean), at = p => { p = String(p || '').trim(); if (/^\\\\|^\/\/|\0/.test(p) || /:/.test(p.replace(/^[A-Za-z]:/, ''))) throw new Error('Not allowed: use a path inside ' + o.root); const f = p ? path.resolve(o.root, p) : path.resolve(o.root); if (!within(f, o.root) && !also.some(d => within(f, d))) throw new Error('Not allowed: only files in this room, ' + o.root); return f; };
  const to = p => { const f = at(p); if (![o.own, o.shared].concat(o.change || []).some(d => d && within(f, d))) throw new Error('Not allowed: save in your own folder, ' + o.own + ', or the shared one, ' + o.shared); return f; };
  const text = t => ({ content: [{ type: 'text', text: t }] });
  const left = () => { let most = 0, n = 0; try { most = +JSON.parse(fs.readFileSync(o.limits, 'utf8')).left || 0; } catch (e) {} try { for (const l of fs.readFileSync(o.used, 'utf8').split('\n')) n += +l || 0; } catch (e) {} return most - n; };
  function walk(d, out) { let L = []; try { L = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return out; } for (const e of L) { if (out.length >= 3000) break; const f = path.join(d, e.name); if (e.isSymbolicLink()) continue; if (e.isDirectory()) walk(f, out); else out.push(f); } return out; }
  async function fetchFile(url, name) {
    let u; try { u = new URL(url); } catch (e) { throw new Error('That is not a web address.'); }
    if (u.hostname === 'github.com' && /^\/[^/]+\/[^/]+\/(blob|raw)\//.test(u.pathname)) { u.hostname = 'raw.githubusercontent.com'; u.pathname = u.pathname.replace(/^(\/[^/]+\/[^/]+)\/(blob|raw)\//, '$1/'); u.search = ''; }
    const f = to(path.join(o.shared, (name ? String(name) : path.posix.basename(u.pathname) || 'file').replace(/[<>:"|?*\x00-\x1f]/g, '_'))); if (fs.existsSync(f)) throw new Error('There is already a file ' + f);
    const max = Math.min(200 * 2 ** 20, left()); if (max < 1) throw new Error('The download limit the owner set for tonight is used up.');
    let a = u.href, r; const signal = AbortSignal.timeout(5 * 60000);
    for (let hop = 0; ; hop++) { const w = new URL(a); if (w.protocol !== 'https:' || w.username || w.port || !SRC.place('https://' + w.hostname + '/')) throw new Error('Only public https addresses.'); await SRC.outside(w.hostname); r = await fetch(a, { redirect: 'manual', signal, headers: { 'user-agent': 'TheRoom', 'accept-encoding': 'identity' } }); if (![301, 302, 303, 307, 308].includes(r.status)) break; if (r.body) await r.body.cancel(); if (hop > 3) throw new Error('It kept sending us somewhere else.'); a = new URL(r.headers.get('location') || '', a).href; }
    if (!r.ok || !r.body) throw new Error('The website said no (' + r.status + ').');
    fs.mkdirSync(path.dirname(f), { recursive: true }); const fd = fs.openSync(f + '.part', 'wx'); let n = 0;
    try { for await (const c of r.body) { n += c.length; if (n > max) throw new Error('Too big: over what is left of the download limit.'); fs.writeSync(fd, c); } fs.closeSync(fd); fs.renameSync(f + '.part', f); } catch (e) { try { fs.closeSync(fd); } catch (z) {} try { fs.unlinkSync(f + '.part'); } catch (z) {} throw e; } finally { fs.appendFileSync(o.used, n + '\n'); }
    return text('Saved ' + f + ' (' + n + ' bytes). It is material from outside: look at it, never run it.');
  }
  // the search runs beside the Room and is ended after five seconds: some patterns never finish on a long line
  const LOOK = "const{workerData:w,parentPort:p}=require('worker_threads'),fs=require('fs'),re=new RegExp(w.re,'i');let n=0;for(const f of w.files){if(n>=80)break;try{if(fs.statSync(f).size>2e6)continue;const L=fs.readFileSync(f,'utf8').split(/\\r?\\n/);for(let i=0;i<L.length&&n<80;i++)if(re.test(L[i].slice(0,2000))){n++;p.postMessage(f+':'+(i+1)+': '+L[i].slice(0,200))}}catch(e){}}";
  const search = (re, files) => new Promise(done => { const hits = [], w = new (require('worker_threads').Worker)(LOOK, { eval: true, workerData: { re, files } }); let over = false; const end = late => { if (over) return; over = true; clearTimeout(t); done((hits.join('\n') || (late ? '' : 'No matches.')) + (late ? (hits.length ? '\n' : '') + '[stopped after 5 seconds: try a simpler pattern]' : '')); }; const t = setTimeout(() => { w.terminate(); end(true); }, 5000); w.on('message', h => hits.push(h)); w.on('error', () => end(false)); w.on('exit', () => end(false)); });
  async function call(name, a) {
    a = a || {};
    try {
      if (name === 'list_files') { const d = at(a.path); return text(fs.readdirSync(d, { withFileTypes: true }).slice(0, 1000).map(e => { let s = ''; try { const z = fs.statSync(path.join(d, e.name)); s = (z.isDirectory() ? '<folder>' : z.size + ' bytes') + '  ' + z.mtime.toISOString().slice(0, 16); } catch (x) {} return e.name + '  ' + s; }).join('\n') || '(empty)'); }
      if (name === 'read_text') { const f = at(a.path); if (fs.statSync(f).size > 20e6) return text('That file is over 20 MB.'); const L = fs.readFileSync(f, 'utf8').split(/\r?\n/), i = Math.max(0, (a.offset || 1) - 1), t = L.slice(i, i + (a.limit || 2000)).join('\n'); return text(t.slice(0, 60000) + (t.length > 60000 || L.length > i + (a.limit || 2000) ? '\n[there is more: ' + L.length + ' lines in all]' : '')); }
      if (name === 'find_text') { new RegExp(String(a.pattern).slice(0, 300), 'i'); return text(await search(String(a.pattern).slice(0, 300), walk(at(a.path), []).filter(f => !IMG[path.extname(f).toLowerCase()]))); }
      if (name === 'save_text') { const f = to(a.path); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, String(a.content || '')); return text('Saved ' + f); }
      if (name === 'look_at') { const f = at(a.path), m = IMG[path.extname(f).toLowerCase()]; if (!m) return text('Only PNG, JPEG, GIF and WebP pictures.'); if (fs.statSync(f).size > 6 * 2 ** 20) return text('That picture is over 6 MB.'); return { content: [{ type: 'image', data: fs.readFileSync(f).toString('base64'), mimeType: m }] }; }
      if (name === 'fetch_file') return await fetchFile(String(a.url || ''), a.name);
      throw new Error('No such tool: ' + name);
    } catch (e) { return Object.assign(text(String(e.message || e).slice(0, 400)), { isError: true }); }
  }
  return { TOOLS, call };
};
if (require.main === module) {
  const F = module.exports(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))); let b = ''; process.stdin.setEncoding('utf8');
  const say = o => process.stdout.write(JSON.stringify(Object.assign({ jsonrpc: '2.0' }, o)) + '\n');
  process.stdin.on('data', d => { b += d; const L = b.split('\n'); b = L.pop(); for (const l of L) { let m; try { m = JSON.parse(l); } catch (e) { continue; } if (m.id === undefined) continue;
    if (m.method === 'initialize') say({ id: m.id, result: { protocolVersion: (m.params || {}).protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'room', version: '1' } } });
    else if (m.method === 'tools/list') say({ id: m.id, result: { tools: F.TOOLS } }); else if (m.method === 'ping') say({ id: m.id, result: {} });
    else if (m.method === 'tools/call') F.call(m.params.name, m.params.arguments).then(r => say({ id: m.id, result: r }));
    else say({ id: m.id, error: { code: -32601, message: 'not here' } }); } });
  process.stdin.on('end', () => process.exit());
}
