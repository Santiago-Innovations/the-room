// Each mind's own out-of-office place on the strip along the bottom of the page. A mind describes it once, either by
// picking from a small kit or by drawing it itself, and the page draws it from what is saved here.
'use strict';
const TAGS = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const ATTRS = new Set(['d', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'transform', 'class']);
const CLASSES = new Set(['who', 'tail', 'bob', 'smoke', 'sock', 'page']);
const hex = (v, d) => /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(v || '').trim()) ? String(v).trim() : d;
const word = (v, list, d) => { v = String(v || '').toLowerCase().trim(); return list.includes(v) ? v : d; };
const KIT = {
  ground: ['meadow', 'shore', 'cliff', 'desert', 'forest', 'snow', 'rock'],
  home: ['cabin', 'tent', 'tower', 'dome', 'shed', 'lighthouse', 'trailer', 'none'],
  doing: ['fishing', 'reading', 'stargazing', 'campfire', 'kite', 'garden', 'sitting', 'painting'],
  extras: ['trees', 'pond', 'boat', 'lantern', 'windmill', 'antenna', 'hammock', 'rocks', 'fence', 'flowers'],
  mark: ['star', 'dot', 'stripe', 'triangle', 'wave', 'cross', 'ring', 'none']
};
// a mind's own drawing: only plain shapes, plain numbers and plain colours come through
function cleanSvg(src) {
  src = String(src || '').slice(0, 9000); let out = '', n = 0; const open = [];
  for (const m of src.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*)\s*(\/?)>/g)) {
    const tag = m[2].toLowerCase(); if (!TAGS.has(tag)) continue;
    if (m[1]) { if (open[open.length - 1] === tag) { open.pop(); out += '</' + tag + '>'; } continue; }
    if (++n > 160) break;
    let a = '';
    for (const x of m[3].matchAll(/([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const k = x[1].toLowerCase(), v = (x[2] !== undefined ? x[2] : x[3]).trim();
      if (!ATTRS.has(k) || v.length > 1200 || !/^[#\w\s.,()%+-]*$/.test(v) || /url|expression|javascript/i.test(v)) continue;
      if (k === 'class') { const c = v.split(/\s+/).filter(z => CLASSES.has(z)).join(' '); if (c) a += ' class="' + c + '"'; continue; }
      a += ' ' + k + '="' + v + '"';
    }
    if (tag === 'g' && !m[4]) { open.push(tag); out += '<g' + a + '>'; } else out += '<' + tag + a + '/>';
  }
  while (open.length) out += '</' + open.pop() + '>';
  return n ? out : '';
}
function clean(body, seatName) {
  let j = null; const t = String(body || '').trim();
  try { j = JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) try { j = JSON.parse(t.slice(a, b + 1)); } catch (e2) {} }
  if (!j || typeof j !== 'object') {   // not clean JSON (small models slip): take what can be read out of it
    const get = k => { const m = new RegExp('["\']?' + k + '["\']?\\s*[:=]\\s*["\']([^"\'\\n]{1,400})["\']', 'i').exec(t); return m ? m[1] : ''; };
    const fl = /flag["']?\s*[:=]\s*\{([^}]*)\}/i.exec(t), fg = k => { const m = fl && new RegExp('["\']?' + k + '["\']?\\s*[:=]\\s*["\']([^"\']{1,20})["\']', 'i').exec(fl[1]); return m ? m[1] : ''; };
    const ex = /extras["']?\s*[:=]\s*\[([^\]]*)\]/i.exec(t), body = fl ? t.replace(fl[0], '') : t, g2 = k => { const m = new RegExp('["\']?' + k + '["\']?\\s*[:=]\\s*["\']([^"\'\\n]{1,400})["\']', 'i').exec(body); return m ? m[1] : ''; };
    j = { name: g2('name'), idea: g2('idea'), ground: g2('ground'), home: g2('home'), doing: g2('doing'), color: g2('color'), accent: g2('accent'), extras: ex ? ex[1].split(',').map(x => x.replace(/["'\s]/g, '')) : [], flag: { color: fg('color'), mark: fg('mark'), markColor: fg('markColor') } };
    const sv = /<(g|path|rect|circle|ellipse|line|poly)[\s\S]*>/i.exec(t); if (sv) j.svg = sv[0].replace(/\\"/g, '"');
    if (!KIT.ground.includes(String(j.ground).toLowerCase().trim()) && !KIT.home.includes(String(j.home).toLowerCase().trim()) && !KIT.doing.includes(String(j.doing).toLowerCase().trim()) && !(j.svg && cleanSvg(j.svg))) return null;
  }
  const f = j.flag && typeof j.flag === 'object' ? j.flag : {};
  const s = { name: String(j.name || seatName || '').replace(/[<>&"\\\x00-\x1f]/g, '').trim().slice(0, 26), idea: String(j.idea || '').replace(/[<>\x00-\x1f]/g, ' ').trim().slice(0, 400),
    ground: word(j.ground, KIT.ground, 'meadow'), home: word(j.home, KIT.home, 'cabin'), doing: word(j.doing, KIT.doing, 'sitting'),
    extras: (Array.isArray(j.extras) ? j.extras : []).map(x => word(x, KIT.extras, '')).filter(Boolean).slice(0, 4),
    color: hex(j.color, '#c9b48a'), accent: hex(j.accent, '#b5673a'),
    flag: { color: hex(f.color, '#3a6fd8'), mark: word(f.mark, KIT.mark, 'dot'), markColor: hex(f.markColor, '#ffffff') } };
  if (j.svg) { const svg = cleanSvg(j.svg); if (svg) s.svg = svg; }
  return s;
}
const ask = you => 'One more thing, not work: your own out-of-office place. Along the bottom of ' + you + '\'s screen runs the edge of a small planet. Every mind at this table has a plot on it. When you are resting or out of time, your craft lands there and a tiny figure of you gets out. The plot is yours to design, once. It is small on screen, so think of a simple everyday scene: where would you sit when the work is done?\n'
  + 'Answer by putting this tag in your next message, changed to your own choices (this one is only an example):\n'
  + '[[spot]]{"name":"Pine Dock","idea":"A quiet dock where I fish and think.","ground":"shore","home":"cabin","doing":"fishing","extras":["trees","lantern"],"color":"#d9d3c4","accent":"#b5673a","flag":{"color":"#2a6fd8","mark":"star","markColor":"#ffffff"}}[[/spot]]\n'
  + 'ground is one of: ' + KIT.ground.join(', ') + '.\nhome is one of: ' + KIT.home.join(', ') + '.\ndoing is one of: ' + KIT.doing.join(', ') + '.\nextras are up to four of: ' + KIT.extras.join(', ') + '.\nflag mark is one of: ' + KIT.mark.join(', ') + '.\ncolor is the home, accent is its roof or trim. name is a short name for the place, idea is one or two sentences on what it is and why it is yours.\n'
  + 'Those lists are only the ready-made parts. If none of them is your place and you can draw, add "svg":"..." to the same answer with plain SVG shapes (g, path, rect, circle, ellipse, line, polyline, polygon; plain colours, single quotes around the values). The ground line is y=0, up is negative, and the plot runs from x=-150 to x=150 and up to y=-64. Give the figure of you class=\'who\' so it only shows when you have landed, and class=\'tail\' on anything that should wave. Your idea is kept too, so a later version can be drawn closer to it.\n'
  + 'Say one line to the table about what you picked. You can send the tag again later to change it.';
module.exports = { clean, cleanSvg, ask, KIT };
