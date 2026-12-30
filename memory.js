// memory.js: what the Room remembers, kept in files the owner owns (book A1, A2, A15, A17).
//   portraits/jason.md, portraits/project.md   the people and the work the room knows
//   portraits/<seat>.md                         who each mind is at this table (never written by that mind)
//   history/<shelf>.md                          one shelf per topic, loaded only when the talk reaches it
//   letters/<seat>-<time>.md                    transition letters from a Passover
//   versions/...                                every earlier version of every memory file, never deleted
// The minds cannot write here (it is inside the Room's own data folder); they send memory as tags in
// their replies and the Room saves it, keeping the old version first.
'use strict';
const fs = require('fs'), path = require('path');

module.exports = function makeMemory(DATA) {
  const MEM = path.join(DATA, 'memory');
  for (const d of ['portraits', 'history', 'letters', 'versions']) fs.mkdirSync(path.join(MEM, d), { recursive: true });
  const file = name => path.join(MEM, name);
  const read = name => { try { return fs.readFileSync(file(name), 'utf8'); } catch (e) { return ''; } };
  const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'shelf';

  function write(name, text, who) {
    const f = file(name);
    if (fs.existsSync(f)) {
      const vd = path.join(MEM, 'versions', name.replace(/[\\\/]/g, '__'));
      fs.mkdirSync(vd, { recursive: true });
      fs.copyFileSync(f, path.join(vd, stamp() + '.md'));
    }
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, String(text).trim() + '\n\n<!-- last written by ' + who + ', ' + new Date().toLocaleString('en-US') + ' -->\n');
    return f;
  }
  const versions = name => { try { return fs.readdirSync(path.join(MEM, 'versions', name.replace(/[\\\/]/g, '__'))).length; } catch (e) { return 0; } };
  const strip = t => String(t).replace(/\n*<!-- last written by[^>]*-->\s*$/, '').trim();

  // History shelves: "# Title" on the first line, "keywords: a, b, c" on the second.
  function shelves() {
    let names = []; try { names = fs.readdirSync(path.join(MEM, 'history')).filter(n => n.endsWith('.md')); } catch (e) {}
    return names.map(n => {
      const t = read('history/' + n), lines = t.split(/\r?\n/);
      const title = (lines[0] || '').replace(/^#\s*/, '').trim() || n.replace(/\.md$/, '');
      const kw = ((lines.find(l => /^keywords:/i.test(l)) || '').replace(/^keywords:/i, '')).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      return { name: n, title, keywords: kw, file: file('history/' + n), lines: lines.length };
    });
  }
  function writeShelf(title, keywords, body, who) {
    const name = 'history/' + slug(title) + '.md';
    write(name, '# ' + title + '\nkeywords: ' + (keywords || []).join(', ') + '\n\n' + String(body).trim(), who);
    return name;
  }
  // Which shelves the talk reaches: the title or a keyword appears as a whole word. At most two.
  function reach(text) {
    const t = ' ' + String(text).toLowerCase() + ' ';
    const hit = w => w && w.length > 2 && new RegExp('[^a-z0-9]' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^a-z0-9]').test(t);
    return shelves().filter(s => hit(s.title.toLowerCase()) || s.keywords.some(hit)).slice(0, 2);
  }
  // A fingerprint of what every mind should know: changes when the Pulse or a portrait changes.
  function signature(extra) {
    const parts = [extra || ''];
    for (const n of ['portraits/jason.md', 'portraits/project.md']) { try { parts.push(n + fs.statSync(file(n)).mtimeMs); } catch (e) {} }
    return parts.join('|');
  }
  const portraitOf = id => strip(read('portraits/' + id + '.md'));
  function saveLetter(seatId, letter, test) {
    const s = stamp(), f = file('letters/' + seatId + '-' + s + '.md');
    fs.writeFileSync(f, String(letter).trim() + '\n');
    if (test) fs.writeFileSync(path.join(DATA, 'passover-tests', seatId + '-' + s + '.json'), JSON.stringify(test));
    return f;
  }
  fs.mkdirSync(path.join(DATA, 'passover-tests'), { recursive: true });
  return { MEM, file, read, write, strip, versions, shelves, writeShelf, reach, signature, portraitOf, saveLetter };
};
