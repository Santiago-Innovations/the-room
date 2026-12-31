// sources.js: where a Helper Room may download a job's data from. This list comes with the program, and only this computer's
// owner can add to it. A Host Room can name a file on it but can never add a place to it. Every file must also match its
// fingerprint and be a kind that only holds data.
'use strict';
const fs = require('fs'), crypto = require('crypto'), dns = require('dns').promises, net = require('net');
const OFFICIAL = [
  { name: 'Vesuvius Challenge open data', at: 'https://vesuvius-challenge-open-data.s3.us-east-1.amazonaws.com/' },
  { name: 'Vesuvius Challenge data server', at: 'https://dl.ash2txt.org/' },
  { name: 'Vesuvius Challenge on Hugging Face', at: 'https://huggingface.co/scrollprize/', via: /^([a-z0-9-]+\.)*(huggingface\.co|hf\.co)$/ },   // it hands files over from its own storage addresses
];
const DATA = /(\.(tiff?|png|jpe?g|json|txt|csv|tsv|f32|raw|nrrd|obj|ply|xyz|ppm|safetensors)|(^|\/)\.z(array|attrs|group|metadata)|(^|\/)\d+([./]\d+)*)$/i;   // plain data, and the numbered pieces of a zarr scan; nothing that can hide a program
// a place an owner may add: a normal public web address, ending in /
function place(a) {
  let u; try { u = new URL(String(a || '').trim()); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.search || u.hash || !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname) || /\.(local|lan|home|internal|localhost|test|arpa|ts\.net)$/.test(u.hostname)) return null;
  return u.href.endsWith('/') ? u.href : u.href + '/';
}
const allOf = mine => OFFICIAL.concat((Array.isArray(mine) ? mine : []).map(a => ({ name: 'Added by the owner', at: a })));
const plain = p => { try { return decodeURIComponent(p); } catch (e) { return ''; } };
// an address inside this computer or its home network is never a source, whatever its name looks like
const HOME = new net.BlockList(); for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) HOME.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b:1::', 48], ['64:ff9b::', 96], ['2002::', 16]]) HOME.addSubnet(a, n, 'ipv6');
async function outside(host) { const L = await dns.lookup(host, { all: true }); if (!L.length || L.some(x => HOME.check(x.address, x.family === 6 ? 'ipv6' : 'ipv4'))) throw new Error('its address points inside a home network'); }
// the source a file address belongs to, or null
function sourceOf(url, mine) {
  let u; try { u = new URL(String(url)); } catch (e) { return null; }
  if (String(url).length > 600 || u.href !== String(url) || u.protocol !== 'https:' || u.username || u.port || u.search || u.hash || /%(2e|2f|5c|00)|\\|\/\//i.test(u.pathname) || !DATA.test(plain(u.pathname))) return null;
  return allOf(mine).find(s => u.href.startsWith(s.at) && u.href.length > s.at.length) || null;
}
// download to a file, following a move only to where the source itself keeps its files; returns { sha, size }
async function download(url, mine, to, max, o = {}) {   // o.signal stops it at once; o.bytes(n) hears every piece that arrives
  const src = sourceOf(url, mine); if (!src) throw new Error('its address is not on the list of allowed sources');
  let at = url, r; const signal = o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(30 * 60000)]) : AbortSignal.timeout(30 * 60000);
  for (let hop = 0; ; hop++) {
    await outside(new URL(at).hostname); r = await fetch(at, { redirect: 'manual', signal, headers: { 'user-agent': 'TheRoom', 'accept-encoding': 'identity' } });
    if (![301, 302, 303, 307, 308].includes(r.status)) break;
    const next = new URL(r.headers.get('location') || '', at); if (r.body) await r.body.cancel(); if (hop > 3 || next.protocol !== 'https:' || next.port || next.username || !(sourceOf(next.href, mine) === src || (src.via && src.via.test(next.hostname)))) throw new Error('the source sent it somewhere else'); at = next.href;
  }
  if (!r.ok || !r.body) throw new Error('the source does not have its file (' + r.status + ')');
  const w = fs.createWriteStream(to), h = crypto.createHash('sha256'); let n = 0; let bad = null; w.on('error', e => { bad = e; });
  try { for await (const c of r.body) { n += c.length; if (o.bytes) o.bytes(c.length); if (n > max) throw new Error('its file was bigger than it said'); if (bad) throw bad; h.update(c); if (!w.write(c)) await new Promise(z => { const go = () => { w.off('drain', go); w.off('error', go); z(); }; w.on('drain', go); w.on('error', go); }); } } catch (e) { await new Promise(z => w.end(z)); try { fs.unlinkSync(to); } catch (x) {} throw e; }
  await new Promise(z => w.end(z)); return { sha: h.digest('hex'), size: n };
}
module.exports = { outside, OFFICIAL, place, allOf, sourceOf, download };
