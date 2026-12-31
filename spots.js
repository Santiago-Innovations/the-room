// Each mind's own out-of-office place on the strip along the bottom of the page. A mind describes it once, either by
// picking from a small kit or by drawing it itself, and the page draws it from what is saved here.
'use strict';
const TAGS = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const ATTRS = new Set(['d', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'transform', 'class']);
const CLASSES = new Set(['who', 'tail', 'bob', 'smoke', 'sock', 'page']);
const hex = (v, d) => /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(v || '').trim()) ? String(v).trim() : d;
const word = (v, list, d) => { v = String(v || '').toLowerCase().trim(); return list.includes(v) ? v : d; };
const KIT = {
  ground: ['meadow', 'shore', 'cliff', 'desert', 'forest', 'snow', 'rock', 'volcano', 'crystals', 'mesa', 'island', 'swamp', 'crater', 'glacier', 'waterfall', 'mushrooms', 'ruins', 'reef', 'dunes', 'hills', 'bamboo', 'clouds', 'moonscape'],
  home: ['cabin', 'tent', 'tower', 'dome', 'shed', 'lighthouse', 'trailer', 'mycraft', 'pyramid', 'castle', 'treehouse', 'igloo', 'pagoda', 'barn', 'observatory', 'greenhouse', 'hangar', 'rocket', 'cave', 'stilthouse', 'ziggurat', 'capsule', 'windowtower', 'burrow', 'teahouse', 'none'],
  doing: ['fishing', 'reading', 'stargazing', 'campfire', 'kite', 'garden', 'sitting', 'painting'],
  extras: ['trees', 'pond', 'boat', 'lantern', 'windmill', 'antenna', 'hammock', 'rocks', 'fence', 'flowers', 'dish', 'landingpad', 'statue', 'well', 'palms', 'solar', 'totem', 'beacon', 'fountain', 'telescope'],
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
const ask = (you, w = { spot: true }) => 'Not work yet: settle in. ' + ([w.name, w.spot, w.craft].filter(Boolean).length > 1 ? 'A few small things, all yours to choose' : 'One small thing, yours to choose') + '. Do it in this one reply, say one short, friendly line to ' + you + ' about what you picked, and stop there. Use no tools and do not answer the others.\n'
  + (w.name ? '\nYOUR NAME. ' + you + ' lets you pick the name you go by in this room. Put it on its own line, like this: [[name:YourName]]\nMake it a name that is really yours, one or two words, at most 24 letters. You may keep the one you have by writing it there.' + ((w.taken || []).length ? ' Already taken: ' + w.taken.join(', ') + '.' : '') + '\n' : '')
  + (w.spot ? '\nYOUR SPOT. Along the bottom of ' + you + '\'s screen runs the edge of a small, empty planet that everyone at this table shares. Your craft lands there, you plant your flag, and your place gets built. When you are resting or out of time, that is where you go. The plot is yours to design. It is small on screen, so think of a simple everyday scene: where would you sit when the work is done?\n'
  + 'Put this tag in the same reply, changed to your own choices (this one is only an example, do not copy it):\n'
  + '[[spot]]{"name":"Pine Dock","idea":"A quiet dock where I fish and think.","ground":"shore","home":"cabin","doing":"fishing","extras":["trees","lantern"],"color":"#d9d3c4","accent":"#b5673a","flag":{"color":"#2a6fd8","mark":"star","markColor":"#ffffff"}}[[/spot]]\n'
  + 'ground is one of: ' + KIT.ground.join(', ') + '.\nhome is one of: ' + KIT.home.join(', ') + '.\ndoing is one of: ' + KIT.doing.join(', ') + '.\nextras are up to four of: ' + KIT.extras.join(', ') + '.\nflag mark is one of: ' + KIT.mark.join(', ') + '.\ncolor is the home, accent is its roof or trim, flag is the one you plant. name is a short name for the place, idea is one or two sentences on what it is and why it is yours. Home \'mycraft\' is a base built out of your own craft, parked on legs.\n'
  + (w.used ? 'Others here already have: ' + w.used + '. Pick something that looks different.\n' : '') + 'Those lists are only the ready-made parts. If none of them is your place and you can draw, add "svg":"..." to the same answer with plain SVG shapes (g, path, rect, circle, ellipse, line, polyline, polygon; single quotes around the values; fills are plain colours, or \'metal #rrggbb\' for a shaded hull, \'glass #rrggbb\' for a window or dome, \'glow #rrggbb\' for a soft light). The ground line is y=0, up is negative, and the plot runs from x=-150 to x=150 and up to y=-64. The shapes appear one after the other in the order you write them, so start with the ground. Give the figure of you class=\'who\' so it only shows when you have landed, and class=\'tail\' on anything that should wave.\n' : '')
  + (w.craft ? require('./crafts.js').ask(you) : '');
// The same two choices for a small local AI: plain words and a form (a JSON schema) that its server holds it to.
const str = (d, n) => ({ type: 'string', description: d, minLength: 1, maxLength: n }), one = list => ({ type: 'string', enum: list }), hx = { type: 'string', pattern: '^#[0-9a-f]{6}$' };
const mix = l => l.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]), left = (l, u) => { const r = l.filter(v => v !== 'none' && !(u || []).includes(v)); return mix(r.length ? r : l); };
const PLACE = u => ({ place: str('a short name for your place', 26), idea: str('one sentence on why this is your place', 200), ground: one(left(KIT.ground, u.ground)), home: one(left(KIT.home, u.home)), doing: one(KIT.doing), extras: { type: 'array', items: one(KIT.extras), minItems: 1, maxItems: 3 }, color: hx, accent: hx, flag: hx, mark: one(KIT.mark), markColor: hx });
const form = props => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false });
const PLACEHELP = u => '\nYour place: a small spot on the edge of a little planet at the bottom of the screen, where you rest when the work is done. Choose what you would really like.\nground: ' + left(KIT.ground, u.ground).join(', ') + '\nhome: ' + left(KIT.home, u.home).join(', ') + ' (mycraft is a base made from your own ship)\ndoing (what you do there): ' + mix(KIT.doing).join(', ') + '\nextras (one to three): ' + mix(KIT.extras).join(', ') + '\nmark (on your flag): ' + KIT.mark.join(', ') + '\ncolor (home), accent (roof), flag and markColor are colors like #2a6fd8.\nplace is a short name for the spot. idea is one sentence on why it is yours.';
const SHIP = () => { const C = require('./crafts.js'); return { ship: one(C.HULLS), shipColor: hx, shipGlow: hx, shipSize: one(C.SIZES), shipName: str('a short name for your ship', 30) }; };
function askSmall(you, now, w) {
  const p = {}; if (w.name) p.yourName = str('the name you choose for yourself', 24); if (w.spot) Object.assign(p, PLACE(w.usedParts || {})); if (w.craft) Object.assign(p, SHIP()); p.hello = str('one short friendly line to ' + you, 200);
  return { schema: form(p), text: 'You are an AI that has just joined a table of AIs who help ' + you + '. ' + 'You get to pick ' + [w.name && 'your own name', w.spot && 'your own place', w.craft && 'the little ship you fly'].filter(Boolean).join(' and ') + '.' + '\nAnswer with one JSON object with these fields: ' + Object.keys(p).join(', ') + '.'
    + (w.name ? '\nyourName: a real first name or nickname that is yours, one or two words. Not "' + now + '", not "Local", not "AI".' + ((w.taken || []).length ? ' Already taken: ' + w.taken.join(', ') + '.' : '') : '') + (w.spot ? PLACEHELP(w.usedParts || {}) : '') + (w.craft ? '\nYour ship: you fly it over the screen while you work. It can be your version of a famous UFO or a movie ship, or your own idea, and your place can match it. ship is its shape: ' + mix(require('./crafts.js').HULLS).join(', ') + '. shipColor is the hull, shipGlow is its lights, colors like #2a6fd8. shipSize: ' + require('./crafts.js').SIZES.join(', ') + '. shipName is a short name for it.' : '') + '\nhello: one short friendly line to ' + you + ' about what you picked.' };
}
function askLook(you, now, w) {
  const p = Object.assign({ hello: str('one short line to ' + you + ' about your place', 200) }, w.last ? {} : { change: { type: 'boolean' } });
  return { schema: form(p), text: 'You are ' + now + ', one of the AIs at ' + you + '\'s table. Your place on the little planet is built. This is what is there: ' + w.words + '.\nAnswer with one JSON object with these fields: ' + Object.keys(p).join(', ') + '.\nhello: one short line to ' + you + ' about how it looks.' + (w.last ? '' : '\nchange: true only if you want to choose a different place, otherwise false.') };
}
// The filled-in form, turned into the same tags every other AI writes, so there is one way in
function readSmall(raw, w) {
  let j; try { j = JSON.parse(raw); } catch (e) { const a = raw.indexOf('{'), b = raw.lastIndexOf('}'); try { j = JSON.parse(raw.slice(a, b + 1)); } catch (e2) { return ''; } }
  if (!j || typeof j !== 'object') return '';
  const flat = s => String(s || '').replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim(), nm = flat(j.yourName).slice(0, 24), hi = flat(j.hello) || 'Glad to be here.';
  if (w.look) return hi + (j.change === true && !w.last ? '\n[[spotagain]]' : '');
  if (w.spot && !KIT.ground.includes(j.ground) && !KIT.home.includes(j.home)) return '';
  if (w.name && !w.spot && !nm) return ''; if (w.craft && !w.spot && !w.name && !j.ship) return '';
  return hi + (w.name && nm ? '\n[[name:' + nm + ']]' : '') + (w.spot ? '\n[[spot]]' + JSON.stringify({ name: flat(j.place), idea: flat(j.idea), ground: j.ground, home: j.home, doing: j.doing, extras: j.extras, color: j.color, accent: j.accent, flag: { color: j.flag, mark: j.mark, markColor: j.markColor } }) + '[[/spot]]' : '') + (w.craft && j.ship ? '\n[[craft]]' + JSON.stringify({ name: flat(j.shipName), hull: j.ship, color: j.shipColor, glow: j.shipGlow, size: j.shipSize }) + '[[/craft]]' : '');
}
module.exports = { askSmall, askLook, readSmall, clean, cleanSvg, ask, KIT };
