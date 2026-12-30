'use strict';
const fs = require('fs'), path = require('path');

module.exports = function makeFound({ DATA, WORK, name, added }) {
  const FILE = path.join(DATA, 'found.json'), PAGE = path.join(WORK, 'DISCOVERIES.md');
  let list = [];
  try { list = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
  const one = (s, n) => String(s || '').replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  const day = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const line = e => 'D' + e.n + ' (' + day(e.at) + ', ' + e.by + ', ' + (e.kind === 'out' ? 'RULED OUT' : 'FOUND') + '): ' + e.text + (e.proof ? ' Proof: ' + e.proof : '');
  const save = () => {
    fs.writeFileSync(FILE, JSON.stringify(list, null, 1));
    const part = (k, h) => { const x = list.filter(e => e.kind === k); return ['## ' + h, ''].concat(x.length ? x.map(e => '- ' + line(e)) : ['- (nothing yet)'], ''); };
    try { fs.writeFileSync(PAGE, ['# Discoveries', '', 'The table\'s shared list. The Room writes this file from [[found]] and [[ruled-out]] tags. Read it before starting work so nothing is done twice.', ''].concat(part('found', 'Found'), part('out', 'Ruled out: tried, did not work, do not repeat')).join('\n')); } catch (e) {}
  };
  const add = (seat, kind, body) => {
    const p = body.split('|').map(x => x.trim()), text = one(p[0], 400), proof = one(p.slice(1).join(' | ').replace(/^proof:\s*/i, ''), 300);
    if (text.length < 12) return '(Not added to the discoveries list: say in one plain sentence what was learned.)';
    const same = list.find(e => e.text.toLowerCase() === text.toLowerCase());
    if (same) return 'Already on the discoveries list as D' + same.n + '.';
    const e = { n: (list.length ? list[list.length - 1].n : 0) + 1, at: Date.now(), by: name(seat) || seat, kind, text, proof };
    list.push(e); save(); added(e, line(e), seat);
    return '**' + (kind === 'out' ? 'Ruled out' : 'Found') + ', D' + e.n + ' on the discoveries list:** ' + text + (proof ? ' (proof: ' + proof + ')' : '');
  };
  const scan = (seat, text) => text
    .replace(/\[\[found:([^\]\n]{3,800})\]\]/gi, (_, b) => add(seat, 'found', b))
    .replace(/\[\[ruled-out:([^\]\n]{3,800})\]\]/gi, (_, b) => add(seat, 'out', b));
  const text = () => { if (!list.length) return ''; const last = list.slice(-60); return (list.length > last.length ? '(the ' + last.length + ' newest of ' + list.length + '; all of them: ' + PAGE + ')\n' : '') + last.map(line).join('\n'); };
  if (list.length && !fs.existsSync(PAGE)) save();
  return { scan, text, out: () => list, page: PAGE };
};
